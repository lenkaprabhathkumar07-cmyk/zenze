import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Award,
  CheckCircle2,
  Compass,
  Eye,
  FileText,
  Hand,
  KeyRound,
  Lightbulb,
  Loader2,
  Lock,
  MessageSquare,
  Pause,
  Play,
  Settings,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type {
  CustomerMysterySession,
  CustomerMysterySlotItem,
  Mystery3DDocumentSpec,
  Mystery3DNpcSpec,
  Mystery3DSceneConfig,
} from '../../shared/types';
import { mystery3dAudio } from './audio';
import {
  buildContainerModel,
  buildDocumentModel,
  buildDoorModel,
  buildExitPortalModel,
  buildItemModel,
  buildLandmarkModel,
  buildMechanismModel,
  buildNpcModel,
  buildSecretPassageModel,
  buildSwitchModel,
  buildTrapModel,
} from './models';
import { createProceduralFloorTexture, createProceduralWallTexture } from './textures';

type QualityPreset = 'low' | 'medium' | 'high';

interface Props {
  apiBasePath: string;
  sessionKey: string;
  customerToken?: string | null;
  slot: CustomerMysterySlotItem;
  sessionProgress: {
    completedCount: number;
    totalRequired: number;
  };
  nextSlotTitle?: string | null;
  onSessionUpdate: (nextSession: CustomerMysterySession) => void;
  onNextSlot?: () => void;
  onClose: () => void;
}

interface ColliderBox {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  active: boolean;
}

