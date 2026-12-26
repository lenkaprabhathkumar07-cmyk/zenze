import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  SURVIVAL_SPRINT_PLAYER_MAX_HP,
  SURVIVAL_SPRINT_STAGES,
  type SurvivalSprintFailReason,
} from '../../shared/survivalSprint';
import { SurvivalSprintAudio } from './audio';
import { buildCourseBlueprint } from './levelBuilder';
import {
  buildCollectibleModel,
  buildExitPortal,
  buildHiddenKeyModel,
  buildPlayerRig,
  buildTerminalModel,
  type SSPlayerRig,
} from './models';
import {
  checkCeilingBump,
  checkSweptPlatformLanding,
  isPointInCapsuleTrigger,
  resolveHorizontalCircleAABB,
  SS_PLAYER_HEIGHT,
  SS_PLAYER_RADIUS,
  type SSAABB,
} from './physics';
import { createCodePlaqueTexture, createSurvivalSprintTextures, type SSTextureSet } from './textures';
import type {
  SSCourseBlueprint,
  SSDoorSpec,
  SSGamePhase,
  SSHudState,
  SSInputState,
  SSLaserSpec,
  SSMovingWallSpec,
  SSPendulumSpec,
  SSPlatformSpec,
  SSRotatingBeamSpec,
  SSSessionData,
} from './types';

export interface SurvivalSprintEngineCallbacks {
  onHudUpdate: (hud: SSHudState) => void;
  onPhaseChange: (phase: SSGamePhase) => void;
  onWin: (meta: { collectiblesFound: number; stageReached: number; puzzleSolved: boolean; elapsedSec: number }) => void;
  onFail: (reason: SurvivalSprintFailReason, meta: { collectiblesFound: number; stageReached: number; puzzleSolved: boolean; elapsedSec: number }) => void;
  onCodeResult?: (ok: boolean, message: string) => void;
}

interface PlatformRuntime {
  spec: SSPlatformSpec;
  mesh: THREE.Mesh;
  curX: number;
  curY: number;
  curZ: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  visible: boolean;
  collapseState: 'idle' | 'shaking' | 'dropped';
  collapseTimer: number;
  fallVel: number;
  baseMat: THREE.MeshStandardMaterial;
}

interface BeamRuntime {
  spec: SSRotatingBeamSpec;
  group: THREE.Group;
  angle: number;
}

interface PendulumRuntime {
  spec: SSPendulumSpec;
  pivot: THREE.Group;
  bobWorld: THREE.Vector3;
}

interface WallRuntime {
  spec: SSMovingWallSpec;
  mesh: THREE.Mesh;
  curX: number;
  curZ: number;
}

interface LaserRuntime {
  spec: SSLaserSpec;
  mesh: THREE.Mesh;
  active: boolean;
  curY: number;
}

interface DoorRuntime {
  spec: SSDoorSpec;
  mesh: THREE.Mesh;
  openProgress: number; // 0 closed .. 1 open
  openTimer: number;
  unlocked: boolean;
}

interface CollectibleRuntime {
  index: number;
  x: number;
  y: number;
  z: number;
  group: THREE.Group;
  collected: boolean;
  collectAnim: number; // 0 = idle, >0 = pop/ascend animation timer until 1
  isSecret: boolean;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export class SurvivalSprintEngine {
  private container: HTMLElement;
  private session: SSSessionData;
  private serverOffsetMs: number;
  private callbacks: SurvivalSprintEngineCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private keyLight: THREE.DirectionalLight;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private textures: SSTextureSet;
  private audio = new SurvivalSprintAudio();
  private blueprint: SSCourseBlueprint;
  private playerRig: SSPlayerRig;
  private contactShadow: THREE.Mesh;
  private exitPortalMesh: THREE.Mesh;

  private platforms: PlatformRuntime[] = [];
  private staticWallBoxes: SSAABB[] = [];
  private beams: BeamRuntime[] = [];
  private pendulums: PendulumRuntime[] = [];
  private walls: WallRuntime[] = [];
  private lasers: LaserRuntime[] = [];
  private doors: DoorRuntime[] = [];
  private collectibles: CollectibleRuntime[] = [];
  private plateMeshes = new Map<string, THREE.Mesh>();
  private interactMeshes = new Map<string, THREE.Group>();
  private keyAnimTimer = 0;
  private keyAnimTargetId: string | null = null;
  private plaqueDiscovered = [false, false, false, false];
  private extraDisposables: Array<{ dispose: () => void }> = [];

  // Pooled VFX particles (zero per-frame allocations)
  private burstPool: BurstParticle[] = [];
  private burstIdx = 0;
  private ambientMotes: THREE.Points | null = null;

  private phase: SSGamePhase = 'intro';
  private isSoftwareGl = false;
  private disposed = false;
  private rafId = 0;
  private lastTs = 0;
  private worldTime = 0;
  private hudEmitAccum = 0;
  private introElapsed = 0;
  private readonly introDuration = 4.2;

  // Player physics state
  private px = 0;
  private py = 0.05;
  private pz = 2.2;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private facingYaw = Math.PI; // facing -Z
  private standingPlat: PlatformRuntime | null = null;

  // Camera state
  private camYaw = 0; // 0 looks down -Z
  private camPitch = 0.28;
  private camPos = new THREE.Vector3(0, 6, 12);
  private camLook = new THREE.Vector3(0, 1.5, 0);
  private isPointerLocked = false;
  private isDraggingCam = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Game progress
  private hp = SURVIVAL_SPRINT_PLAYER_MAX_HP;
  private invulnTimer = 0;
  private damageFlash = 0;
  private camShake = 0;
  private actionPulse = 0;
  private landSquash = 0;
  private currentStage: 1 | 2 | 3 | 4 | 5 = 1;
  private checkpointStage = 1;
  private checkpointPos: { x: number; y: number; z: number } | null = null;
  private collectedFlags: boolean[] = [false, false, false, false, false];
  private hasHiddenKey = false;
  private trapConsoleActivated = false;
  private trapTimerSec = 0;
  private doorUnlocked = false;
  private failReason: SurvivalSprintFailReason | null = null;
  private statusBanner: string | null = null;
  private bannerTimer = 0;
  private nearestInteractId: string | null = null;
  private nearestInteractPrompt: string | null = null;
  private startPerfMs = performance.now();
  private endElapsedSec: number | null = null;
  private expiresAtMs: number;

  // Inputs
  private keys = new Set<string>();
  private touchInput: SSInputState = { moveX: 0, moveY: 0, jump: false, sprint: false, interact: false };
  private prevTouchJump = false;
  private prevTouchInteract = false;

  // Zero-GC scratch vectors
  private tmpVecA = new THREE.Vector3();
  private tmpVecB = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    session: SSSessionData,
    serverOffsetMs: number,
    callbacks: SurvivalSprintEngineCallbacks
  ) {
    this.container = container;
    this.session = session;
    this.serverOffsetMs = serverOffsetMs;
    this.callbacks = callbacks;
    this.expiresAtMs = new Date(session.expiresAt).getTime();

    this.blueprint = buildCourseBlueprint(session.level, session.doorCode);

    const w = Math.max(320, container.clientWidth || window.innerWidth);
    const h = Math.max(240, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });

    // Detect software WebGL (SwiftShader / llvmpipe) to keep rendering fluid everywhere
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    this.isSoftwareGl = /swiftshader|llvmpipe|software/i.test(rendererStr);

    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.blueprint.theme.skyHex);
    this.scene.fog = new THREE.FogExp2(this.blueprint.theme.fogHex, this.blueprint.theme.fogDensity);

    // RoomEnvironment PMREM for rich metallic reflections without external HDR fetches
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.envRT = pmrem.fromScene(roomEnv, 0.04);
      this.scene.environment = this.envRT.texture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      // safe fallback
    }

    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.2, 260);

    // Three-point + atmospheric lighting
    const hemi = new THREE.HemisphereLight(
      this.blueprint.theme.hemiSkyHex,
      this.blueprint.theme.hemiGroundHex,
      1.05
    );
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight(this.blueprint.theme.keyLightHex, 2.3);
    this.keyLight.position.set(16, 28, 12);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      this.keyLight.shadow.camera.near = 4;
      this.keyLight.shadow.camera.far = 90;
      const d = 24;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.025;
    }
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    const rim = new THREE.DirectionalLight(this.blueprint.theme.trimHex, 0.72);
    rim.position.set(-18, 12, -24);
    this.scene.add(rim);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createSurvivalSprintTextures(this.blueprint.theme, maxAniso);

    this.buildSkyDome();
    this.buildEnvironment();
    this.initParticlePool();

    this.playerRig = buildPlayerRig(this.blueprint.theme);
    this.px = this.blueprint.spawnPos.x;
    this.py = this.blueprint.spawnPos.y;
    this.pz = this.blueprint.spawnPos.z;
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.facingYaw;
    this.scene.add(this.playerRig.root);

    // Soft grounded contact shadow disc tracking exact surface beneath player feet
    const shGeo = new THREE.PlaneGeometry(1.18, 1.18);
    shGeo.rotateX(-Math.PI / 2);
    const shMat = new THREE.MeshBasicMaterial({
      map: this.textures.shadowDiscMap,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    this.extraDisposables.push(shGeo, shMat);
    this.contactShadow = new THREE.Mesh(shGeo, shMat);
    this.contactShadow.position.set(this.px, this.py + 0.025, this.pz);
    this.scene.add(this.contactShadow);

    const portal = buildExitPortal(this.blueprint.theme);
    portal.group.position.set(
      this.blueprint.exitPortalPos.x,
      this.blueprint.exitPortalPos.y,
      this.blueprint.exitPortalPos.z
    );
    this.scene.add(portal.group);
    this.exitPortalMesh = portal.energyMesh;

    this.attachListeners();
    this.emitHud();
    this.lastTs = performance.now();
    this.scheduleNextTick();
  }

  private buildSkyDome(): void {
    const t = this.blueprint.theme;
    const domeGeo = new THREE.SphereGeometry(220, 20, 14);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(t.skyHex).multiplyScalar(0.75) },
        horizonColor: { value: new THREE.Color(t.fogHex).lerp(new THREE.Color(t.accentHex), 0.14) },
        bottomColor: { value: new THREE.Color(t.skyHex).multiplyScalar(0.45) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = h >= 0.0
            ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.65))
            : mix(horizonColor, bottomColor, pow(clamp(-h, 0.0, 1.0), 0.7));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.extraDisposables.push(domeGeo, domeMat);
    const dome = new THREE.Mesh(domeGeo, domeMat);
    this.scene.add(dome);
  }

  private initParticlePool(): void {
    const poolCount = this.isSoftwareGl ? 18 : 42;
    const pGeo = new THREE.OctahedronGeometry(0.11, 0);
    this.extraDisposables.push(pGeo);
    for (let i = 0; i < poolCount; i++) {
      const pMat = new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      this.extraDisposables.push(pMat);
      const mesh = new THREE.Mesh(pGeo, pMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.burstPool.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.5 });
    }

    // Ambient floating embers/dust motes for cinematic atmospheric depth
    const moteCount = this.isSoftwareGl ? 60 : 180;
    const positions = new Float32Array(moteCount * 3);
    const endZ = this.blueprint.exitPortalPos.z - 10;
    for (let i = 0; i < moteCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 44;
      positions[i * 3 + 1] = -2 + Math.random() * 18;
      positions[i * 3 + 2] = endZ + Math.random() * (Math.abs(endZ) + 18);
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const moteMat = new THREE.PointsMaterial({
      color: this.blueprint.theme.accentHex,
      size: 0.16,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.extraDisposables.push(moteGeo, moteMat);
    this.ambientMotes = new THREE.Points(moteGeo, moteMat);
    this.scene.add(this.ambientMotes);
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: string, count: number, speed = 4.2, upBias = 2.4): void {
    const n = this.isSoftwareGl ? Math.max(3, Math.floor(count * 0.5)) : count;
    for (let i = 0; i < n; i++) {
      const p = this.burstPool[this.burstIdx];
      this.burstIdx = (this.burstIdx + 1) % this.burstPool.length;
      const angle = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.45 + Math.random() * 0.75);
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(0.8 + Math.random() * 0.65);
      p.mesh.visible = true;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(colorHex);
      mat.opacity = 0.95;
      p.vx = Math.cos(angle) * spd;
      p.vy = upBias + Math.random() * (speed * 0.65);
      p.vz = Math.sin(angle) * spd;
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.3;
    }
  }

  private buildEnvironment(): void {
    const bp = this.blueprint;
    const t = bp.theme;

    const staticDeckMat = new THREE.MeshStandardMaterial({
      map: this.textures.deckMap,
      bumpMap: this.textures.deckBump,
      bumpScale: 0.05,
      roughnessMap: this.textures.deckRoughness,
      roughness: 0.88,
      metalness: 0.28,
    });
    const movingMat = new THREE.MeshStandardMaterial({
      map: this.textures.movingMap,
      bumpMap: this.textures.deckBump,
      bumpScale: 0.03,
      roughness: 0.38,
      metalness: 0.62,
    });
    const secretMat = new THREE.MeshStandardMaterial({
      map: this.textures.secretMap,
      bumpMap: this.textures.deckBump,
      bumpScale: 0.03,
      roughness: 0.32,
      metalness: 0.72,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: t.trimHex,
      roughness: 0.24,
      metalness: 0.88,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.textures.hazardMap,
      roughness: 0.42,
      metalness: 0.5,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      map: this.textures.wallMap,
      bumpMap: this.textures.wallBump,
      bumpScale: 0.04,
      roughness: 0.58,
      metalness: 0.38,
    });
    this.extraDisposables.push(staticDeckMat, movingMat, secretMat, trimMat, hazardMat, wallMat);

    // Platforms
    for (const p of bp.platforms) {
      const mat =
        p.kind === 'moving'
          ? movingMat.clone()
          : p.kind === 'secret'
            ? secretMat.clone()
            : p.kind === 'collapsing' || p.kind === 'falling'
              ? hazardMat.clone()
              : p.kind === 'disappearing'
                ? new THREE.MeshStandardMaterial({
                    color: t.accentHex,
                    emissive: t.accentHex,
                    emissiveIntensity: 0.22,
                    roughness: 0.32,
                    metalness: 0.55,
                    transparent: true,
                    opacity: 0.94,
                  })
                : staticDeckMat.clone();
      this.extraDisposables.push(mat);

      const geom = new THREE.BoxGeometry(p.w, p.h, p.d);
      this.extraDisposables.push(geom);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(p.x, p.y, p.z);
      mesh.receiveShadow = true;
      mesh.castShadow = p.kind !== 'static';
      this.scene.add(mesh);

      if (p.hasTrim) {
        const edgeGeom = new THREE.BoxGeometry(p.w + 0.14, 0.12, p.d + 0.14);
        this.extraDisposables.push(edgeGeom);
        const edge = new THREE.Mesh(edgeGeom, p.isCheckpoint ? new THREE.MeshStandardMaterial({
          color: t.safeHex,
          emissive: t.safeHex,
          emissiveIntensity: 0.7,
          roughness: 0.25,
          metalness: 0.6,
        }) : trimMat);
        edge.position.y = p.h / 2 - 0.04;
        mesh.add(edge);
      }

      // Structural underside support struts under large static decks so world feels anchored
      if (p.kind === 'static' && p.w >= 6 && p.d >= 6) {
        const strutGeo = new THREE.BoxGeometry(0.65, 22, 0.65);
        this.extraDisposables.push(strutGeo);
        const sx = p.w * 0.36;
        const sz = p.d * 0.36;
        for (const [ox, oz] of [[-sx, -sz], [sx, -sz], [-sx, sz], [sx, sz]]) {
          const strut = new THREE.Mesh(strutGeo, wallMat);
          strut.position.set(ox, -11 - p.h / 2, oz);
          mesh.add(strut);
        }
      }

      this.platforms.push({
        spec: p,
        mesh,
        curX: p.x,
        curY: p.y,
        curZ: p.z,
        prevX: p.x,
        prevY: p.y,
        prevZ: p.z,
        visible: true,
        collapseState: 'idle',
        collapseTimer: 0,
        fallVel: 0,
        baseMat: mat,
      });
    }

    // Distant architectural monolith columns with glowing beacon strips for dramatic depth/scale
    const colGeom = new THREE.BoxGeometry(2.8, 42, 2.8);
    const beaconStripGeo = new THREE.BoxGeometry(0.24, 18, 2.9);
    const beaconStripMat = new THREE.MeshBasicMaterial({
      color: t.accentHex,
      transparent: true,
      opacity: 0.42,
    });
    this.extraDisposables.push(colGeom, beaconStripGeo, beaconStripMat);
    for (let z = 10; z > bp.exitPortalPos.z - 20; z -= 22) {
      const lx = -19 - ((Math.abs(z) * 3) % 8);
      const rx = 19 + ((Math.abs(z) * 5) % 8);
      const cL = new THREE.Mesh(colGeom, wallMat);
      cL.position.set(lx, -4, z);
      const bL = new THREE.Mesh(beaconStripGeo, beaconStripMat);
      bL.position.set(1.38, 6, 0);
      cL.add(bL);
      const cR = new THREE.Mesh(colGeom, wallMat);
      cR.position.set(rx, -4, z);
      const bR = new THREE.Mesh(beaconStripGeo, beaconStripMat);
      bR.position.set(-1.38, 6, 0);
      cR.add(bR);
      this.scene.add(cL, cR);
    }

    // Stage 5 vault side walls holding the 4 code plaques — REGISTERED AS SOLID AABBs!
    const s5Z = bp.stageZThresholds[4] - 11.5;
    const s5SideW = 0.9;
    const s5SideH = 6.2;
    const s5SideD = 18;
    const s5SideGeom = new THREE.BoxGeometry(s5SideW, s5SideH, s5SideD);
    this.extraDisposables.push(s5SideGeom);
    const wallY = bp.exitPortalPos.y + 3.0;
    const leftWall = new THREE.Mesh(s5SideGeom, wallMat);
    leftWall.position.set(-7.55, wallY, s5Z);
    const rightWall = new THREE.Mesh(s5SideGeom, wallMat);
    rightWall.position.set(7.55, wallY, s5Z);
    this.scene.add(leftWall, rightWall);
    this.staticWallBoxes.push(
      {
        minX: -7.55 - s5SideW / 2,
        maxX: -7.55 + s5SideW / 2,
        minY: wallY - s5SideH / 2,
        maxY: wallY + s5SideH / 2,
        minZ: s5Z - s5SideD / 2,
        maxZ: s5Z + s5SideD / 2,
      },
      {
        minX: 7.55 - s5SideW / 2,
        maxX: 7.55 + s5SideW / 2,
        minY: wallY - s5SideH / 2,
        maxY: wallY + s5SideH / 2,
        minZ: s5Z - s5SideD / 2,
        maxZ: s5Z + s5SideD / 2,
      }
    );

    // Code plaques with canvas digits
    for (const pl of bp.codePlaques) {
      const tex = createCodePlaqueTexture(pl.digit, pl.label, t.accentHex);
      const pMat = new THREE.MeshBasicMaterial({ map: tex });
      const pGeom = new THREE.PlaneGeometry(2.1, 2.1);
      this.extraDisposables.push(tex, pMat, pGeom);
      const plaque = new THREE.Mesh(pGeom, pMat);
      plaque.position.set(pl.x, pl.y, pl.z);
      plaque.rotation.y = pl.rotY;
      this.scene.add(plaque);
    }

    // Rotating obstacle beams
    for (const b of bp.beams) {
      const group = new THREE.Group();
      group.position.set(b.x, b.y, b.z);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 1.4, 10), trimMat);
      hub.castShadow = true;
      group.add(hub);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(b.length, b.thickness, b.thickness), hazardMat);
      bar.castShadow = true;
      group.add(bar);
      this.scene.add(group);
      this.beams.push({ spec: b, group, angle: b.phase });
    }

    // Swinging pendulums
    for (const pd of bp.pendulums) {
      const pivot = new THREE.Group();
      pivot.position.set(pd.x, pd.pivotY, pd.z);
      const mount = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 1.1), trimMat);
      pivot.add(mount);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, pd.armLen, 8), trimMat);
      arm.position.y = -pd.armLen / 2;
      pivot.add(arm);
      const bob = new THREE.Mesh(
        new THREE.CylinderGeometry(pd.bobRadius, pd.bobRadius, 0.45, 14),
        hazardMat
      );
      bob.rotation.x = Math.PI / 2;
      bob.position.y = -pd.armLen;
      bob.castShadow = true;
      pivot.add(bob);
      this.scene.add(pivot);
      this.pendulums.push({ spec: pd, pivot, bobWorld: new THREE.Vector3() });
    }

    // Moving walls
    for (const w of bp.walls) {
      const geom = new THREE.BoxGeometry(w.w, w.h, w.d);
      this.extraDisposables.push(geom);
      const mesh = new THREE.Mesh(geom, wallMat);
      mesh.position.set(w.x, w.y, w.z);
      mesh.castShadow = true;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(w.w + 0.06, 0.35, w.d + 0.06), hazardMat);
      stripe.position.y = -w.h / 2 + 0.65;
      mesh.add(stripe);
      this.scene.add(mesh);
      this.walls.push({ spec: w, mesh, curX: w.x, curZ: w.z });
    }

    // Lasers
    const laserMatBase = new THREE.MeshBasicMaterial({ color: t.hazardHex });
    this.extraDisposables.push(laserMatBase);
    for (const l of bp.lasers) {
      const len = Math.hypot(l.x2 - l.x1, l.z2 - l.z1);
      const geom = new THREE.CylinderGeometry(0.065, 0.065, len, 8);
      geom.rotateZ(Math.PI / 2);
      this.extraDisposables.push(geom);
      const mesh = new THREE.Mesh(geom, laserMatBase.clone());
      mesh.position.set((l.x1 + l.x2) / 2, l.y1, (l.z1 + l.z2) / 2);
      this.scene.add(mesh);

      // Emitter nodes
      const eMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.4, metalness: 0.7 });
      const eGeom = new THREE.BoxGeometry(0.28, 0.32, 0.28);
      const e1 = new THREE.Mesh(eGeom, eMat);
      e1.position.set(l.x1, l.y1, l.z1);
      const e2 = new THREE.Mesh(eGeom, eMat);
      e2.position.set(l.x2, l.y2, l.z2);
      this.scene.add(e1, e2);

      this.lasers.push({ spec: l, mesh, active: true, curY: l.y1 });
    }

    // Doors
    for (const d of bp.doors) {
      const dColor = d.kind === 'exit_code' ? t.trimHex : d.kind === 'stage4_console' ? '#ef4444' : '#38bdf8';
      const dMat = new THREE.MeshStandardMaterial({
        color: '#1e2430',
        emissive: dColor,
        emissiveIntensity: 0.22,
        roughness: 0.35,
        metalness: 0.75,
      });
      const geom = new THREE.BoxGeometry(d.w, d.h, d.d);
      this.extraDisposables.push(dMat, geom);
      const mesh = new THREE.Mesh(geom, dMat);
      mesh.position.set(d.x, d.y, d.z);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.doors.push({ spec: d, mesh, openProgress: 0, openTimer: 0, unlocked: false });
    }

    // Pressure Plates
    for (const pl of bp.plates) {
      const pMat = new THREE.MeshStandardMaterial({
        color: t.safeHex,
        emissive: t.safeHex,
        emissiveIntensity: 0.75,
        roughness: 0.3,
        metalness: 0.5,
      });
      const geom = new THREE.CylinderGeometry(pl.radius, pl.radius + 0.12, 0.16, 18);
      this.extraDisposables.push(pMat, geom);
      const mesh = new THREE.Mesh(geom, pMat);
      mesh.position.set(pl.x, pl.y + 0.08, pl.z);
      this.scene.add(mesh);
      this.plateMeshes.set(pl.id, mesh);
    }

    // Interactables (trap console, exit terminal, ornate hidden key)
    for (const it of bp.interactables) {
      let group: THREE.Group;
      if (it.kind === 'hidden_key') {
        group = buildHiddenKeyModel();
      } else {
        group = buildTerminalModel(
          it.kind === 'trap_console' ? '#f59e0b' : '#10b981',
          t.trimHex
        );
      }
      group.position.set(it.x, it.y, it.z);
      this.scene.add(group);
      this.interactMeshes.set(it.id, group);
    }

    // Collectibles (non-physical trigger zones)
    for (const c of bp.collectibles) {
      const group = buildCollectibleModel(t.trimHex, c.isSecret);
      group.position.set(c.x, c.y, c.z);
      this.scene.add(group);
      this.collectibles.push({
        index: c.index,
        x: c.x,
        y: c.y,
        z: c.z,
        group,
        collected: false,
        collectAnim: 0,
        isSecret: Boolean(c.isSecret),
      });
    }

    // Death zone visual lava/abyss glow planes
    for (const dz of bp.deathZones) {
      const dMat = new THREE.MeshBasicMaterial({
        color: t.hazardHex,
        transparent: true,
        opacity: 0.14,
      });
      const geom = new THREE.BoxGeometry(dz.w, 0.12, dz.d);
      this.extraDisposables.push(dMat, geom);
      const mesh = new THREE.Mesh(geom, dMat);
      mesh.position.set(dz.x, dz.y, dz.z);
      this.scene.add(mesh);
    }
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const k = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) {
      e.preventDefault();
    }
    this.keys.add(k);

    if (this.phase === 'intro' && (k === 'Space' || k === 'Enter' || k === 'Escape')) {
      this.skipIntro();
      return;
    }

    if (this.phase === 'keypad' && k === 'Escape') {
      this.closeKeypad();
      return;
    }

    if (this.phase === 'playing') {
      if (k === 'Space') this.jumpBufferTimer = 0.14;
      if (k === 'KeyE') this.triggerInteract();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    this.audio.startAmbient();
    this.isDraggingCam = true;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (this.isPointerLocked) {
      this.camYaw -= e.movementX * 0.0032;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0026, -0.05, 0.85);
    } else if (this.isDraggingCam) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.camYaw -= dx * 0.0052;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0038, -0.05, 0.85);
    }
  };

  private handleMouseUp = (): void => {
    this.isDraggingCam = false;
  };

  private handlePointerLockChange = (): void => {
    this.isPointerLocked = document.pointerLockElement === this.renderer.domElement;
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private attachListeners(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.handleMouseDown);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (nowTs: number): void => {
    if (this.disposed) return;
    const rawDt = (nowTs - this.lastTs) / 1000;
    this.lastTs = nowTs;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (this.phase !== 'won' && this.phase !== 'failed') {
      const remaining = this.getRemainingSec();
      if (remaining <= 0) {
        this.triggerFail('timeout');
      }
    }

    this.worldTime += dt;
    this.updateObstacles(dt);

    if (this.phase === 'intro') {
      this.updateIntro(dt);
    } else if (this.phase === 'playing') {
      this.updatePlaying(dt);
    } else {
      // Gentle cinematic orbit on win/fail/keypad
      this.updateCamera(dt, false);
    }

    this.renderer.render(this.scene, this.camera);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.scheduleNextTick();
  };

  public syncServerExpiresAt(expiresAtIso: string): void {
    const ms = Date.parse(expiresAtIso);
    if (Number.isFinite(ms) && ms > 0) {
      this.expiresAtMs = ms;
    }
  }

  private getRemainingSec(): number {
    const serverNow = Date.now() + this.serverOffsetMs;
    return Math.max(0, (this.expiresAtMs - serverNow) / 1000);
  }

  private getElapsedSec(): number {
    if (this.endElapsedSec !== null) return this.endElapsedSec;
    return Math.max(0, (performance.now() - this.startPerfMs) / 1000);
  }

  private updateIntro(dt: number): void {
    this.introElapsed += dt;
    const t = Math.min(1, this.introElapsed / this.introDuration);
    const ease = t * t * (3 - 2 * t);

    const startZ = this.blueprint.exitPortalPos.z + 18;
    const endZ = this.blueprint.spawnPos.z + 9.5;
    const camZ = THREE.MathUtils.lerp(startZ, endZ, ease);
    const camY = THREE.MathUtils.lerp(20, 6.2, ease);
    const camX = Math.sin(ease * Math.PI * 1.4) * 10;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(0, 1.5, Math.min(this.blueprint.spawnPos.z, camZ - 14));

    if (t >= 1) {
      this.skipIntro();
    }
  }

  public skipIntro(): void {
    if (this.phase !== 'intro') return;
    this.audio.startAmbient();
    this.phase = 'playing';
    this.callbacks.onPhaseChange('playing');
    this.showBanner('Stage 1 — Extreme Run', 2.4);
    this.emitHud();
  }

  public setMuted(m: boolean): void {
    this.audio.setMuted(m);
    this.emitHud();
  }

  public setInputState(partial: Partial<SSInputState>): void {
    this.touchInput = { ...this.touchInput, ...partial };
    if (partial.jump && !this.prevTouchJump && this.phase === 'playing') {
      this.jumpBufferTimer = 0.14;
    }
    this.prevTouchJump = Boolean(this.touchInput.jump);
    if (partial.interact && !this.prevTouchInteract && this.phase === 'playing') {
      this.triggerInteract();
    }
    this.prevTouchInteract = Boolean(this.touchInput.interact);
  }

  public rotateCameraByDelta(dx: number, dy: number): void {
    if (this.phase !== 'playing') return;
    this.camYaw -= dx * 0.0065;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045, -0.05, 0.85);
  }

  public closeKeypad(): void {
    if (this.phase === 'keypad') {
      this.phase = 'playing';
      this.callbacks.onPhaseChange('playing');
      this.emitHud();
    }
  }

  public submitDoorCode(code: string): boolean {
    const cleaned = String(code || '').trim();
    if (cleaned === this.blueprint.doorCode) {
      this.doorUnlocked = true;
      const exitDoor = this.doors.find((d) => d.spec.kind === 'exit_code');
      if (exitDoor) {
        exitDoor.unlocked = true;
        exitDoor.openTimer = 9999;
      }
      this.audio.playDoorUnlock();
      this.phase = 'playing';
      this.callbacks.onPhaseChange('playing');
      this.showBanner('Escape Door Unlocked — Sprint Into Portal', 3.4);
      this.callbacks.onCodeResult?.(true, 'Door unlocked!');
      this.emitHud();
      return true;
    }
    this.audio.playKeypadBeep(false);
    this.callbacks.onCodeResult?.(false, 'Incorrect 4-digit code. Check the 4 wall plaques.');
    return false;
  }

  public triggerInteract(): void {
    if (this.phase !== 'playing' || !this.nearestInteractId) return;
    const it = this.blueprint.interactables.find((x) => x.id === this.nearestInteractId);
    if (!it) return;

    if (it.kind === 'hidden_key' && !this.hasHiddenKey) {
      this.collectHiddenKey(it.id, it.x, it.y, it.z);
    } else if (it.kind === 'trap_console') {
      this.trapConsoleActivated = true;
      this.actionPulse = 1.0;
      const door = this.doors.find((d) => d.spec.kind === 'stage4_console');
      if (door) {
        door.openTimer = door.spec.openDuration || 22;
        this.trapTimerSec = door.openTimer;
      }
      this.audio.playDoorUnlock();
      this.showBanner(`Trap Gate Open (${Math.round(this.trapTimerSec)}s) — Hurry!`, 3.0);
    } else if (it.kind === 'exit_terminal') {
      if (this.doorUnlocked) {
        this.showBanner('Exit Door Already Unlocked', 1.6);
      } else {
        this.audio.playKeypadBeep(true);
        this.phase = 'keypad';
        this.callbacks.onPhaseChange('keypad');
        this.emitHud();
      }
    }
  }

  private showBanner(msg: string, sec = 2.4): void {
    this.statusBanner = msg;
    this.bannerTimer = sec;
  }

  private updateObstacles(dt: number): void {
    const t = this.worldTime;

    // Platforms
    for (const p of this.platforms) {
      p.prevX = p.curX;
      p.prevY = p.curY;
      p.prevZ = p.curZ;
      const s = p.spec;

      if (s.kind === 'moving') {
        const off = Math.sin(t * (s.moveSpeed || 1) + (s.movePhase || 0)) * (s.moveAmp || 2);
        if (s.moveAxis === 'x') p.curX = s.x + off;
        else if (s.moveAxis === 'y') p.curY = s.y + off;
        else if (s.moveAxis === 'z') p.curZ = s.z + off;
        p.mesh.position.set(p.curX, p.curY, p.curZ);
      } else if (s.kind === 'disappearing') {
        const period = s.cyclePeriod || 4.0;
        const phase = ((t + (s.cycleOffset || 0)) % period) / period;
        const visRatio = s.visibleRatio || 0.62;
        const isVis = phase < visRatio;
        p.visible = isVis;
        p.mesh.visible = isVis;
        if (isVis) {
          const warn = phase > visRatio - 0.16;
          p.baseMat.opacity = warn ? 0.55 + Math.sin(t * 28) * 0.25 : 0.94;
        }
      } else if (s.kind === 'collapsing' || s.kind === 'falling') {
        if (p.collapseState === 'shaking') {
          p.collapseTimer -= dt;
          p.mesh.position.x = s.x + Math.sin(t * 50) * 0.08;
          if (p.collapseTimer <= 0) {
            p.collapseState = 'dropped';
            p.fallVel = 0;
            this.audio.playCollapseRumble();
          }
        } else if (p.collapseState === 'dropped') {
          p.fallVel += 22 * dt;
          p.curY -= p.fallVel * dt;
          p.mesh.position.y = p.curY;
          if (p.curY < this.blueprint.voidY - 8) {
            p.visible = false;
            p.mesh.visible = false;
          }
        }
      }
    }

    // Rotating beams
    for (const b of this.beams) {
      b.angle += b.spec.speed * dt;
      b.group.rotation.y = b.angle;
    }

    // Pendulums
    for (const pd of this.pendulums) {
      const a = Math.sin(t * pd.spec.speed + pd.spec.phase) * pd.spec.maxAngle;
      pd.pivot.rotation.z = a;
      pd.bobWorld.set(
        pd.spec.x + Math.sin(a) * pd.spec.armLen,
        pd.spec.pivotY - Math.cos(a) * pd.spec.armLen,
        pd.spec.z
      );
    }

    // Moving walls
    for (const w of this.walls) {
      const off = Math.sin(t * w.spec.moveSpeed + w.spec.movePhase) * w.spec.moveAmp;
      w.curX = w.spec.moveAxis === 'x' ? w.spec.x + off : w.spec.x;
      w.curZ = w.spec.moveAxis === 'z' ? w.spec.z + off : w.spec.z;
      w.mesh.position.set(w.curX, w.spec.y, w.curZ);
    }

    // Lasers
    for (const l of this.lasers) {
      const s = l.spec;
      if (s.blinkPeriod && s.blinkPeriod > 0) {
        const ph = ((t + (s.blinkOffset || 0)) % s.blinkPeriod) / s.blinkPeriod;
        l.active = ph < 0.62;
      } else {
        l.active = true;
      }
      l.curY = s.sweepAxis === 'y'
        ? s.y1 + Math.sin(t * (s.sweepSpeed || 1.5) + (s.sweepPhase || 0)) * (s.sweepAmp || 0.8)
        : s.y1;
      l.mesh.position.y = l.curY;
      l.mesh.visible = l.active;
    }

    // Doors
    for (const d of this.doors) {
      if (d.openTimer > 0 && d.spec.kind !== 'exit_code') {
        d.openTimer = Math.max(0, d.openTimer - dt);
        if (d.spec.kind === 'stage4_console') {
          this.trapTimerSec = d.openTimer;
        }
      }
      const targetOpen = d.unlocked || d.openTimer > 0 ? 1 : 0;
      d.openProgress = THREE.MathUtils.damp(d.openProgress, targetOpen, 6, dt);
      d.mesh.position.y = d.spec.y + d.openProgress * (d.spec.h + 0.5);
    }

    // Collectibles bob, spin & pop-out collection animation
    for (const c of this.collectibles) {
      if (c.collected) {
        if (c.collectAnim < 1) {
          c.collectAnim = Math.min(1, c.collectAnim + dt * 3.8);
          const s = 1 + c.collectAnim * 0.55;
          const fade = 1 - c.collectAnim;
          c.group.scale.setScalar(Math.max(0.01, s * fade));
          c.group.position.y = c.y + c.collectAnim * 1.45;
          c.group.rotation.y += dt * 11;
          if (c.collectAnim >= 1) c.group.visible = false;
        }
        continue;
      }
      c.group.rotation.y += dt * 1.75;
      c.group.position.y = c.y + Math.sin(t * 2.8 + c.index) * 0.2;
    }

    // Hidden key floating spin & pickup pop animation
    for (const it of this.blueprint.interactables) {
      if (it.kind !== 'hidden_key') continue;
      const mesh = this.interactMeshes.get(it.id);
      if (!mesh) continue;
      if (this.hasHiddenKey && this.keyAnimTargetId === it.id) {
        if (this.keyAnimTimer < 1) {
          this.keyAnimTimer = Math.min(1, this.keyAnimTimer + dt * 3.5);
          const fade = 1 - this.keyAnimTimer;
          mesh.scale.setScalar(Math.max(0.01, (1 + this.keyAnimTimer * 0.6) * fade));
          mesh.position.y = it.y + this.keyAnimTimer * 1.3;
          mesh.rotation.y += dt * 12;
          if (this.keyAnimTimer >= 1) mesh.visible = false;
        }
      } else if (!this.hasHiddenKey) {
        mesh.rotation.y += dt * 1.5;
        mesh.position.y = it.y + Math.sin(t * 3.0) * 0.16;
      }
    }

    // Pooled VFX particles update
    for (const p of this.burstPool) {
      if (p.life >= p.maxLife || !p.mesh.visible) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 12 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.y += dt * 5;
      const alpha = 1 - p.life / p.maxLife;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = alpha;
    }

    if (this.ambientMotes) {
      this.ambientMotes.rotation.y = Math.sin(t * 0.08) * 0.03;
    }

    // Portal glow
    const mat = this.exitPortalMesh.material as THREE.MeshBasicMaterial;
    mat.opacity = this.doorUnlocked ? 0.52 + Math.sin(t * 5) * 0.16 : 0.22;
  }

  private collectHiddenKey(id: string, x: number, y: number, z: number): void {
    if (this.hasHiddenKey) return;
    this.hasHiddenKey = true;
    this.keyAnimTargetId = id;
    this.keyAnimTimer = 0;
    this.actionPulse = 1.0;
    this.spawnBurst(x, y, z, '#fbbf24', 14, 4.4, 3.0);
    this.audio.playCollect(4);
    this.showBanner('Vault Key Acquired', 2.2);
  }

  private updatePlaying(dt: number): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer <= 0) this.statusBanner = null;
    }
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 2.6);
    if (this.camShake > 0) this.camShake = Math.max(0, this.camShake - dt * 3.2);
    if (this.actionPulse > 0) this.actionPulse = Math.max(0, this.actionPulse - dt * 3.5);
    if (this.landSquash > 0) this.landSquash = Math.max(0, this.landSquash - dt * 5.2);

    // 1. Carry player with moving platform safely inside footprint
    if (this.grounded && this.standingPlat && this.standingPlat.visible) {
      const sp = this.standingPlat;
      const dX = sp.curX - sp.prevX;
      const dY = sp.curY - sp.prevY;
      const dZ = sp.curZ - sp.prevZ;
      this.px += dX;
      this.py += dY;
      this.pz += dZ;
    }

    // 2. Read movement input (keyboard + mobile touch)
    let inX = this.touchInput.moveX;
    let inY = this.touchInput.moveY;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inY += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inY -= 1;

    const mag = Math.hypot(inX, inY);
    if (mag > 1) {
      inX /= mag;
      inY /= mag;
    }

    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchInput.sprint;
    const maxSpeed = sprinting ? 10.0 : 6.6;

    // Camera-relative basis
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const wishX = -sinY * inY + cosY * inX;
    const wishZ = -cosY * inY - sinY * inX;

    const accel = this.grounded ? 14 : 7.5;
    this.vx = THREE.MathUtils.damp(this.vx, wishX * maxSpeed, accel, dt);
    this.vz = THREE.MathUtils.damp(this.vz, wishZ * maxSpeed, accel, dt);

    if (mag > 0.08) {
      const targetYaw = Math.atan2(wishX, wishZ);
      let delta = targetYaw - this.facingYaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      this.facingYaw += delta * Math.min(1, dt * 13);
    }

    // 3. Coyote time + jump buffer
    if (this.grounded) this.coyoteTimer = 0.12;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.vy = 11.2;
      this.grounded = false;
      this.standingPlat = null;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.spawnBurst(this.px, this.py + 0.08, this.pz, '#e2e8f0', 6, 2.2, 1.2);
      this.audio.playJump();
    }

    // 4. Fixed-timestep substepped physics so player never tunnels or clips through solid geometry
    const substeps = Math.max(1, Math.ceil(dt / (1 / 90)));
    const sdt = dt / substeps;
    let landedThisFrame = false;
    let groundShadowY = this.blueprint.voidY;

    for (let step = 0; step < substeps; step++) {
      const prevY = this.py;
      const wasGroundedStep = this.grounded;
      this.vy -= 26.5 * sdt;
      this.px += this.vx * sdt;
      this.py += this.vy * sdt;
      this.pz += this.vz * sdt;

      // 4a. Solid static vault walls (horizontal cylinder-vs-AABB push-out)
      for (const box of this.staticWallBoxes) {
        const res = resolveHorizontalCircleAABB(
          this.px, this.py, this.pz, SS_PLAYER_RADIUS, SS_PLAYER_HEIGHT, box
        );
        if (res.hit) {
          this.px = res.x;
          this.pz = res.z;
          if (Math.abs(res.nx) > 0.5) this.vx = 0;
          if (Math.abs(res.nz) > 0.5) this.vz = 0;
        }
      }

      // 4b. Closed doors (horizontal X & Z cylinder-vs-AABB push-out)
      for (const d of this.doors) {
        if (d.openProgress > 0.72) continue;
        const doorCurY = d.spec.y + d.openProgress * (d.spec.h + 0.5);
        const box: SSAABB = {
          minX: d.spec.x - d.spec.w / 2,
          maxX: d.spec.x + d.spec.w / 2,
          minY: doorCurY - d.spec.h / 2,
          maxY: doorCurY + d.spec.h / 2,
          minZ: d.spec.z - d.spec.d / 2,
          maxZ: d.spec.z + d.spec.d / 2,
        };
        const res = resolveHorizontalCircleAABB(
          this.px, this.py, this.pz, SS_PLAYER_RADIUS, SS_PLAYER_HEIGHT, box
        );
        if (res.hit) {
          this.px = res.x;
          this.pz = res.z;
          if (Math.abs(res.nx) > 0.5) this.vx = 0;
          if (Math.abs(res.nz) > 0.5) this.vz = 0;
        }
      }

      // 4c. Moving walls (solid push-out so player can NEVER clip inside)
      for (const w of this.walls) {
        const box: SSAABB = {
          minX: w.curX - w.spec.w / 2,
          maxX: w.curX + w.spec.w / 2,
          minY: w.spec.y - w.spec.h / 2,
          maxY: w.spec.y + w.spec.h / 2,
          minZ: w.curZ - w.spec.d / 2,
          maxZ: w.curZ + w.spec.d / 2,
        };
        const res = resolveHorizontalCircleAABB(
          this.px, this.py, this.pz, SS_PLAYER_RADIUS, SS_PLAYER_HEIGHT, box
        );
        if (res.hit) {
          this.px = res.x;
          this.pz = res.z;
          if (this.invulnTimer <= 0) {
            this.applyDamage(w.spec.damage, res.nx || (this.px - w.curX), res.nz || (this.pz - w.curZ), 'heavy');
          }
        }
      }

      // 4d. Platforms: swept vertical landing + ceiling bump + solid side-face push-out
      this.grounded = false;
      this.standingPlat = null;

      for (const p of this.platforms) {
        if (!p.visible) continue;
        const s = p.spec;
        const box: SSAABB = {
          minX: p.curX - s.w / 2,
          maxX: p.curX + s.w / 2,
          minY: p.curY - s.h / 2,
          maxY: p.curY + s.h / 2,
          minZ: p.curZ - s.d / 2,
          maxZ: p.curZ + s.d / 2,
        };

        // Track highest surface under player for grounded contact shadow
        if (
          this.px >= box.minX - 0.35 &&
          this.px <= box.maxX + 0.35 &&
          this.pz >= box.minZ - 0.35 &&
          this.pz <= box.maxZ + 0.35 &&
          box.maxY <= this.py + 0.15 &&
          box.maxY > groundShadowY
        ) {
          groundShadowY = box.maxY;
        }

        // Top-surface swept landing
        if (checkSweptPlatformLanding(this.px, prevY, this.py, this.vy, this.pz, SS_PLAYER_RADIUS, box)) {
          this.py = box.maxY;
          this.vy = 0;
          this.grounded = true;
          this.standingPlat = p;
          groundShadowY = box.maxY;
          if (!wasGroundedStep) landedThisFrame = true;

          if ((s.kind === 'collapsing' || s.kind === 'falling') && p.collapseState === 'idle') {
            p.collapseState = 'shaking';
            p.collapseTimer = s.kind === 'falling' ? 0.42 : 0.65;
          }

          if (s.isCheckpoint && s.checkpointStage && s.checkpointStage > this.checkpointStage) {
            this.checkpointStage = s.checkpointStage;
            this.checkpointPos = {
              x: p.curX,
              y: p.curY + s.h / 2 + 0.12,
              z: p.curZ,
            };
            this.showBanner(`Checkpoint ${s.checkpointStage} Reached`, 2.0);
          }
          continue;
        }

        // Underside ceiling bump
        if (checkCeilingBump(this.px, prevY, this.py, this.vy, this.pz, SS_PLAYER_RADIUS, SS_PLAYER_HEIGHT, box)) {
          this.py = box.minY - SS_PLAYER_HEIGHT;
          this.vy = -0.5;
          continue;
        }

        // Solid side-face push-out when jumping sideways into raised decks/ledges
        const sideHit = resolveHorizontalCircleAABB(
          this.px, this.py, this.pz, SS_PLAYER_RADIUS, SS_PLAYER_HEIGHT, box
        );
        if (sideHit.hit) {
          this.px = sideHit.x;
          this.pz = sideHit.z;
          if (Math.abs(sideHit.nx) > 0.5) this.vx = 0;
          if (Math.abs(sideHit.nz) > 0.5) this.vz = 0;
        }
      }
    }

    if (landedThisFrame) {
      this.landSquash = 0.85;
      this.spawnBurst(this.px, this.py + 0.06, this.pz, '#cbd5e1', 7, 2.4, 1.0);
      this.audio.playLand();
    }

    // Update contact shadow disc on exact ground surface beneath player
    const shadowHeight = this.py - groundShadowY;
    if (groundShadowY > this.blueprint.voidY + 0.5 && shadowHeight >= -0.2 && shadowHeight < 9) {
      this.contactShadow.visible = true;
      this.contactShadow.position.set(this.px, groundShadowY + 0.025, this.pz);
      const scale = THREE.MathUtils.clamp(1 - shadowHeight * 0.08, 0.35, 1.05);
      this.contactShadow.scale.setScalar(scale);
      (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(
        0.78 - shadowHeight * 0.1,
        0.12,
        0.78
      );
    } else {
      this.contactShadow.visible = false;
    }

    // Update current stage from Z threshold
    const th = this.blueprint.stageZThresholds;
    let nextStage: 1 | 2 | 3 | 4 | 5 = 1;
    if (this.pz <= th[4] + 2) nextStage = 5;
    else if (this.pz <= th[3] + 2) nextStage = 4;
    else if (this.pz <= th[2] + 2) nextStage = 3;
    else if (this.pz <= th[1] + 2) nextStage = 2;
    if (nextStage !== this.currentStage) {
      this.currentStage = nextStage;
      const info = SURVIVAL_SPRINT_STAGES[nextStage - 1];
      this.showBanner(`Stage ${nextStage} — ${info.name}`, 2.4);
    }

    // 6. Pressure plates
    for (const pl of this.blueprint.plates) {
      const dist = Math.hypot(this.px - pl.x, this.pz - pl.z);
      if (dist < pl.radius && Math.abs(this.py - pl.y) < 1.2) {
        const target = this.doors.find((d) => d.spec.id === pl.targetDoorId);
        if (target && target.openTimer <= 0.1) {
          target.openTimer = target.spec.openDuration || 8;
          this.spawnBurst(pl.x, pl.y + 0.25, pl.z, this.blueprint.theme.safeHex, 10, 3.2, 2.2);
          this.audio.playPlateClick();
          this.showBanner(`Gate Open (${Math.round(target.openTimer)}s)`, 2.2);
        }
      }
    }

    // 7. Collectibles pickup (pure NON-PHYSICAL capsule trigger — zero push-back or clipping!)
    for (const c of this.collectibles) {
      if (c.collected) continue;
      if (isPointInCapsuleTrigger(this.px, this.py, this.pz, c.x, c.y, c.z, 1.5)) {
        c.collected = true;
        c.collectAnim = 0.01;
        this.collectedFlags[c.index] = true;
        this.actionPulse = 0.85;
        this.spawnBurst(c.x, c.y, c.z, c.isSecret ? '#fbbf24' : '#38bdf8', 16, 4.6, 3.2);
        const count = this.collectedFlags.filter(Boolean).length;
        this.audio.playCollect(c.index);
        this.showBanner(`Relic ${count}/5 Collected`, 2.0);
      }
    }

    // 8. Code plaque discovery when close inside Stage 5
    for (const pl of this.blueprint.codePlaques) {
      if (!this.plaqueDiscovered[pl.digitIndex]) {
        const d = Math.hypot(this.px - pl.x, this.pz - pl.z);
        if (d < 9.5) this.plaqueDiscovered[pl.digitIndex] = true;
      }
    }

    // 9. Interactables proximity + non-physical auto-trigger for hidden key
    this.nearestInteractId = null;
    this.nearestInteractPrompt = null;
    let bestDist = 2.95;
    for (const it of this.blueprint.interactables) {
      if (it.kind === 'hidden_key') {
        if (this.hasHiddenKey) continue;
        // Seamless non-physical trigger pickup so collecting never clips or blocks the player
        if (isPointInCapsuleTrigger(this.px, this.py, this.pz, it.x, it.y, it.z, 1.45)) {
          this.collectHiddenKey(it.id, it.x, it.y, it.z);
          continue;
        }
      }
      const d = Math.hypot(this.px - it.x, this.py + 0.9 - it.y, this.pz - it.z);
      if (d < bestDist) {
        bestDist = d;
        this.nearestInteractId = it.id;
        this.nearestInteractPrompt = it.prompt;
      }
    }

    // 10. Hazard collision checks
    if (this.invulnTimer <= 0) {
      this.checkHazards();
    }

    // 11. Death zone & Void instant failure (ONE life only!)
    if (this.py < this.blueprint.voidY) {
      this.triggerFail('fell_into_void');
      return;
    }

    // 12. Exit Portal Win check
    const ep = this.blueprint.exitPortalPos;
    const distPortal = Math.hypot(this.px - ep.x, this.py - ep.y, this.pz - ep.z);
    if (distPortal < 2.35) {
      const found = this.collectedFlags.filter(Boolean).length;
      if (!this.doorUnlocked) {
        this.showBanner('Unlock the Escape Terminal First', 2.0);
      } else if (found < 5) {
        this.showBanner(`Collect All 5 Relics (${found}/5 Found)`, 2.0);
      } else {
        this.spawnBurst(ep.x, ep.y + 2.2, ep.z, this.blueprint.theme.safeHex, 24, 5.5, 3.6);
        this.triggerWin();
        return;
      }
    }

    // 13. Update articulated player rig + audio footsteps
    const horizSpeed = Math.hypot(this.vx, this.vz);
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.facingYaw;
    this.playerRig.beaconMat.color.set(this.hp > 40 ? this.blueprint.theme.safeHex : '#ef4444');
    this.playerRig.beaconMat.emissive.set(this.hp > 40 ? this.blueprint.theme.safeHex : '#ef4444');
    this.playerRig.updateAnimation({
      dt,
      speedRatio: Math.min(1, horizSpeed / 10),
      grounded: this.grounded,
      verticalVel: this.vy,
      hitFlash: this.damageFlash,
      actionPulse: this.actionPulse,
      landSquash: this.landSquash,
    });
    this.audio.tickFootstep(dt, horizSpeed > 0.6, sprinting, this.grounded);

    // Move shadow-casting key light alongside the player for crisp shadows everywhere
    this.keyLight.position.set(this.px + 14, this.py + 26, this.pz + 10);
    this.keyLight.target.position.set(this.px, this.py, this.pz - 6);

    this.updateCamera(dt, sprinting && horizSpeed > 4.5);
  }

  private checkHazards(): void {
    const pCenterY = this.py + 0.9;

    // Rotating beams
    for (const b of this.beams) {
      const dy = Math.abs(pCenterY - b.spec.y);
      if (dy > 1.0) continue;
      const dx = this.px - b.spec.x;
      const dz = this.pz - b.spec.z;
      const cos = Math.cos(-b.angle);
      const sin = Math.sin(-b.angle);
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;
      if (Math.abs(localX) < b.spec.length / 2 + 0.3 && Math.abs(localZ) < b.spec.thickness / 2 + 0.34) {
        this.applyDamage(b.spec.damage, dx, dz, 'laser');
        return;
      }
    }

    // Pendulum bobs
    for (const pd of this.pendulums) {
      const d = Math.hypot(
        this.px - pd.bobWorld.x,
        pCenterY - pd.bobWorld.y,
        this.pz - pd.bobWorld.z
      );
      if (d < pd.spec.bobRadius + 0.45) {
        this.applyDamage(pd.spec.damage, this.px - pd.bobWorld.x, this.pz - pd.bobWorld.z, 'heavy');
        return;
      }
    }

    // Moving walls
    for (const w of this.walls) {
      const dx = Math.abs(this.px - w.curX);
      const dz = Math.abs(this.pz - w.spec.z);
      if (
        dx < w.spec.w / 2 + 0.34 &&
        dz < w.spec.d / 2 + 0.34 &&
        this.py < w.spec.y + w.spec.h / 2
      ) {
        this.applyDamage(w.spec.damage, this.px - w.curX, this.pz - w.spec.z, 'heavy');
        return;
      }
    }

    // Lasers
    for (const l of this.lasers) {
      if (!l.active) continue;
      const s = l.spec;
      if (
        this.px >= Math.min(s.x1, s.x2) - 0.25 &&
        this.px <= Math.max(s.x1, s.x2) + 0.25 &&
        Math.abs(this.pz - s.z1) < 0.34 &&
        Math.abs(pCenterY - l.curY) < 0.85
      ) {
        this.applyDamage(s.damage, 0, this.pz - s.z1 || 1, 'laser');
        return;
      }
    }
  }

  private applyDamage(amount: number, knockX: number, knockZ: number, kind: 'laser' | 'heavy'): void {
    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimer = 0.65;
    this.damageFlash = 1.0;
    this.camShake = Math.min(1.0, this.camShake + (kind === 'heavy' ? 0.8 : 0.5));
    this.spawnBurst(this.px, this.py + 1.0, this.pz, '#ef4444', 12, 5.2, 2.5);

    const kl = Math.hypot(knockX, knockZ) || 1;
    this.vx = (knockX / kl) * 6.5;
    this.vz = (knockZ / kl) * 6.5;
    this.vy = 4.6;
    this.grounded = false;

    if (kind === 'laser') this.audio.playLaserZap();
    else this.audio.playHit(true);

    if (this.hp <= 0) {
      this.triggerFail('health_zero');
    } else {
      this.showBanner(`Hazard Hit — ${this.hp} HP Remaining`, 1.4);
    }
  }

  private updateCamera(dt: number, sprintFov: boolean): void {
    const dist = 7.6;
    const height = Math.sin(this.camPitch) * dist + 2.35;
    const horiz = Math.cos(this.camPitch) * dist;
    const desiredX = this.px + Math.sin(this.camYaw) * horiz;
    const desiredZ = this.pz + Math.cos(this.camYaw) * horiz;
    const desiredY = Math.max(this.py + 1.4, this.py + height);

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, desiredX, 10, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, desiredY, 9, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, desiredZ, 10, dt);

    const lookX = this.px;
    const lookY = this.py + 1.55;
    const lookZ = this.pz - Math.cos(this.camYaw) * 0.9;
    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, lookX, 12, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, lookY, 12, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, lookZ, 12, dt);

    // Subtle hit-shake impulse that decays smoothly
    const shakeAmp = this.camShake * 0.22;
    const sx = shakeAmp > 0.005 ? (Math.random() - 0.5) * shakeAmp : 0;
    const sy = shakeAmp > 0.005 ? (Math.random() - 0.5) * shakeAmp : 0;

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);

    const targetFov = sprintFov ? 69 : 62;
    if (Math.abs(this.camera.fov - targetFov) > 0.08) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private triggerWin(): void {
    if (this.phase === 'won' || this.phase === 'failed') return;
    this.endElapsedSec = this.getElapsedSec();
    this.phase = 'won';
    this.audio.playWin();
    this.callbacks.onPhaseChange('won');
    this.callbacks.onWin({
      collectiblesFound: this.collectedFlags.filter(Boolean).length,
      stageReached: 5,
      puzzleSolved: true,
      elapsedSec: Math.round(this.endElapsedSec),
    });
    this.emitHud();
  }

  private triggerFail(reason: SurvivalSprintFailReason): void {
    if (this.phase === 'won' || this.phase === 'failed') return;
    this.endElapsedSec = this.getElapsedSec();
    this.failReason = reason;
    this.phase = 'failed';
    this.audio.playFail();
    this.callbacks.onPhaseChange('failed');
    this.callbacks.onFail(reason, {
      collectiblesFound: this.collectedFlags.filter(Boolean).length,
      stageReached: Math.max(this.checkpointStage, this.currentStage),
      puzzleSolved: this.doorUnlocked,
      elapsedSec: Math.round(this.endElapsedSec),
    });
    this.emitHud();
  }

  public reviveInSession(): void {
    const safePos = this.checkpointPos || {
      x: this.blueprint.spawnPos.x,
      y: this.blueprint.spawnPos.y + 0.15,
      z: this.blueprint.spawnPos.z,
    };
    this.px = safePos.x;
    this.py = safePos.y;
    this.pz = safePos.z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.grounded = true;
    this.hp = SURVIVAL_SPRINT_PLAYER_MAX_HP;
    this.invulnTimer = 2.4;
    this.damageFlash = 0;
    this.camShake = 0;
    this.failReason = null;
    this.endElapsedSec = null;
    this.phase = 'playing';
    this.spawnBurst(this.px, this.py + 1.0, this.pz, '#34d399', 22, 5.5, 3.2);
    // Rebuild any collapsed platforms near checkpoint so player stands safely
    for (const p of this.platforms) {
      if (p.collapseState !== 'idle') {
        p.collapseState = 'idle';
        p.collapseTimer = 0;
        p.mesh.visible = true;
      }
    }
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
  }

  public getProgressSnapshot(): {
    stageReached: number;
    collectiblesFound: number;
    puzzleSolved: boolean;
    elapsedSec: number;
  } {
    return {
      stageReached: Math.max(this.checkpointStage, this.currentStage),
      collectiblesFound: this.collectedFlags.filter(Boolean).length,
      puzzleSolved: this.doorUnlocked,
      elapsedSec: Math.round(this.getElapsedSec()),
    };
  }

  private emitHud(): void {
    const stageInfo = SURVIVAL_SPRINT_STAGES[this.currentStage - 1];
    const startZ = this.blueprint.spawnPos.z;
    const endZ = this.blueprint.exitPortalPos.z;
    const zProgress = THREE.MathUtils.clamp((startZ - this.pz) / Math.max(1, startZ - endZ), 0, 1);
    const colFound = this.collectedFlags.filter(Boolean).length;
    const completionPct = Math.round(Math.min(100, zProgress * 78 + (colFound / 5) * 14 + (this.doorUnlocked ? 8 : 0)));

    const digits = this.blueprint.doorCode.split('');
    this.callbacks.onHudUpdate({
      phase: this.phase,
      introProgress: Math.min(1, this.introElapsed / this.introDuration),
      levelNumber: this.blueprint.levelNumber,
      levelTitle: this.blueprint.title,
      difficulty: this.blueprint.difficulty,
      stage: this.currentStage,
      stageName: stageInfo.name,
      objectiveText: stageInfo.objective,
      hp: Math.round(this.hp),
      maxHp: SURVIVAL_SPRINT_PLAYER_MAX_HP,
      remainingSec: this.getRemainingSec(),
      elapsedSec: this.getElapsedSec(),
      collectibles: [...this.collectedFlags],
      collectiblesCount: colFound,
      hasHiddenKey: this.hasHiddenKey,
      trapConsoleActivated: this.trapConsoleActivated,
      trapTimerSec: this.trapTimerSec,
      doorUnlocked: this.doorUnlocked,
      checkpointReached: this.checkpointStage,
      completionPct,
      interactPrompt: this.nearestInteractPrompt,
      statusBanner: this.statusBanner,
      damageFlash: this.damageFlash,
      failReason: this.failReason,
      isSprinting:
        this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchInput.sprint,
      isGrounded: this.grounded,
      muted: this.audio.isMuted(),
      playerZ: this.pz,
      exitZ: this.blueprint.exitPortalPos.z,
      discoveredDigits: digits.map((d, i) => (this.plaqueDiscovered[i] ? d : null)),
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.handleMouseDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);

    this.textures.dispose();
    this.audio.dispose();
    this.extraDisposables.forEach((d) => {
      try {
        d.dispose();
      } catch {
        // ignore
      }
    });
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) {
        try {
          (obj as THREE.Mesh).geometry.dispose();
        } catch {
          // ignore
        }
      }
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) {
        try {
          mat.dispose();
        } catch {
          // ignore
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