export function Mystery3DViewport({
  apiBasePath,
  sessionKey,
  customerToken,
  slot,
  sessionProgress,
  nextSlotTitle,
  onSessionUpdate,
  onNextSlot,
  onClose,
}: Props) {
  const mysteryBase = useMemo(
    () => apiBasePath.replace(/\/(tasks|mystery)$/, '/mystery'),
    [apiBasePath]
  );

  const cfg = slot.publicConfig;
  const sceneCfg = cfg.scene3d as Mystery3DSceneConfig;
  const isCompleted = slot.status === 'Completed';

  const mountRef = useRef<HTMLDivElement | null>(null);
  const [loading3D, setLoading3D] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [quality, setQuality] = useState<QualityPreset>('medium');
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [showHints, setShowHints] = useState(false);
  const [showMissionLog, setShowMissionLog] = useState(false);

  const [hoveredTarget, setHoveredTarget] = useState<{
    kind: string;
    id: string;
    label: string;
  } | null>(null);

  const [activeDoc, setActiveDoc] = useState<Mystery3DDocumentSpec | null>(null);
  const [activeNpc, setActiveNpc] = useState<Mystery3DNpcSpec | null>(null);
  const [showMechanismModal, setShowMechanismModal] = useState(false);
  const [mechanismInput, setMechanismInput] = useState('');
  const [selectedOptionId, setSelectedOptionId] = useState('');

  const [toastMsg, setToastMsg] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const [trapFlash, setTrapFlash] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [hintBusy, setHintBusy] = useState(false);
  const [endingBanner, setEndingBanner] = useState<string | null>(
    isCompleted ? sceneCfg?.endingSummary || slot.completedSummary : null
  );

  // Local synced runtime state refs so 60fps Three.js loop stays rock-solid without stale closures
  const stateRef = useRef({
    collected: new Set<string>(cfg.collectedItemIds || []),
    openedContainers: new Set<string>(cfg.openedContainerIds || []),
    openedDoors: new Set<string>(cfg.openedDoorIds || []),
    revealedSecrets: new Set<string>(cfg.revealedSecretIds || []),
    inspectedDocs: new Set<string>(cfg.inspectedDocIds || []),
    talkedNpcs: new Set<string>(cfg.talkedNpcIds || []),
    toggledSwitches: new Set<string>(cfg.toggledSwitchIds || []),
    disarmedTraps: new Set<string>(cfg.disarmedTrapIds || []),
    mechanismSolved: Boolean(cfg.mechanismSolved || isCompleted),
    exitUnlocked: Boolean(cfg.mechanismSolved || isCompleted),
    paused: false,
    modalOpen: false,
    completed: isCompleted,
  });

  // Sync incoming server updates into stateRef
  useEffect(() => {
    const s = stateRef.current;
    s.collected = new Set(cfg.collectedItemIds || []);
    s.openedContainers = new Set(cfg.openedContainerIds || []);
    s.openedDoors = new Set(cfg.openedDoorIds || []);
    s.revealedSecrets = new Set(cfg.revealedSecretIds || []);
    s.inspectedDocs = new Set(cfg.inspectedDocIds || []);
    s.talkedNpcs = new Set(cfg.talkedNpcIds || []);
    s.toggledSwitches = new Set(cfg.toggledSwitchIds || []);
    s.disarmedTraps = new Set(cfg.disarmedTrapIds || []);
    s.mechanismSolved = Boolean(cfg.mechanismSolved || slot.status === 'Completed');
    s.exitUnlocked = Boolean(cfg.mechanismSolved || slot.status === 'Completed');
    s.completed = slot.status === 'Completed';
    if (slot.status === 'Completed') {
      setEndingBanner(sceneCfg?.endingSummary || slot.completedSummary);
    }
  }, [cfg, slot.status, slot.completedSummary, sceneCfg]);

  useEffect(() => {
    stateRef.current.paused = paused;
  }, [paused]);

  useEffect(() => {
    stateRef.current.modalOpen = Boolean(
      activeDoc || activeNpc || showMechanismModal || showHints || paused || endingBanner
    );
  }, [activeDoc, activeNpc, showMechanismModal, showHints, paused, endingBanner]);

  const showToast = useCallback((type: 'ok' | 'err' | 'info', text: string) => {
    setToastMsg({ type, text });
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 4000);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  // Start / Start API + Ambient Music
  useEffect(() => {
    if (sceneCfg?.musicProfile) {
      mystery3dAudio.startAmbient(sceneCfg.musicProfile);
    }
    if (slot.status === 'Not Started') {
      apiRequest<{ started: boolean; session: CustomerMysterySession }>(
        `${mysteryBase}/${slot.slotIndex}/start`,
        {
          method: 'POST',
          token: customerToken || undefined,
          body: { sessionKey },
        }
      )
        .then((res) => {
          if (res?.session) onSessionUpdate(res.session);
        })
        .catch(() => undefined);
    }
    return () => {
      mystery3dAudio.stopAmbient();
    };
  }, [slot.slotIndex, slot.gameId, slot.levelNumber]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    mystery3dAudio.setMuted(next);
  };

  // ==================== SERVER MUTATION HELPERS ====================

  const sendAction = useCallback(
    async (action: string, payload: Record<string, unknown>) => {
      setBusyAction(true);
      try {
        const res = await apiRequest<{
          ok: boolean;
          solved: boolean;
          feedback: string;
          session: CustomerMysterySession;
        }>(`${mysteryBase}/${slot.slotIndex}/action`, {
          method: 'POST',
          token: customerToken || undefined,
          body: { sessionKey, action, payload },
        });
        if (res.session) onSessionUpdate(res.session);
        if (res.feedback) {
          showToast(res.solved ? 'ok' : 'info', res.feedback);
        }
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Action failed.';
        mystery3dAudio.playLockedBeep();
        showToast('err', msg);
        return null;
      } finally {
        setBusyAction(false);
      }
    },
    [mysteryBase, slot.slotIndex, customerToken, sessionKey, onSessionUpdate, showToast]
  );

  const handleRevealHint = async () => {
    setHintBusy(true);
    try {
      const res = await apiRequest<{
        revealedNow: string | null;
        hintsUsed: number;
        session: CustomerMysterySession;
      }>(`${mysteryBase}/${slot.slotIndex}/hint`, {
        method: 'POST',
        token: customerToken || undefined,
        body: { sessionKey },
      });
      if (res.session) onSessionUpdate(res.session);
      if (res.revealedNow) {
        mystery3dAudio.playPickupChime();
        showToast('info', `Free Hint ${res.hintsUsed}/3 unlocked.`);
      }
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to reveal hint.');
    } finally {
      setHintBusy(false);
    }
  };

  const handleSubmitMechanism = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sceneCfg) return;
    const mode = sceneCfg.mechanism.inputMode;
    const answerValue =
      mode === 'suspect_verdict'
        ? selectedOptionId
        : mechanismInput.trim().toUpperCase();

    if (!answerValue && mode !== 'switch_pattern') {
      showToast('err', 'Enter or select your deduction before submitting.');
      return;
    }

    setBusyAction(true);
    try {
      const res = await apiRequest<{
        passed: boolean;
        mechanismUnlocked?: boolean;
        feedback: string;
        session: CustomerMysterySession;
      }>(`${mysteryBase}/${slot.slotIndex}/submit`, {
        method: 'POST',
        token: customerToken || undefined,
        body: {
          sessionKey,
          phase: 'mechanism',
          answer: answerValue,
          selectedOptionId,
        },
      });
      if (res.session) onSessionUpdate(res.session);
      if (res.passed || res.mechanismUnlocked) {
        mystery3dAudio.playVictoryChord();
        stateRef.current.mechanismSolved = true;
        stateRef.current.exitUnlocked = true;
        setShowMechanismModal(false);
        showToast('ok', res.feedback || 'Mechanism unlocked! Proceed through the glowing Exit Portal.');
      } else {
        mystery3dAudio.playLockedBeep();
        showToast('err', res.feedback || 'Incorrect mechanism solution. Inspect all clues carefully.');
      }
    } catch (err) {
      mystery3dAudio.playLockedBeep();
      showToast('err', err instanceof Error ? err.message : 'Submission error.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleEnterExitPortal = useCallback(async () => {
    if (!stateRef.current.exitUnlocked) {
      mystery3dAudio.playLockedBeep();
      showToast('err', 'Exit Portal is sealed! Solve the Main Mechanism first.');
      return;
    }
    if (stateRef.current.completed) {
      setEndingBanner(sceneCfg?.endingSummary || 'Chapter Completed!');
      return;
    }
    const res = await apiRequest<{
      passed: boolean;
      feedback: string;
      session: CustomerMysterySession;
    }>(`${mysteryBase}/${slot.slotIndex}/submit`, {
      method: 'POST',
      token: customerToken || undefined,
      body: { sessionKey, phase: 'complete_exit' },
    }).catch((err) => {
      showToast('err', err instanceof Error ? err.message : 'Could not complete exit.');
      return null;
    });
    if (res?.session) onSessionUpdate(res.session);
    if (res?.passed) {
      mystery3dAudio.playVictoryChord();
      stateRef.current.completed = true;
      setEndingBanner(sceneCfg?.endingSummary || res.feedback);
    }
  }, [mysteryBase, slot.slotIndex, customerToken, sessionKey, onSessionUpdate, sceneCfg, showToast]);

  // Ref for interactive trigger invoked from keyboard/click/mobile button
  const interactTriggerRef = useRef<() => void>(() => {});

  // Virtual joystick + look refs
  const touchMoveRef = useRef({ x: 0, y: 0 });
  const joystickStartRef = useRef<{ id: number; cx: number; cy: number } | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const lookTouchRef = useRef<{ id: number; lastX: number; lastY: number } | null>(null);
  const playerYawRef = useRef(sceneCfg?.spawn.yaw ?? 0);
  const playerPitchRef = useRef(0);

  // ==================== THREE.JS ENGINE MOUNT ====================

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !sceneCfg) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: quality !== 'low',
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is disabled or unavailable in this browser.');
      setLoading3D(false);
      return;
    }

    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererString = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoftwareGl = /swiftshader|llvmpipe|mesa|softpipe/i.test(rendererString);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const dprCap = quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : dprCap));
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 500);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = quality !== 'low' && !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D graphics context paused. Click Reload Scene to restore.');
    };
    const handleContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(sceneCfg.theme.fogHex);
    scene.fog = new THREE.FogExp2(sceneCfg.theme.fogHex, sceneCfg.theme.fogDensity);

    // Procedural IBL via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(
      70,
      (container.clientWidth || 800) / (container.clientHeight || 500),
      0.1,
      90
    );
    const playerPos = new THREE.Vector3(sceneCfg.spawn.x, 1.65, sceneCfg.spawn.z);
    playerYawRef.current = sceneCfg.spawn.yaw || 0;
    playerPitchRef.current = 0;

    // Three-point + atmospheric interior lighting
    const hemi = new THREE.HemisphereLight(sceneCfg.theme.keyLightHex, sceneCfg.theme.ambientHex, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(sceneCfg.theme.keyLightHex, 1.35);
    keyLight.position.set(6, 12, 5);
    if (renderer.shadowMap.enabled) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(quality === 'high' ? 1024 : 512, quality === 'high' ? 1024 : 512);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 40;
      keyLight.shadow.camera.left = -18;
      keyLight.shadow.camera.right = 18;
      keyLight.shadow.camera.top = 18;
      keyLight.shadow.camera.bottom = -18;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    // Player subtle flashlight / lantern aura so dark alcoves stay crisp and readable
    const torchLight = new THREE.PointLight(sceneCfg.theme.keyLightHex, 2.2, 11, 1.6);
    scene.add(torchLight);

    // Procedural textures & room geometry
    const disposables: Array<{ dispose: () => void }> = [];
    const floorTex = createProceduralFloorTexture(
      sceneCfg.theme.floorPattern,
      sceneCfg.theme.floorHex,
      sceneCfg.theme.accentHex,
      maxAnisotropy
    );
    const wallTex = createProceduralWallTexture(
      sceneCfg.theme.wallHex,
      sceneCfg.theme.accentHex,
      maxAnisotropy
    );
    disposables.push(floorTex, wallTex);

    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.72, metalness: 0.08 });
    const ceilingMat = new THREE.MeshStandardMaterial({
      color: sceneCfg.theme.ceilingHex,
      roughness: 0.88,
      metalness: 0.05,
    });

    // Rooms (floors + ceilings + subtle room point light)
    for (const r of sceneCfg.rooms) {
      const fMat = new THREE.MeshStandardMaterial({
        map: floorTex,
        color: r.floorHex || '#FFFFFF',
        roughness: 0.58,
        metalness: sceneCfg.biome === 'submarine' || sceneCfg.biome === 'station' ? 0.35 : 0.08,
      });
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), fMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(r.x, 0, r.z);
      floor.receiveShadow = true;
      scene.add(floor);

      const ceil = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), ceilingMat);
      ceil.rotation.x = Math.PI / 2;
      ceil.position.set(r.x, r.h, r.z);
      scene.add(ceil);

      const roomLight = new THREE.PointLight(sceneCfg.theme.accentHex, 1.4, 14, 1.5);
      roomLight.position.set(r.x, r.h - 0.5, r.z);
      scene.add(roomLight);
    }

    // Colliders registry
    const colliders: ColliderBox[] = [];
    const interactables: THREE.Object3D[] = [];

    // Static Walls
    for (const w of sceneCfg.walls) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w.w, w.h, w.d), wallMat);
      mesh.position.set(w.x, w.h / 2, w.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      colliders.push({
        id: w.id,
        minX: w.x - w.w / 2,
        maxX: w.x + w.w / 2,
        minZ: w.z - w.d / 2,
        maxZ: w.z + w.d / 2,
        active: true,
      });
    }

    // Landmarks
    for (const lm of sceneCfg.landmarks) {
      const lmGroup = buildLandmarkModel(lm, sceneCfg.theme.accentHex);
      scene.add(lmGroup);
    }

    // Doors
    const doorRefs = new Map<
      string,
      { hinge: THREE.Group; lockMesh: THREE.Mesh; colliderIdx: number }
    >();
    for (const d of sceneCfg.doors) {
      const isOpen = stateRef.current.openedDoors.has(d.id) || d.isOpen;
      const built = buildDoorModel({ ...d, isOpen }, sceneCfg.theme.accentHex);
      scene.add(built.group);
      interactables.push(built.group);
      const isRotated90 = Math.abs(Math.sin(d.rotY)) > 0.7;
      const halfX = isRotated90 ? 0.25 : d.width / 2;
      const halfZ = isRotated90 ? d.width / 2 : 0.25;
      const cIdx = colliders.length;
      colliders.push({
        id: `door_${d.id}`,
        minX: d.x - halfX,
        maxX: d.x + halfX,
        minZ: d.z - halfZ,
        maxZ: d.z + halfZ,
        active: !isOpen,
      });
      doorRefs.set(d.id, { hinge: built.hinge, lockMesh: built.lockMesh, colliderIdx: cIdx });
    }

    // Secret Passages
    const secretRefs = new Map<
      string,
      { slider: THREE.Group; w: number; colliderIdx: number }
    >();
    for (const sp of sceneCfg.secretPassages) {
      const revealed = stateRef.current.revealedSecrets.has(sp.id) || sp.revealed;
      const built = buildSecretPassageModel({ ...sp, revealed }, sceneCfg.theme.accentHex);
      scene.add(built.group);
      interactables.push(built.group);
      const isRotated90 = Math.abs(Math.sin(sp.rotY)) > 0.7;
      const halfX = isRotated90 ? sp.d / 2 : sp.w / 2;
      const halfZ = isRotated90 ? sp.w / 2 : sp.d / 2;
      const cIdx = colliders.length;
      colliders.push({
        id: `secret_${sp.id}`,
        minX: sp.x - halfX,
        maxX: sp.x + halfX,
        minZ: sp.z - halfZ,
        maxZ: sp.z + halfZ,
        active: !revealed,
      });
      secretRefs.set(sp.id, { slider: built.slider, w: sp.w, colliderIdx: cIdx });
    }

    // Containers (drawer desks, cupboards, chests)
    const containerRefs = new Map<
      string,
      { movingPart: THREE.Group; containerType: string }
    >();
    for (const c of sceneCfg.containers) {
      const opened = stateRef.current.openedContainers.has(c.id) || c.opened;
      const built = buildContainerModel({ ...c, opened }, sceneCfg.theme.accentHex);
      scene.add(built.group);
      interactables.push(built.group);
      colliders.push({
        id: `cont_${c.id}`,
        minX: c.x - 0.68,
        maxX: c.x + 0.68,
        minZ: c.z - 0.48,
        maxZ: c.z + 0.48,
        active: true,
      });
      containerRefs.set(c.id, { movingPart: built.movingPart, containerType: c.containerType });
    }

    // Pick-up Items
    const itemRefs = new Map<string, { group: THREE.Group; baseY: number; parentContainerId?: string | null }>();
    for (const it of sceneCfg.items) {
      const collected = stateRef.current.collected.has(it.id) || it.collected;
      const built = buildItemModel({ ...it, collected });
      const parentOpened = !it.parentContainerId || stateRef.current.openedContainers.has(it.parentContainerId);
      built.visible = !collected && parentOpened;
      scene.add(built);
      interactables.push(built);
      itemRefs.set(it.id, { group: built, baseY: it.y, parentContainerId: it.parentContainerId });
    }

    // Documents & Photos
    const docRefs = new Map<string, { group: THREE.Group; parentContainerId?: string | null }>();
    for (const doc of sceneCfg.documents) {
      const built = buildDocumentModel(doc);
      const parentOpened = !doc.parentContainerId || stateRef.current.openedContainers.has(doc.parentContainerId);
      built.visible = parentOpened;
      scene.add(built);
      interactables.push(built);
      docRefs.set(doc.id, { group: built, parentContainerId: doc.parentContainerId });
    }

    // 3D NPCs
    const npcRefs: THREE.Group[] = [];
    for (const npc of sceneCfg.npcs) {
      const built = buildNpcModel(npc);
      scene.add(built);
      interactables.push(built);
      npcRefs.push(built);
      colliders.push({
        id: `npc_${npc.id}`,
        minX: npc.x - 0.36,
        maxX: npc.x + 0.36,
        minZ: npc.z - 0.36,
        maxZ: npc.z + 0.36,
        active: true,
      });
    }

    // Wall Switches / Levers / Valves
    const switchRefs = new Map<string, { handle: THREE.Group; indicator: THREE.Mesh; switchType: string }>();
    for (const sw of sceneCfg.switches) {
      const toggled = stateRef.current.toggledSwitches.has(sw.id) || sw.toggled;
      const built = buildSwitchModel({ ...sw, toggled });
      scene.add(built.group);
      interactables.push(built.group);
      switchRefs.set(sw.id, { handle: built.handle, indicator: built.indicator, switchType: sw.switchType });
    }

    // Traps
    const trapRefs = new Map<
      string,
      { group: THREE.Group; hazardMesh: THREE.Group; spec: (typeof sceneCfg.traps)[number] }
    >();
    for (const tr of sceneCfg.traps) {
      const active = tr.active && !stateRef.current.disarmedTraps.has(tr.id);
      const built = buildTrapModel({ ...tr, active });
      scene.add(built.group);
      trapRefs.set(tr.id, { group: built.group, hazardMesh: built.hazardMesh, spec: tr });
    }

    // Main Mechanism Console
    const mechBuilt = buildMechanismModel(
      sceneCfg.mechanism.x,
      sceneCfg.mechanism.z,
      sceneCfg.mechanism.rotY,
      sceneCfg.mechanism.id,
      sceneCfg.mechanism.label,
      sceneCfg.theme.accentHex,
      stateRef.current.mechanismSolved
    );
    scene.add(mechBuilt.group);
    interactables.push(mechBuilt.group);
    colliders.push({
      id: 'mech_plinth',
      minX: sceneCfg.mechanism.x - 0.5,
      maxX: sceneCfg.mechanism.x + 0.5,
      minZ: sceneCfg.mechanism.z - 0.5,
      maxZ: sceneCfg.mechanism.z + 0.5,
      active: true,
    });

    // Exit Portal
    const exitBuilt = buildExitPortalModel(
      sceneCfg.exitPortal.x,
      sceneCfg.exitPortal.z,
      sceneCfg.exitPortal.rotY,
      sceneCfg.exitPortal.id,
      sceneCfg.exitPortal.label,
      stateRef.current.exitUnlocked
    );
    scene.add(exitBuilt.group);
    interactables.push(exitBuilt.group);

    // Subtle dust motes (skipped on low quality or software GL)
    let dustPoints: THREE.Points | null = null;
    if (quality !== 'low' && !isSoftwareGl) {
      const count = 120;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 20;
        positions[i * 3 + 1] = 0.4 + Math.random() * 3.2;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 20;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const pMat = new THREE.PointsMaterial({
        color: sceneCfg.theme.accentHex,
        size: 0.045,
        transparent: true,
        opacity: 0.45,
      });
      dustPoints = new THREE.Points(pGeo, pMat);
      scene.add(dustPoints);
    }

    // Pre-compile shaders cleanly before lifting loading screen
    renderer.compile(scene, camera);
    setLoading3D(false);

    // Input Tracking (Keyboard + Mouse Drag Look + PointerLock + Raycast)
    const pressedKeys = new Set<string>();
    let dragLooking = false;
    let lastMouseX = 0;
    let lastMouseY = 0;
    let draggedDistance = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (stateRef.current.modalOpen) {
        if (e.key === 'Escape') {
          setActiveDoc(null);
          setActiveNpc(null);
          setShowMechanismModal(false);
          setShowHints(false);
          setPaused(false);
        }
        return;
      }
      pressedKeys.add(e.code);
      if (e.code === 'KeyE' || e.code === 'Space') {
        e.preventDefault();
        interactTriggerRef.current();
      } else if (e.code === 'KeyH') {
        setShowHints((prev) => !prev);
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        setPaused(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeys.delete(e.code);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (stateRef.current.modalOpen) return;
      dragLooking = true;
      draggedDistance = 0;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (stateRef.current.modalOpen) return;
      if (document.pointerLockElement === renderer.domElement) {
        playerYawRef.current -= e.movementX * 0.0024;
        playerPitchRef.current = THREE.MathUtils.clamp(
          playerPitchRef.current - e.movementY * 0.0022,
          -Math.PI * 0.42,
          Math.PI * 0.42
        );
      } else if (dragLooking) {
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        draggedDistance += Math.abs(dx) + Math.abs(dy);
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        playerYawRef.current -= dx * 0.0036;
        playerPitchRef.current = THREE.MathUtils.clamp(
          playerPitchRef.current - dy * 0.003,
          -Math.PI * 0.42,
          Math.PI * 0.42
        );
      }
    };

    const onMouseUp = () => {
      if (dragLooking && draggedDistance < 6 && !stateRef.current.modalOpen) {
        interactTriggerRef.current();
      }
      dragLooking = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    renderer.domElement.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    // Resize Observer
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 500;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Pre-allocated loop math helpers
    const raycaster = new THREE.Raycaster();
    raycaster.far = 4.5;
    const screenCenter = new THREE.Vector2(0, 0);
    const forwardVec = new THREE.Vector3();
    const rightVec = new THREE.Vector3();
    const moveVec = new THREE.Vector3();
    const upVec = new THREE.Vector3(0, 1, 0);
    const camEuler = new THREE.Euler(0, 0, 0, 'YXZ');

    let currentHovered: { kind: string; id: string; label: string } | null = null;
    let footstepAccum = 0;
    let trapCooldown = 0;
    let exitCheckCooldown = 0;

    interactTriggerRef.current = () => {
      if (!currentHovered || stateRef.current.modalOpen) return;
      const { kind, id } = currentHovered;
      const s = stateRef.current;

      if (kind === 'item') {
        const spec = sceneCfg.items.find((x) => x.id === id);
        if (!spec || s.collected.has(id)) return;
        s.collected.add(id);
        const ref = itemRefs.get(id);
        if (ref) ref.group.visible = false;
        mystery3dAudio.playPickupChime();
        void sendAction('pickup_item', { itemId: id });
      } else if (kind === 'container') {
        const spec = sceneCfg.containers.find((x) => x.id === id);
        if (!spec) return;
        if (s.openedContainers.has(id)) {
          showToast('info', `${spec.label} is already open. Inspect inside for keys or evidence.`);
          return;
        }
        if (spec.lockedByItemId && !s.collected.has(spec.lockedByItemId)) {
          mystery3dAudio.playLockedBeep();
          showToast('err', `Locked! Requires ${spec.lockedByItemLabel || 'Key'}.`);
          return;
        }
        s.openedContainers.add(id);
        mystery3dAudio.playDrawerSlide();
        // Reveal items/docs inside
        spec.insideItemIds.forEach((iid) => {
          const ir = itemRefs.get(iid);
          if (ir && !s.collected.has(iid)) ir.group.visible = true;
        });
        spec.insideDocIds.forEach((did) => {
          const dr = docRefs.get(did);
          if (dr) dr.group.visible = true;
        });
        void sendAction('open_container', { containerId: id });
      } else if (kind === 'door') {
        const spec = sceneCfg.doors.find((x) => x.id === id);
        if (!spec) return;
        if (s.openedDoors.has(id)) return;
        if (spec.lockedByMechanism && !s.mechanismSolved) {
          mystery3dAudio.playLockedBeep();
          showToast('err', 'Sealed by main mechanism lock!');
          return;
        }
        if (spec.lockedBySwitchId && !s.toggledSwitches.has(spec.lockedBySwitchId)) {
          mystery3dAudio.playLockedBeep();
          showToast('err', 'Locked electronically. Find and throw the matching control switch.');
          return;
        }
        if (spec.lockedByItemId && !s.collected.has(spec.lockedByItemId)) {
          mystery3dAudio.playLockedBeep();
          showToast('err', `Door is locked. Requires ${spec.lockedByItemLabel || 'Key'}.`);
          return;
        }
        s.openedDoors.add(id);
        const dr = doorRefs.get(id);
        if (dr) {
          colliders[dr.colliderIdx].active = false;
          (dr.lockMesh.material as THREE.MeshStandardMaterial).color.set('#22C55E');
          (dr.lockMesh.material as THREE.MeshStandardMaterial).emissive.set('#22C55E');
        }
        mystery3dAudio.playDoorCreak();
        void sendAction('open_door', { doorId: id });
      } else if (kind === 'secret') {
        const spec = sceneCfg.secretPassages.find((x) => x.id === id);
        if (!spec) return;
        if (s.revealedSecrets.has(id)) return;
        if (spec.triggerSwitchId && !s.toggledSwitches.has(spec.triggerSwitchId)) {
          mystery3dAudio.playLockedBeep();
          showToast('info', spec.clueText || 'A concealed mechanism holds this secret passage shut.');
          return;
        }
        s.revealedSecrets.add(id);
        const sr = secretRefs.get(id);
        if (sr) colliders[sr.colliderIdx].active = false;
        mystery3dAudio.playSecretRumble();
        void sendAction('reveal_secret', { secretId: id });
      } else if (kind === 'document') {
        const doc = sceneCfg.documents.find((x) => x.id === id);
        if (!doc) return;
        s.inspectedDocs.add(id);
        mystery3dAudio.playPaperInspect();
        setActiveDoc(doc);
        if (document.pointerLockElement) document.exitPointerLock?.();
        void sendAction('inspect_doc', { docId: id });
      } else if (kind === 'npc') {
        const npc = sceneCfg.npcs.find((x) => x.id === id);
        if (!npc) return;
        s.talkedNpcs.add(id);
        setActiveNpc(npc);
        if (document.pointerLockElement) document.exitPointerLock?.();
        void sendAction('talk_npc', { npcId: id });
      } else if (kind === 'switch') {
        const sw = sceneCfg.switches.find((x) => x.id === id);
        if (!sw) return;
        if (s.toggledSwitches.has(id)) {
          showToast('info', `${sw.label} is already activated.`);
          return;
        }
        s.toggledSwitches.add(id);
        mystery3dAudio.playSwitchClick();
        const sr = switchRefs.get(id);
        if (sr) {
          (sr.indicator.material as THREE.MeshStandardMaterial).color.set('#22C55E');
          (sr.indicator.material as THREE.MeshStandardMaterial).emissive.set('#22C55E');
        }
        if (sw.disarmsTrapId) {
          s.disarmedTraps.add(sw.disarmsTrapId);
          const tr = trapRefs.get(sw.disarmsTrapId);
          if (tr) tr.hazardMesh.visible = false;
        }
        if (sw.revealsSecretId) {
          s.revealedSecrets.add(sw.revealsSecretId);
          const sec = secretRefs.get(sw.revealsSecretId);
          if (sec) colliders[sec.colliderIdx].active = false;
          mystery3dAudio.playSecretRumble();
        }
        void sendAction('toggle_switch', { switchId: id });
      } else if (kind === 'mechanism') {
        if (s.mechanismSolved) {
          showToast('ok', 'Mechanism already unlocked! Walk into the Exit Portal.');
          return;
        }
        mystery3dAudio.playSwitchClick();
        setShowMechanismModal(true);
        if (document.pointerLockElement) document.exitPointerLock?.();
      } else if (kind === 'exit') {
        void handleEnterExitPortal();
      }
    };

    const canStandAt = (nx: number, nz: number): boolean => {
      const r = 0.34;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (!c.active) continue;
        if (nx + r > c.minX && nx - r < c.maxX && nz + r > c.minZ && nz - r < c.maxZ) {
          return false;
        }
      }
      return true;
    };

    const clock = new THREE.Clock();
    let timerId: number | null = null;
    let rafId: number | null = null;
    let disposed = false;

    const scheduleNext = () => {
      if (disposed) return;
      if (isSoftwareGl) {
        timerId = window.setTimeout(tick, 140);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.08, clock.getDelta() || 0.016);
      const elapsed = clock.getElapsedTime();
      const s = stateRef.current;

      // 1. Movement & Camera Orientation
      camEuler.set(playerPitchRef.current, playerYawRef.current, 0, 'YXZ');
      camera.quaternion.setFromEuler(camEuler);

      if (!s.modalOpen) {
        let moveZ = 0;
        let moveX = 0;
        if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) moveZ += 1;
        if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) moveZ -= 1;
        if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) moveX += 1;
        if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) moveX -= 1;

        moveX += touchMoveRef.current.x;
        moveZ += -touchMoveRef.current.y;

        const mag = Math.hypot(moveX, moveZ);
        if (mag > 0.05) {
          if (mag > 1) {
            moveX /= mag;
            moveZ /= mag;
          }
          forwardVec.set(-Math.sin(playerYawRef.current), 0, -Math.cos(playerYawRef.current));
          rightVec.crossVectors(forwardVec, upVec).normalize();
          moveVec
            .set(0, 0, 0)
            .addScaledVector(forwardVec, moveZ)
            .addScaledVector(rightVec, moveX)
            .multiplyScalar(4.4 * dt);

          const nextX = playerPos.x + moveVec.x;
          if (canStandAt(nextX, playerPos.z)) playerPos.x = nextX;
          const nextZ = playerPos.z + moveVec.z;
          if (canStandAt(playerPos.x, nextZ)) playerPos.z = nextZ;

          footstepAccum += dt * 4.4;
          if (footstepAccum >= 1.55) {
            footstepAccum = 0;
            const surf =
              sceneCfg.theme.floorPattern === 'wood'
                ? 'wood'
                : sceneCfg.theme.floorPattern === 'steel'
                  ? 'metal'
                  : 'stone';
            mystery3dAudio.playFootstep(surf);
          }
        }
      }

      camera.position.copy(playerPos);
      torchLight.position.set(playerPos.x, playerPos.y + 0.15, playerPos.z);

      // 2. Animations (Doors, Containers, Secret Passages, Items, NPCs, Traps, Mechanism, Exit)
      doorRefs.forEach((dr, id) => {
        const target = s.openedDoors.has(id) ? -Math.PI * 0.48 : 0;
        dr.hinge.rotation.y += (target - dr.hinge.rotation.y) * Math.min(1, dt * 8);
      });

      secretRefs.forEach((sr, id) => {
        const targetX = s.revealedSecrets.has(id) ? sr.w * 0.92 : 0;
        sr.slider.position.x += (targetX - sr.slider.position.x) * Math.min(1, dt * 5);
      });

      containerRefs.forEach((cr, id) => {
        const open = s.openedContainers.has(id);
        if (cr.containerType === 'drawer_desk') {
          const targetZ = open ? 0.48 : 0;
          cr.movingPart.position.z += (targetZ - cr.movingPart.position.z) * Math.min(1, dt * 8);
        } else if (cr.containerType === 'cupboard') {
          const targetY = open ? -Math.PI * 0.52 : 0;
          cr.movingPart.rotation.y += (targetY - cr.movingPart.rotation.y) * Math.min(1, dt * 8);
        } else {
          const targetX = open ? -Math.PI * 0.44 : 0;
          cr.movingPart.rotation.x += (targetX - cr.movingPart.rotation.x) * Math.min(1, dt * 8);
        }
      });

      itemRefs.forEach((ir) => {
        if (ir.group.visible) {
          ir.group.rotation.y += dt * 1.4;
          ir.group.position.y = ir.baseY + Math.sin(elapsed * 2.8) * 0.045;
        }
      });

      npcRefs.forEach((ng, idx) => {
        const head = ng.userData.headGroup as THREE.Group | undefined;
        if (head) {
          head.rotation.y = Math.sin(elapsed * 1.1 + idx * 1.7) * 0.25;
        }
      });

      switchRefs.forEach((sr, id) => {
        const on = s.toggledSwitches.has(id);
        if (sr.switchType === 'valve') {
          const targetZ = on ? Math.PI * 0.75 : 0;
          sr.handle.rotation.z += (targetZ - sr.handle.rotation.z) * Math.min(1, dt * 8);
        } else {
          const targetX = on ? 0.85 : -0.35;
          sr.handle.rotation.x += (targetX - sr.handle.rotation.x) * Math.min(1, dt * 8);
        }
      });

      // Traps movement & hazard check
      if (trapCooldown > 0) trapCooldown -= dt;
      trapRefs.forEach((tr, id) => {
        const active = tr.spec.active && !s.disarmedTraps.has(id);
        tr.hazardMesh.visible = active;
        if (!active) return;

        const offset = Math.sin(elapsed * tr.spec.speed + tr.spec.phase) * tr.spec.range;
        if (tr.spec.trapType === 'pendulum_blade') {
          tr.hazardMesh.rotation.z = Math.sin(elapsed * tr.spec.speed + tr.spec.phase) * 0.72;
        } else if (tr.spec.axis === 'x') {
          tr.group.position.x = tr.spec.x + offset;
        } else {
          tr.group.position.z = tr.spec.z + offset;
        }

        if (!s.modalOpen && trapCooldown <= 0) {
          const dx = playerPos.x - tr.group.position.x;
          const dz = playerPos.z - tr.group.position.z;
          const hitRadius = tr.spec.trapType === 'spike_plate' ? 0.78 : 0.72;
          if (dx * dx + dz * dz < hitRadius * hitRadius) {
            trapCooldown = 1.6;
            mystery3dAudio.playTrapZap();
            setTrapFlash(true);
            window.setTimeout(() => setTrapFlash(false), 450);
            playerPos.set(sceneCfg.checkpoint.x, 1.65, sceneCfg.checkpoint.z);
            showToast('err', `Hit ${tr.spec.label}! Returned to checkpoint — watch timing or disarm it.`);
            void sendAction('trap_hit', { trapId: id });
          }
        }
      });

      // Mechanism Ring & Exit Portal Sync
      mechBuilt.ringMesh.rotation.y += dt * (s.mechanismSolved ? 2.4 : 0.7);
      if (s.mechanismSolved) {
        (mechBuilt.ringMesh.material as THREE.MeshStandardMaterial).color.set('#22C55E');
        (mechBuilt.ringMesh.material as THREE.MeshStandardMaterial).emissive.set('#22C55E');
      }
      if (s.exitUnlocked) {
        (exitBuilt.coreMesh.material as THREE.MeshStandardMaterial).color.set('#10B981');
        (exitBuilt.coreMesh.material as THREE.MeshStandardMaterial).emissive.set('#10B981');
        (exitBuilt.coreMesh.material as THREE.MeshStandardMaterial).opacity =
          0.55 + Math.sin(elapsed * 3.5) * 0.15;

        // Auto-clear if player steps directly inside unlocked portal
        if (exitCheckCooldown > 0) exitCheckCooldown -= dt;
        const exDx = playerPos.x - sceneCfg.exitPortal.x;
        const exDz = playerPos.z - sceneCfg.exitPortal.z;
        if (exDx * exDx + exDz * exDz < 1.15 && !s.completed && !s.modalOpen && exitCheckCooldown <= 0) {
          exitCheckCooldown = 2.0;
          void handleEnterExitPortal();
        }
      }

      if (dustPoints) {
        dustPoints.rotation.y += dt * 0.03;
      }

      // 3. Crosshair Raycast for nearest interactable
      if (!s.modalOpen) {
        raycaster.setFromCamera(screenCenter, camera);
        const hits = raycaster.intersectObjects(interactables, true);
        let found: { kind: string; id: string; label: string } | null = null;
        for (const h of hits) {
          if (h.object.visible && h.object.userData?.interactId) {
            // Ensure parent group is visible
            let vis = true;
            let curr: THREE.Object3D | null = h.object;
            while (curr) {
              if (!curr.visible) {
                vis = false;
                break;
              }
              curr = curr.parent;
            }
            if (!vis) continue;
            found = {
              kind: String(h.object.userData.interactKind),
              id: String(h.object.userData.interactId),
              label: String(h.object.userData.interactLabel),
            };
            break;
          }
        }
        if (
          found?.id !== currentHovered?.id ||
          found?.kind !== currentHovered?.kind ||
          found?.label !== currentHovered?.label
        ) {
          currentHovered = found;
          setHoveredTarget(found);
        }
      }

      renderer.render(scene, camera);
      scheduleNext();
    };

    scheduleNext();

    return () => {
      disposed = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      disposables.forEach((d) => d.dispose());
      envTarget.dispose();
      pmrem.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material?.dispose();
        }
      });
      renderer.dispose();
    };
  }, [slot.gameId, slot.levelNumber, quality]);

  if (!sceneCfg) {
    return (
      <div className="fixed inset-0 z-50 bg-[#0D0D10] text-white flex items-center justify-center p-6">
        <div className="max-w-md border border-white/20 bg-[#141418] p-6 space-y-4">
          <h2 className="font-display text-xl">3D World Configuration Unavailable</h2>
          <p className="text-xs text-white/70">Please refresh the mystery session and relaunch.</p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-[#8C1D2F] text-white text-xs font-semibold uppercase tracking-wider"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const hintsRevealed = cfg.hintsRevealed || [];
  const nextHintIndex = hintsRevealed.length + 1;
  const collectedItemsList = sceneCfg.items.filter((i) => cfg.collectedItemIds?.includes(i.id));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${cfg.gameTitle} 3D Mystery Viewport`}
      className="fixed inset-0 z-50 bg-[#0A0A0D] text-[#FAF9F7] overflow-hidden select-none"
    >
      {/* Isolated WebGL Mount Container */}
      <div
        ref={mountRef}
        className="w-full h-full cursor-crosshair"
        onClick={() => {
          if (
            !stateRef.current.modalOpen &&
            window.innerWidth >= 1024 &&
            mountRef.current?.firstElementChild instanceof HTMLElement
          ) {
            // Optional pointer lock when desktop user explicitly locks or interacts
          }
        }}
      />

      {/* Trap Damage Flash */}
      {trapFlash && (
        <div className="pointer-events-none fixed inset-0 z-10 bg-red-600/35 border-4 border-red-500" />
      )}

      {/* Loading Overlay */}
      {loading3D && (
        <div className="fixed inset-0 z-40 bg-[#0A0A0D] flex flex-col items-center justify-center gap-4 p-6 text-center">
          <Loader2 className="w-8 h-8 text-[#D8BA73] animate-spin" />
          <div className="space-y-1">
            <div className="text-[11px] uppercase tracking-[0.2em] text-[#D8BA73] font-semibold">
              Entering 3D Mystery Environment
            </div>
            <h2 className="font-display text-2xl font-semibold">{sceneCfg.worldTitle}</h2>
            <p className="text-xs text-white/65 max-w-md">
              Compiling procedural lighting, 3D chambers, mechanisms, and atmospheric audio...
            </p>
          </div>
        </div>
      )}

      {/* WebGL Error Overlay */}
      {webglError && (
        <div className="fixed inset-0 z-40 bg-[#0A0A0D]/95 flex items-center justify-center p-6">
          <div className="max-w-md border border-[#8C1D2F] bg-[#161419] p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#E06D7E] font-semibold">
              <ShieldAlert className="w-5 h-5" />
              <span>3D Renderer Notice</span>
            </div>
            <p className="text-xs text-white/80">{webglError}</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setQuality('low')}
                className="px-4 py-2 bg-[#8C1D2F] text-white text-xs font-semibold cursor-pointer"
              >
                Try Low Quality
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-white/25 text-xs font-semibold cursor-pointer"
              >
                Exit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOP HUD BAR (Zero backdrop-blur over WebGL) */}
      <div className="pointer-events-none fixed top-0 inset-x-0 z-20 p-3 sm:p-4 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto bg-[#101014]/90 border border-white/15 px-3.5 py-2.5 max-w-md space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono-tabular uppercase tracking-[0.14em] text-[#D8BA73]">
            <span>{cfg.gameTitle}</span>
            <span>·</span>
            <span>Lvl {cfg.levelNumber}/50 ({cfg.difficultyTier})</span>
            <span>·</span>
            <span>Slot {slot.slotIndex}/5</span>
          </div>
          <div className="text-xs sm:text-sm font-semibold text-white leading-snug">
            {cfg.mechanismSolved
              ? 'Vault Mechanism Unlocked — Enter the glowing Exit Portal!'
              : sceneCfg.chapterObjective}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[10px] text-white/70 font-mono-tabular">
            <span>Chapter {sessionProgress.completedCount}/{sessionProgress.totalRequired}</span>
            <span>Keys/Relics: {collectedItemsList.length}/{sceneCfg.items.length}</span>
            <span>Docs: {(cfg.inspectedDocIds || []).length}/{sceneCfg.documents.length}</span>
          </div>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowMissionLog((p) => !p)}
            className="px-3 py-2 bg-[#101014]/90 border border-white/20 hover:border-[#D8BA73] text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5 text-[#D8BA73]" />
            <span className="hidden sm:inline">Inventory & Clues</span>
          </button>

          <button
            type="button"
            onClick={() => setShowHints(true)}
            className="px-3 py-2 bg-[#101014]/90 border border-[#D8BA73]/50 hover:bg-[#D8BA73] hover:text-black text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Lightbulb className="w-3.5 h-3.5 text-[#FCD34D]" />
            <span>Hints ({3 - hintsRevealed.length}/3)</span>
          </button>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="p-2 bg-[#101014]/90 border border-white/20 hover:border-white cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-white/60" /> : <Volume2 className="w-4 h-4 text-[#D8BA73]" />}
          </button>

          <button
            type="button"
            onClick={() => setPaused(true)}
            aria-label="Pause and settings"
            className="p-2 bg-[#101014]/90 border border-white/20 hover:border-white cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Exit 3D adventure"
            className="p-2 bg-[#8C1D2F]/90 border border-[#E06D7E]/40 hover:bg-[#8C1D2F] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Collapsible Inventory & Clue Journal Drawer */}
      {showMissionLog && (
        <div className="fixed top-24 left-3 sm:left-4 z-20 w-72 max-w-[calc(100vw-1.5rem)] bg-[#101014]/94 border border-white/20 p-3.5 space-y-2.5 text-xs max-h-[55dvh] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-white/15 pb-1.5">
            <span className="font-semibold uppercase tracking-wider text-[10px] text-[#D8BA73]">
              Collected Inventory & Evidence
            </span>
            <button type="button" onClick={() => setShowMissionLog(false)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div>
            <div className="text-[10px] uppercase text-white/55 mb-1">Keys & Relics</div>
            {collectedItemsList.length === 0 ? (
              <div className="text-white/50 text-[11px]">None collected yet — open desks & cupboards!</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {collectedItemsList.map((it) => (
                  <span
                    key={it.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#1B1B22] border border-[#D8BA73]/40 text-[#FCD34D] text-[11px]"
                  >
                    <KeyRound className="w-3 h-3" />
                    {it.label}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="text-[10px] uppercase text-white/55 mb-1">World Story</div>
            <p className="text-[11px] text-white/80 leading-relaxed">{sceneCfg.storyHook}</p>
          </div>
        </div>
      )}

      {/* Center Crosshair + Contextual Interact Prompt */}
      {!stateRef.current.modalOpen && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
          <div className="relative flex flex-col items-center">
            <div
              className={`w-2.5 h-2.5 rounded-full border transition-transform ${
                hoveredTarget
                  ? 'scale-150 bg-[#D8BA73] border-white'
                  : 'bg-white/60 border-black/60'
              }`}
            />
            {hoveredTarget && (
              <div className="mt-5 px-3 py-1.5 bg-[#101014]/92 border border-[#D8BA73] text-[11px] font-semibold tracking-wide text-white whitespace-nowrap shadow-lg">
                [E / Click / Tap] {hoveredTarget.label}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Status Toast */}
      {toastMsg && (
        <div className="pointer-events-none fixed top-24 left-1/2 -translate-x-1/2 z-30 max-w-md px-4 py-2.5 bg-[#121217]/95 border border-white/25 text-xs font-medium text-center shadow-xl">
          <span
            className={
              toastMsg.type === 'ok'
                ? 'text-[#6EE7B7]'
                : toastMsg.type === 'err'
                  ? 'text-[#FCA5A5]'
                  : 'text-[#FDE68A]'
            }
          >
            {toastMsg.text}
          </span>
        </div>
      )}

      {/* Bottom Controls Strip (Desktop Help + Mobile Dual Touch Controls) */}
      {!stateRef.current.modalOpen && (
        <>
          {/* Mobile / Tablet Touch Controls: Left Thumbstick + Right Look Area + Interact Button */}
          <div className="lg:hidden fixed inset-x-0 bottom-0 z-20 pointer-events-none p-4 flex items-end justify-between">
            {/* Left Virtual Joystick */}
            <div
              className="pointer-events-auto relative w-28 h-28 rounded-full bg-[#101014]/75 border-2 border-white/25 flex items-center justify-center touch-none"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                const rect = e.currentTarget.getBoundingClientRect();
                joystickStartRef.current = {
                  id: e.pointerId,
                  cx: rect.left + rect.width / 2,
                  cy: rect.top + rect.height / 2,
                };
              }}
              onPointerMove={(e) => {
                const st = joystickStartRef.current;
                if (!st || st.id !== e.pointerId) return;
                const maxR = 40;
                const dx = e.clientX - st.cx;
                const dy = e.clientY - st.cy;
                const dist = Math.hypot(dx, dy);
                const clampedX = dist > maxR ? (dx / dist) * maxR : dx;
                const clampedY = dist > maxR ? (dy / dist) * maxR : dy;
                setJoyKnob({ x: clampedX, y: clampedY });
                touchMoveRef.current = { x: clampedX / maxR, y: clampedY / maxR };
              }}
              onPointerUp={(e) => {
                if (joystickStartRef.current?.id === e.pointerId) {
                  joystickStartRef.current = null;
                  setJoyKnob({ x: 0, y: 0 });
                  touchMoveRef.current = { x: 0, y: 0 };
                }
              }}
              onPointerCancel={() => {
                joystickStartRef.current = null;
                setJoyKnob({ x: 0, y: 0 });
                touchMoveRef.current = { x: 0, y: 0 };
              }}
            >
              <div
                className="w-11 h-11 rounded-full bg-[#D8BA73] border-2 border-white shadow"
                style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
              />
            </div>

            {/* Right Touch Look Strip + Big Interact Button */}
            <div className="flex items-end gap-3">
              <div
                aria-label="Touch camera look pad"
                className="pointer-events-auto w-28 h-24 rounded-lg bg-[#101014]/60 border border-white/20 flex items-center justify-center text-[10px] uppercase tracking-wider text-white/70 touch-none"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  lookTouchRef.current = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY };
                }}
                onPointerMove={(e) => {
                  const lk = lookTouchRef.current;
                  if (!lk || lk.id !== e.pointerId) return;
                  const dx = e.clientX - lk.lastX;
                  const dy = e.clientY - lk.lastY;
                  lk.lastX = e.clientX;
                  lk.lastY = e.clientY;
                  playerYawRef.current -= dx * 0.0065;
                  playerPitchRef.current = Math.max(
                    -Math.PI * 0.42,
                    Math.min(Math.PI * 0.42, playerPitchRef.current - dy * 0.0055)
                  );
                }}
                onPointerUp={() => {
                  lookTouchRef.current = null;
                }}
              >
                Drag Look
              </div>

              <button
                type="button"
                disabled={!hoveredTarget || busyAction}
                onClick={() => interactTriggerRef.current()}
                className={`pointer-events-auto min-w-[100px] h-14 px-4 font-semibold text-xs uppercase tracking-wider border flex items-center justify-center gap-1.5 cursor-pointer ${
                  hoveredTarget
                    ? 'bg-[#8C1D2F] border-[#F43F5E] text-white'
                    : 'bg-[#101014]/75 border-white/20 text-white/45'
                }`}
              >
                <Hand className="w-4 h-4" />
                <span>{hoveredTarget ? 'Interact' : 'Aim'}</span>
              </button>
            </div>
          </div>

          {/* Desktop Subtle Bottom Controls Guide */}
          <div className="hidden lg:flex pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-20 items-center gap-4 px-4 py-1.5 bg-[#101014]/88 border border-white/15 text-[11px] text-white/75">
            <span><strong className="text-[#D8BA73]">WASD / Arrows</strong> Walk</span>
            <span><strong className="text-[#D8BA73]">Drag Mouse</strong> Look Around</span>
            <span><strong className="text-[#D8BA73]">E / Space / Click</strong> Open · Pick Up · Inspect</span>
            <span><strong className="text-[#D8BA73]">H</strong> 3 Free Hints</span>
            <span><strong className="text-[#D8BA73]">Esc</strong> Pause</span>
          </div>
        </>
      )}

      {/* ==================== EVIDENCE / PHOTO / DOCUMENT INSPECTOR MODAL ==================== */}
      {activeDoc && (
        <div className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#16151A] border border-[#D8BA73] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-white/15 pb-3">
              <div className="flex items-center gap-2 text-[#D8BA73]">
                <FileText className="w-4 h-4" />
                <span className="text-[11px] uppercase tracking-[0.16em] font-semibold">
                  {activeDoc.docType.toUpperCase()} EVIDENCE · INSPECTED
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveDoc(null)}
                className="p-1 border border-white/20 hover:border-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <h3 className="font-display text-xl font-semibold text-white">{activeDoc.title}</h3>
            <div className="p-4 bg-[#F3EAD8] text-[#1C1917] border-2 border-[#8C1D2F]/50 space-y-2">
              <div className="font-serif font-bold text-base border-b border-[#1C1917]/20 pb-1">
                {activeDoc.headline}
              </div>
              {activeDoc.bodyLines.map((line, i) => (
                <p key={i} className="font-mono text-xs leading-relaxed">
                  {line}
                </p>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setActiveDoc(null)}
                className="px-5 py-2 bg-[#D8BA73] text-black text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                Keep Exploring
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 3D NPC INTERROGATION MODAL ==================== */}
      {activeNpc && (
        <div className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#16151A] border border-[#D8BA73] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-white/15 pb-3">
              <div className="flex items-center gap-2 text-[#D8BA73]">
                <MessageSquare className="w-4 h-4" />
                <span className="text-[11px] uppercase tracking-[0.16em] font-semibold">
                  SUSPECT / WITNESS INTERROGATION
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveNpc(null)}
                className="p-1 border border-white/20 hover:border-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <h3 className="font-display text-xl font-semibold text-white">{activeNpc.name}</h3>
              <div className="text-xs text-[#D8BA73]">{activeNpc.role}</div>
            </div>
            <div className="space-y-2 bg-[#101014] border border-white/10 p-4 text-xs text-white/90 leading-relaxed">
              {activeNpc.dialogueLines.map((ln, idx) => (
                <p key={idx}>“{ln}”</p>
              ))}
            </div>
            <div className="p-3 bg-[#1E1418] border border-[#8C1D2F]/60 text-xs text-[#FCA5A5]">
              <strong>Detective Observation:</strong> {activeNpc.suspiciousNote}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setActiveNpc(null)}
                className="px-5 py-2 bg-[#D8BA73] text-black text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                Resume Investigation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== INTERACTIVE MECHANISM LOCK MODAL ==================== */}
      {showMechanismModal && (
        <div className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitMechanism}
            className="w-full max-w-lg bg-[#16151A] border border-[#D8BA73] p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/15 pb-3">
              <div className="flex items-center gap-2 text-[#D8BA73]">
                <Lock className="w-4 h-4" />
                <span className="text-[11px] uppercase tracking-[0.16em] font-semibold">
                  {sceneCfg.mechanism.label}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowMechanismModal(false)}
                className="p-1 border border-white/20 hover:border-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-white/85 leading-relaxed">{sceneCfg.mechanism.prompt}</p>

            {sceneCfg.mechanism.inputMode === 'suspect_verdict' && sceneCfg.mechanism.options ? (
              <div className="space-y-2">
                {sceneCfg.mechanism.options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedOptionId(opt.id)}
                    className={`w-full text-left px-3.5 py-2.5 border text-xs transition-colors cursor-pointer ${
                      selectedOptionId === opt.id
                        ? 'border-[#D8BA73] bg-[#D8BA73]/15 text-white font-semibold'
                        : 'border-white/20 bg-[#101014] text-white/80 hover:border-white/50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : sceneCfg.mechanism.inputMode === 'switch_pattern' ? (
              <div className="p-3 bg-[#101014] border border-white/15 text-xs text-white/80">
                Wall switches toggled so far: {(cfg.toggledSwitchIds || []).length} / {sceneCfg.switches.length}.
                Click Verify Alignment once all switches & relays match the room blueprint.
              </div>
            ) : (
              <div className="space-y-2">
                <label className="block text-[11px] uppercase tracking-wider text-[#D8BA73] font-semibold">
                  {sceneCfg.mechanism.inputMode === 'code_digits'
                    ? `Enter ${sceneCfg.mechanism.dialCount || 4}-Digit Vault Code`
                    : 'Enter Decoded Passphrase'}
                </label>
                <input
                  type="text"
                  autoFocus
                  value={mechanismInput}
                  onChange={(e) => setMechanismInput(e.target.value)}
                  placeholder={
                    sceneCfg.mechanism.inputMode === 'code_digits' ? 'e.g. 4829' : 'e.g. CIPHER'
                  }
                  className="w-full px-3.5 py-2.5 bg-[#0D0D10] border border-white/25 text-white font-mono-tabular text-base tracking-[0.2em] focus:outline-none focus:border-[#D8BA73]"
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowMechanismModal(false);
                  setShowHints(true);
                }}
                className="text-xs text-[#FCD34D] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span>Need a Free Hint? ({3 - hintsRevealed.length} left)</span>
              </button>

              <button
                type="submit"
                disabled={busyAction}
                className="px-5 py-2.5 bg-[#8C1D2F] hover:bg-[#a62238] text-white text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                {busyAction ? 'Verifying...' : 'Unlock Mechanism'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== 3 FREE PROGRESSIVE HINTS MODAL ==================== */}
      {showHints && (
        <div className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#16151A] border border-[#D8BA73] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/15 pb-3">
              <div className="flex items-center gap-2 text-[#FCD34D]">
                <Lightbulb className="w-4 h-4" />
                <span className="text-xs uppercase tracking-[0.16em] font-semibold">
                  3 Free Progressive Hints
                </span>
              </div>
              <button type="button" onClick={() => setShowHints(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {[0, 1, 2].map((idx) => {
                const text = hintsRevealed[idx];
                return (
                  <div
                    key={idx}
                    className={`p-3 border text-xs ${
                      text
                        ? 'border-[#D8BA73]/50 bg-[#1F1C18] text-white'
                        : 'border-white/15 bg-[#101014] text-white/50'
                    }`}
                  >
                    <div className="text-[10px] font-mono-tabular uppercase text-[#D8BA73] mb-1">
                      Hint #{idx + 1} (Free)
                    </div>
                    {text ? text : 'Locked — click Reveal Next Hint below.'}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-1">
              {hintsRevealed.length < 3 ? (
                <button
                  type="button"
                  disabled={hintBusy}
                  onClick={handleRevealHint}
                  className="px-4 py-2 bg-[#D8BA73] text-black text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  {hintBusy ? 'Revealing...' : `Reveal Hint ${nextHintIndex} / 3 (Free)`}
                </button>
              ) : (
                <span className="text-[11px] text-white/60">All 3 free hints revealed.</span>
              )}
              <button
                type="button"
                onClick={() => setShowHints(false)}
                className="px-4 py-2 border border-white/25 text-xs font-semibold cursor-pointer"
              >
                Back to 3D World
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PAUSE & QUALITY SETTINGS MODAL ==================== */}
      {paused && (
        <div className="fixed inset-0 z-40 bg-black/85 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#16151A] border border-white/25 p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-white/15 pb-3">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-[#D8BA73]" />
                <h3 className="font-display text-lg font-semibold">Paused · 3D Settings</h3>
              </div>
              <button type="button" onClick={() => setPaused(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] uppercase tracking-wider text-white/65 font-semibold">
                Graphics Quality
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['low', 'medium', 'high'] as QualityPreset[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQuality(q)}
                    className={`py-2 text-xs uppercase font-semibold border cursor-pointer ${
                      quality === q
                        ? 'bg-[#D8BA73] text-black border-[#D8BA73]'
                        : 'bg-[#101014] text-white/80 border-white/20'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 bg-[#101014] border border-white/15 text-xs space-y-1 text-white/80">
              <div><strong>Desktop:</strong> WASD / Arrows to walk · Mouse Drag to look · E / Click to interact</div>
              <div><strong>Mobile:</strong> Left Stick to walk · Right Pad drag to look · Tap Interact</div>
            </div>

            <div className="flex flex-wrap gap-2 justify-end">
              <button
                type="button"
                onClick={toggleMute}
                className="px-4 py-2 border border-white/25 text-xs font-semibold cursor-pointer"
              >
                {muted ? 'Unmute Music & SFX' : 'Mute Audio'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-[#8C1D2F] text-[#FCA5A5] text-xs font-semibold cursor-pointer"
              >
                Save & Exit World
              </button>
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="px-5 py-2 bg-[#D8BA73] text-black text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Resume</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CHAPTER VICTORY / EPILOGUE OVERLAY ==================== */}
      {endingBanner && (
        <div className="fixed inset-0 z-40 bg-black/85 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#16151A] border-2 border-[#D8BA73] p-6 sm:p-7 space-y-4">
            <div className="flex items-center gap-2 text-[#6EE7B7] text-xs font-bold uppercase tracking-[0.16em]">
              <CheckCircle2 className="w-5 h-5" />
              <span>Chapter {slot.slotIndex} Completed · Level {cfg.levelNumber}/50</span>
            </div>
            <h2 className="font-display text-2xl font-semibold text-white">{sceneCfg.worldTitle}</h2>
            <p className="text-xs sm:text-sm text-white/85 leading-relaxed">{endingBanner}</p>

            <div className="p-3 bg-[#101014] border border-white/15 flex items-center justify-between text-xs font-mono-tabular">
              <span>Dress Challenge Progress</span>
              <span className="text-[#D8BA73] font-bold">
                {sessionProgress.completedCount} / {sessionProgress.totalRequired} Chapters Cleared
              </span>
            </div>

            {sessionProgress.completedCount >= sessionProgress.totalRequired && (
              <div className="p-3.5 bg-[#14532D]/40 border border-[#22C55E] flex items-center gap-2.5 text-xs text-[#86EFAC]">
                <Award className="w-5 h-5 shrink-0" />
                <span>ALL 5 CONNECTED MYSTERY CHAPTERS CLEARED — SPECIAL DRESS PRICE UNLOCKED!</span>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEndingBanner(null)}
                className="px-4 py-2 border border-white/25 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Explore Room</span>
              </button>
              {onNextSlot && nextSlotTitle ? (
                <button
                  type="button"
                  onClick={() => {
                    setEndingBanner(null);
                    onNextSlot();
                  }}
                  className="px-5 py-2 bg-[#8C1D2F] hover:bg-[#a62238] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Next Chapter: {nextSlotTitle}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 bg-[#D8BA73] text-black text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  Return to Dress Page
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
