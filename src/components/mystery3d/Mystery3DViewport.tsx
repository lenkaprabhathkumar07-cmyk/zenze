import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  DoorOpen,
  Eye,
  FileText,
  Flashlight,
  Hand,
  KeyRound,
  Lightbulb,
  Loader2,
  Lock,
  MessageSquare,
  MousePointer,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useMobileLandscape } from './useMobileLandscape';
import type {
  CustomerMysterySession,
  CustomerMysterySlotItem,
  Mystery3DContainerSpec,
  Mystery3DDocumentSpec,
  Mystery3DDoorSpec,
  Mystery3DItemSpec,
  Mystery3DNpcSpec,
  Mystery3DSceneConfig,
} from '../../shared/types';
import { mystery3dAudio } from './audio';
import { buildBiomeEnvironmentExtras } from './environment';
import { buildLocationWorld } from './locations/buildLocationWorld';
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
import { LootDocumentThumbnail, LootItemThumbnail } from './LootThumbnail';
import { MissionJournalIcon } from './MissionJournalIcon';
import { createProceduralFloorPbr, createProceduralWallPbr } from './textures';
import { Mystery3DVfxEngine } from './vfx';
import { computeMissionSteps } from '../../shared/missionTracker';
import type { CartUnlockSavedGameState } from '../../shared/cartUnlock';

type QualityPreset = 'low' | 'medium' | 'high';
type BagTab = 'objects' | 'keys' | 'clues' | 'journal';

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
  exitConfirmSignal?: number;
  onClose: () => void;
  challengeTimer?: {
    expiresAt: string;
    serverNowOffsetMs?: number;
    label?: string;
  } | null;
  onChallengeTimerExpire?: () => void;
  completionActionLabel?: string;
  onAllLevelsComplete?: () => void;
  initialSavedState?: CartUnlockSavedGameState | null;
  completedLevelSlots?: number[];
  onPauseRequest?: (
    snapshot: {
      currentLevel: number;
      currentSlotIndex: number;
      completedLevels: number[];
      savedState: CartUnlockSavedGameState;
    },
    options?: { keepalive?: boolean; silent?: boolean }
  ) => Promise<void> | void;
  onGameReady?: () => Promise<boolean | void> | void;
  onLaunchError?: (message: string) => void;
}

interface ColliderBox {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  active: boolean;
  isWall?: boolean;
}

interface NearbyLootEntry {
  kind: 'item' | 'document';
  id: string;
  label: string;
  categoryLabel: string;
  distance: number;
  itemType?: Mystery3DItemSpec['itemType'];
  colorHex?: string;
  docType?: Mystery3DDocumentSpec['docType'];
  radius: number;
}

function getLootPickupRadius(kind: 'item' | 'document', itemType?: Mystery3DItemSpec['itemType']): number {
  if (kind === 'document') return 2.6;
  switch (itemType) {
    case 'brass_key':
    case 'silver_key':
    case 'emerald_key':
    case 'master_key':
    case 'keycard':
    case 'battery':
    case 'note_item':
    case 'puzzle_half_a':
    case 'puzzle_half_b':
      return 2.6;
    case 'flashlight':
    case 'tool_prybar':
    case 'gear':
    case 'crystal':
    case 'seal':
    case 'medallion':
    default:
      return 3.0;
  }
}

function getLootCategoryLabel(spec: Mystery3DItemSpec): string {
  if (spec.category === 'key' || spec.itemType.includes('key') || spec.itemType === 'keycard') return 'KEY';
  if (spec.category === 'power' || spec.itemType === 'battery') return 'POWER CELL';
  if (spec.category === 'puzzle' || spec.itemType.startsWith('puzzle_')) return 'PUZZLE PIECE';
  if (spec.category === 'tool' || spec.itemType === 'flashlight' || spec.itemType === 'tool_prybar') return 'TOOL';
  if (spec.category === 'note' || spec.itemType === 'note_item') return 'DOCUMENT';
  return 'RELIC';
}

function detectDefaultQuality(): QualityPreset {
  if (typeof window === 'undefined') return 'medium';
  try {
    const probe = document.createElement('canvas').getContext('webgl2');
    if (probe) {
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param) || '');
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      if (/swiftshader|llvmpipe|mesa|softpipe|Software|Basic Render/i.test(gpu)) {
        return 'low';
      }
    }
  } catch {
    // ignore probe failure
  }
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const mem =
    typeof navigator !== 'undefined'
      ? (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4
      : 4;
  if (cores <= 2 || mem <= 2) return 'low';
  if (window.innerWidth < 768 || cores <= 4) return 'medium';
  return 'high';
}

function normalizeDisplayItemPos(it: Mystery3DItemSpec): { x: number; y: number; z: number } {
  // Floor-dropped items always stay physically on the floor where the player dropped them
  if (it.y <= 0.15) {
    return { x: it.x, y: it.y, z: it.z };
  }
  // Keep container items cleanly visible inside open drawers/cupboards/chests even for pre-existing cached sessions
  if (it.parentContainerId === 'cont_desk') {
    return { x: it.x, y: Math.max(it.y, 0.785), z: Math.max(it.z, -2.84) };
  }
  if (it.parentContainerId === 'cont_cupboard') {
    return {
      x: it.id === 'key_vault_silver' ? 3.82 : it.id === 'piece_crest_b' ? 4.38 : it.x,
      y: Math.max(it.y, 1.04),
      z: Math.min(Math.max(it.z, -3.58), -3.48),
    };
  }
  if (it.parentContainerId === 'cont_safe') {
    return { x: it.x, y: Math.max(it.y, 0.7), z: it.z };
  }
  return { x: it.x, y: it.y, z: it.z };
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
  exitConfirmSignal = 0,
  onClose,
  challengeTimer = null,
  onChallengeTimerExpire,
  completionActionLabel,
  onAllLevelsComplete,
  initialSavedState = null,
  completedLevelSlots = [],
  onPauseRequest,
  onGameReady,
  onLaunchError,
}: Props) {
  const onGameReadyRef = useRef(onGameReady);
  onGameReadyRef.current = onGameReady;
  const onLaunchErrorRef = useRef(onLaunchError);
  onLaunchErrorRef.current = onLaunchError;
  const gameReadyNotifiedRef = useRef(false);
  const launchErrorNotifiedRef = useRef(false);
  const mysteryBase = useMemo(
    () => apiBasePath.replace(/\/(tasks|mystery)$/, '/mystery'),
    [apiBasePath]
  );

  const [challengeRemainingSec, setChallengeRemainingSec] = useState<number | null>(() => {
    if (!challengeTimer?.expiresAt) return null;
    const expMs = Date.parse(challengeTimer.expiresAt);
    if (!Number.isFinite(expMs)) return null;
    const offset = challengeTimer.serverNowOffsetMs || 0;
    return Math.max(0, Math.ceil((expMs - (Date.now() + offset)) / 1000));
  });
  const timerExpireFiredRef = useRef(false);

  useEffect(() => {
    timerExpireFiredRef.current = false;
    if (!challengeTimer?.expiresAt) {
      setChallengeRemainingSec(null);
      return;
    }
    const expMs = Date.parse(challengeTimer.expiresAt);
    if (!Number.isFinite(expMs)) {
      setChallengeRemainingSec(null);
      return;
    }
    const offset = challengeTimer.serverNowOffsetMs || 0;
    const tick = () => {
      const rem = Math.max(0, Math.ceil((expMs - (Date.now() + offset)) / 1000));
      setChallengeRemainingSec(rem);
      if (rem <= 0 && !timerExpireFiredRef.current) {
        timerExpireFiredRef.current = true;
        onChallengeTimerExpire?.();
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [challengeTimer?.expiresAt, challengeTimer?.serverNowOffsetMs, onChallengeTimerExpire]);

  const cfg = slot.publicConfig;
  const sceneCfg = cfg.scene3d as Mystery3DSceneConfig;
  const isCompleted = slot.status === 'Completed';

  const mountRef = useRef<HTMLDivElement | null>(null);
  const viewportRootRef = useRef<HTMLDivElement | null>(null);
  const {
    isMobile,
    effectiveOrientation,
    layoutMode,
    layoutModeRef,
    resizeVersion,
    toggleOrientation,
    exitLandscapeMode,
  } = useMobileLandscape(viewportRootRef);
  const triggerResizeRef = useRef<() => void>(() => {});
  const [loading3D, setLoading3D] = useState(true);
  const [loadProgress, setLoadProgress] = useState(4);
  const [, setLoadStage] = useState('Initializing 3D engine...');
  const [sceneReady, setSceneReady] = useState(false);
  const startedSlotKeysRef = useRef<Set<string>>(new Set());
  const [webglError, setWebglError] = useState<string | null>(null);
  const [quality, setQuality] = useState<QualityPreset>(() => detectDefaultQuality());
  const [missionGuideOpen, setMissionGuideOpen] = useState<boolean>(false);
  const missionGuideOpenRef = useRef<boolean>(false);
  useEffect(() => {
    missionGuideOpenRef.current = missionGuideOpen;
  }, [missionGuideOpen]);
  const [missionPulseKey, setMissionPulseKey] = useState<number>(0);
  const [missionNotice, setMissionNotice] = useState<{
    heading: string;
    detail: string;
    nextDetail?: string;
    kind: 'completed' | 'new';
    ts: number;
  } | null>(null);
  const missionTrackRef = useRef<{
    key: string;
    initialized: boolean;
    doneIds: Set<string>;
    activeId: string | null;
  }>({
    key: '',
    initialized: false,
    doneIds: new Set(),
    activeId: null,
  });
  const [pickupBanner, setPickupBanner] = useState<{
    label: string;
    kind: 'key' | 'clue' | 'object';
    ts: number;
  } | null>(null);
  const [bagBounceKey, setBagBounceKey] = useState<number>(0);
  const [keysBounceKey, setKeysBounceKey] = useState<number>(0);
  const [nearbyLoot, setNearbyLoot] = useState<NearbyLootEntry[]>([]);
  const [pickupBusyIds, setPickupBusyIds] = useState<Record<string, boolean>>({});
  const pickingUpIdsRef = useRef<Set<string>>(new Set());
  const startPickupAnimRef = useRef<(itemId: string) => void>(() => {});
  const restoreItemMeshRef = useRef<(itemId: string) => void>(() => {});
  const proximityTriggerRef = useRef<() => boolean>(() => false);
  const vfxApiRef = useRef<{
    pickup: (x: number, y: number, z: number, isKey: boolean, colorHex?: string) => void;
    doorUnlock: (x: number, y: number, z: number, rotY?: number) => void;
    doorSwing: (x: number, z: number) => void;
    clue: (x: number, y: number, z: number) => void;
    secretReveal: (x: number, z: number) => void;
    puzzleSolved: (x: number, y: number, z: number) => void;
    levelComplete: (x: number, z: number) => void;
  }>({
    pickup: () => {},
    doorUnlock: () => {},
    doorSwing: () => {},
    clue: () => {},
    secretReveal: () => {},
    puzzleSolved: () => {},
    levelComplete: () => {},
  });
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [showHints, setShowHints] = useState(false);
  const lastExitSignalRef = useRef<number>(exitConfirmSignal);
  const pauseHandledOnExitRef = useRef(false);
  const buildPauseSnapshotRef = useRef<() => {
    currentLevel: number;
    currentSlotIndex: number;
    completedLevels: number[];
    savedState: CartUnlockSavedGameState;
  }>(() => ({
    currentLevel: slot.slotIndex,
    currentSlotIndex: slot.slotIndex,
    completedLevels: completedLevelSlots,
    savedState: { currentSlotIndex: slot.slotIndex, currentLevel: slot.slotIndex },
  }));
  const onPauseRequestRef = useRef(onPauseRequest);
  onPauseRequestRef.current = onPauseRequest;
  const isCompletedRef = useRef(isCompleted);
  isCompletedRef.current = isCompleted;
  const initialSavedStateRef = useRef<CartUnlockSavedGameState | null>(initialSavedState);
  const appliedSavedPuzzleRef = useRef(false);
  const livePlayerPosRef = useRef<{ x: number; y: number; z: number } | null>(null);

  const handleExitViewport = useCallback(async () => {
    if (onPauseRequestRef.current && !isCompletedRef.current && !pauseHandledOnExitRef.current) {
      pauseHandledOnExitRef.current = true;
      try {
        await Promise.race([
          Promise.resolve(onPauseRequestRef.current(buildPauseSnapshotRef.current(), { keepalive: true })),
          new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
        ]);
      } catch {
        // Never block exit if pause network request fails
      }
    }
    exitLandscapeMode();
    onClose();
  }, [exitLandscapeMode, onClose]);

  const requestExitLevel = useCallback(() => {
    if (isCompleted || webglError || !sceneCfg) {
      handleExitViewport();
      return;
    }
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // ignore pointer lock release errors
    }
    setShowExitConfirm(true);
  }, [isCompleted, webglError, sceneCfg, handleExitViewport]);

  useEffect(() => {
    if (exitConfirmSignal > lastExitSignalRef.current) {
      lastExitSignalRef.current = exitConfirmSignal;
      requestExitLevel();
    }
  }, [exitConfirmSignal, requestExitLevel]);
  const [showInventoryBag, setShowInventoryBag] = useState(false);
  const [bagTab, setBagTab] = useState<BagTab>('objects');
  const [selectedKeyId, setSelectedKeyId] = useState<string | null>(null);
  const [combineSourceId, setCombineSourceId] = useState<string | null>(null);
  const [clueSearch, setClueSearch] = useState('');
  const [compareSlotA, setCompareSlotA] = useState<string>('');
  const [compareSlotB, setCompareSlotB] = useState<string>('');
  const [noteTitleInput, setNoteTitleInput] = useState('');
  const [noteContentInput, setNoteContentInput] = useState('');
  const [journalBusy, setJournalBusy] = useState(false);

  const [showControlsDock, setShowControlsDock] = useState(true);
  const [pointerLocked, setPointerLocked] = useState(false);

  const [hoveredTarget, setHoveredTarget] = useState<{
    kind: string;
    id: string;
    label: string;
  } | null>(null);

  // Contextual Action Menus (Door, Pickup Object, Container Lock)
  const [activeDoorMenuId, setActiveDoorMenuId] = useState<string | null>(null);
  const [activeItemMenuId, setActiveItemMenuId] = useState<string | null>(null);
  const [activeContainerMenuId, setActiveContainerMenuId] = useState<string | null>(null);
  const [doorInspectNote, setDoorInspectNote] = useState<string | null>(null);

  const [activeDoc, setActiveDoc] = useState<Mystery3DDocumentSpec | null>(null);
  const [docZoom, setDocZoom] = useState<number>(1);
  const [hintTab, setHintTab] = useState<'hints' | 'compare'>('hints');
  const [hintCmpA, setHintCmpA] = useState<string>('hint:0');
  const [hintCmpB, setHintCmpB] = useState<string>('');
  const [activeNpc, setActiveNpc] = useState<Mystery3DNpcSpec | null>(null);
  const [inspectingItem, setInspectingItem] = useState<Mystery3DItemSpec | null>(null);
  const [showMechanismModal, setShowMechanismModal] = useState(false);
  const [mechanismInput, setMechanismInput] = useState('');
  const [selectedOptionId, setSelectedOptionId] = useState('');
  const [mechanismFeedback, setMechanismFeedback] = useState<{
    status: 'wrong' | 'correct';
    message: string;
    ts: number;
  } | null>(null);
  const mechanismCloseTimerRef = useRef<number | null>(null);

  const closeMechanismModal = useCallback(() => {
    if (mechanismCloseTimerRef.current !== null) {
      window.clearTimeout(mechanismCloseTimerRef.current);
      mechanismCloseTimerRef.current = null;
    }
    setShowMechanismModal(false);
    setMechanismFeedback(null);
  }, []);

  useEffect(() => {
    return () => {
      if (mechanismCloseTimerRef.current !== null) {
        window.clearTimeout(mechanismCloseTimerRef.current);
      }
    };
  }, []);

  const [toastMsg, setToastMsg] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const [trapFlash, setTrapFlash] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [hintBusy, setHintBusy] = useState(false);
  const [endingBanner, setEndingBanner] = useState<string | null>(
    isCompleted ? sceneCfg?.endingSummary || slot.completedSummary : null
  );

  // Tumbler dial digits state synchronized with mechanismInput
  const dialCount = sceneCfg?.mechanism?.dialCount || 4;
  const dialDigits = useMemo(() => {
    const clean = mechanismInput.replace(/\D/g, '').padEnd(dialCount, '0').slice(0, dialCount);
    return clean.split('').map((c) => Number(c) || 0);
  }, [mechanismInput, dialCount]);

  const setDialDigit = (idx: number, delta: number) => {
    mystery3dAudio.playDialClick();
    const arr = [...dialDigits];
    arr[idx] = (arr[idx] + delta + 10) % 10;
    setMechanismInput(arr.join(''));
    setMechanismFeedback((prev) => (prev?.status === 'wrong' ? null : prev));
  };

  const syncSceneItemsRef = useRef<(latestSceneCfg?: Mystery3DSceneConfig) => void>(() => {});
  const calcDropPointRef = useRef<() => { x: number; y: number; z: number }>(() => ({
    x: 0,
    y: 0.04,
    z: 0,
  }));

  // Runtime synced state ref for 60fps loop
  const stateRef = useRef({
    collected: new Set<string>(cfg.collectedItemIds || []),
    held: new Set<string>(cfg.heldItemIds || cfg.collectedItemIds || []),
    openedContainers: new Set<string>(cfg.openedContainerIds || []),
    openedDoors: new Set<string>(cfg.openedDoorIds || []),
    unlockedDoors: new Set<string>(cfg.unlockedDoorIds || cfg.openedDoorIds || []),
    lockedDoors: new Set<string>(cfg.lockedDoorIds || []),
    revealedSecrets: new Set<string>(cfg.revealedSecretIds || []),
    inspectedDocs: new Set<string>(cfg.inspectedDocIds || []),
    talkedNpcs: new Set<string>(cfg.talkedNpcIds || []),
    toggledSwitches: new Set<string>(cfg.toggledSwitchIds || []),
    disarmedTraps: new Set<string>(cfg.disarmedTrapIds || []),
    mechanismSolved: Boolean(cfg.mechanismSolved || isCompleted),
    exitUnlocked: Boolean(cfg.mechanismSolved || isCompleted),
    flashlightPowered: Boolean(cfg.flashlightPowered),
    flashlightOn: Boolean(cfg.flashlightOn),
    paused: false,
    modalOpen: false,
    completed: isCompleted,
    inspectItemSpec: null as Mystery3DItemSpec | null,
  });

  useEffect(() => {
    const s = stateRef.current;
    s.collected = new Set(cfg.collectedItemIds || []);
    s.held = new Set(cfg.heldItemIds || cfg.collectedItemIds || []);
    s.openedContainers = new Set(cfg.openedContainerIds || []);
    s.openedDoors = new Set(cfg.openedDoorIds || []);
    s.unlockedDoors = new Set(cfg.unlockedDoorIds || cfg.openedDoorIds || []);
    s.lockedDoors = new Set(cfg.lockedDoorIds || []);
    s.revealedSecrets = new Set(cfg.revealedSecretIds || []);
    s.inspectedDocs = new Set(cfg.inspectedDocIds || []);
    s.talkedNpcs = new Set(cfg.talkedNpcIds || []);
    s.toggledSwitches = new Set(cfg.toggledSwitchIds || []);
    s.disarmedTraps = new Set(cfg.disarmedTrapIds || []);
    s.mechanismSolved = Boolean(cfg.mechanismSolved || slot.status === 'Completed');
    s.exitUnlocked = Boolean(cfg.mechanismSolved || slot.status === 'Completed');
    s.flashlightPowered = Boolean(cfg.flashlightPowered);
    s.flashlightOn = Boolean(cfg.flashlightOn);
    s.completed = slot.status === 'Completed';
    if (slot.status === 'Completed') {
      setEndingBanner(sceneCfg?.endingSummary || slot.completedSummary);
    }
    syncSceneItemsRef.current(sceneCfg);
  }, [cfg, slot.status, slot.completedSummary, sceneCfg]);

  useEffect(() => {
    stateRef.current.paused = paused;
  }, [paused]);

  const isModalOpen = Boolean(
    activeDoc ||
      activeNpc ||
      inspectingItem ||
      activeDoorMenuId ||
      activeItemMenuId ||
      activeContainerMenuId ||
      showInventoryBag ||
      showMechanismModal ||
      showHints ||
      paused ||
      endingBanner
  );

  useEffect(() => {
    stateRef.current.inspectItemSpec = inspectingItem;
    stateRef.current.modalOpen = isModalOpen;
  }, [inspectingItem, isModalOpen]);

  const showToast = useCallback((type: 'ok' | 'err' | 'info', text: string) => {
    setToastMsg({ type, text });
  }, []);

  const triggerPickupBanner = useCallback((spec: Mystery3DItemSpec) => {
    const isKey =
      spec.category === 'key' || spec.itemType.includes('key') || spec.itemType === 'keycard';
    setPickupBanner({
      label: spec.label,
      kind: isKey ? 'key' : spec.itemType === 'note_item' ? 'clue' : 'object',
      ts: Date.now(),
    });
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 4000);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  useEffect(() => {
    if (!pickupBanner) return;
    const t = window.setTimeout(() => setPickupBanner(null), 2800);
    return () => window.clearTimeout(t);
  }, [pickupBanner]);

  useEffect(() => {
    if (!missionNotice) return;
    const t = window.setTimeout(() => setMissionNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [missionNotice]);

  const missionSteps = useMemo(
    () =>
      computeMissionSteps(
        sceneCfg,
        {
          openedContainerIds: cfg.openedContainerIds,
          collectedItemIds: cfg.collectedItemIds,
          heldItemIds: cfg.heldItemIds,
          unlockedDoorIds: cfg.unlockedDoorIds,
          openedDoorIds: cfg.openedDoorIds,
          inspectedDocIds: cfg.inspectedDocIds,
          revealedSecretIds: cfg.revealedSecretIds,
          toggledSwitchIds: cfg.toggledSwitchIds,
          mechanismSolved: cfg.mechanismSolved,
          completedMissionStepIds: cfg.completedMissionStepIds,
        },
        slot.status === 'Completed'
      ),
    [sceneCfg, cfg, slot.status]
  );
  const completedStepsCount = useMemo(
    () => missionSteps.filter((st) => st.done).length,
    [missionSteps]
  );
  const activeMissionStepIdx = useMemo(
    () => missionSteps.findIndex((st) => !st.done),
    [missionSteps]
  );
  const activeMissionStep = activeMissionStepIdx >= 0 ? missionSteps[activeMissionStepIdx] : null;
  const missionLocationName = useMemo(
    () => cfg.gameTitle.replace(/^\d+\.\s*/, '').trim().toUpperCase(),
    [cfg.gameTitle]
  );

  // Detect real verified mission progress transitions (never fires on initial load/reload)
  useEffect(() => {
    const key = `${slot.gameId}:${slot.levelNumber}:${slot.slotIndex}`;
    const nextDoneIds = new Set(missionSteps.filter((s) => s.done).map((s) => s.id));
    const nextActiveId = activeMissionStep?.id ?? null;
    const prev = missionTrackRef.current;

    if (!prev.initialized || prev.key !== key) {
      missionTrackRef.current = {
        key,
        initialized: true,
        doneIds: nextDoneIds,
        activeId: nextActiveId,
      };
      setMissionGuideOpen(false);
      setMissionPulseKey(0);
      setMissionNotice(null);
      return;
    }

    const newlyDone = missionSteps.filter((s) => s.done && !prev.doneIds.has(s.id));
    if (newlyDone.length > 0) {
      mystery3dAudio.playMissionStepComplete();
      const latest = newlyDone[newlyDone.length - 1];
      const allDoneNow = missionSteps.length > 0 && nextDoneIds.size >= missionSteps.length;
      setMissionNotice({
        heading: allDoneNow
          ? 'All Mission Steps Completed'
          : newlyDone.length > 1
            ? `${newlyDone.length} Mission Steps Completed`
            : 'Mission Step Completed',
        detail: latest.title,
        nextDetail: activeMissionStep ? `Next: ${activeMissionStep.title}` : undefined,
        kind: 'completed',
        ts: Date.now(),
      });
      if (nextActiveId && nextActiveId !== prev.activeId) {
        setMissionPulseKey((k) => k + 1);
      }
    } else if (nextActiveId && nextActiveId !== prev.activeId) {
      setMissionPulseKey((k) => k + 1);
      if (activeMissionStep) {
        setMissionNotice({
          heading: 'New Objective',
          detail: activeMissionStep.title,
          kind: 'new',
          ts: Date.now(),
        });
      }
    }

    missionTrackRef.current = {
      key,
      initialized: true,
      doneIds: nextDoneIds,
      activeId: nextActiveId,
    };
  }, [missionSteps, activeMissionStep, slot.gameId, slot.levelNumber, slot.slotIndex]);

  useEffect(() => {
    buildPauseSnapshotRef.current = () => {
      const s = stateRef.current;
      const doneStepIds = missionSteps.filter((st) => st.done).map((st) => st.id);
      const completedSet = new Set<number>(completedLevelSlots || []);
      if (slot.status === 'Completed' || s.completed) {
        completedSet.add(slot.slotIndex);
      }
      return {
        currentLevel: slot.slotIndex,
        currentSlotIndex: slot.slotIndex,
        completedLevels: Array.from(completedSet).sort((a, b) => a - b),
        savedState: {
          playerPosition: livePlayerPosRef.current
            ? {
                x: Number(livePlayerPosRef.current.x.toFixed(3)),
                y: Number(livePlayerPosRef.current.y.toFixed(3)),
                z: Number(livePlayerPosRef.current.z.toFixed(3)),
              }
            : null,
          cameraYaw: Number(targetYawRef.current.toFixed(4)),
          cameraPitch: Number(targetPitchRef.current.toFixed(4)),
          collectedObjects: Array.from(s.collected),
          heldObjects: Array.from(s.held),
          openedContainers: Array.from(s.openedContainers),
          openedDoors: Array.from(s.openedDoors),
          inspectedDocs: Array.from(s.inspectedDocs),
          talkedNpcs: Array.from(s.talkedNpcs),
          toggledSwitches: Array.from(s.toggledSwitches),
          disarmedTraps: Array.from(s.disarmedTraps),
          missionProgress: {
            completedStepsCount,
            totalStepsCount: missionSteps.length,
            activeStepId: activeMissionStep?.id ?? null,
            doneStepIds,
          },
          puzzleState: {
            mechanismSolved: Boolean(s.mechanismSolved),
            mechanismInput,
            selectedOptionId,
          },
          currentSlotIndex: slot.slotIndex,
          currentLevel: slot.slotIndex,
        },
      };
    };
  }, [
    missionSteps,
    completedStepsCount,
    activeMissionStep,
    completedLevelSlots,
    slot.slotIndex,
    slot.status,
    mechanismInput,
    selectedOptionId,
  ]);

  // Restore saved puzzle input once when resuming the same level
  useEffect(() => {
    if (appliedSavedPuzzleRef.current) return;
    const saved = initialSavedStateRef.current;
    if (!saved) return;
    if (saved.currentSlotIndex && saved.currentSlotIndex !== slot.slotIndex) return;
    appliedSavedPuzzleRef.current = true;
    if (saved.puzzleState?.mechanismInput) {
      setMechanismInput(saved.puzzleState.mechanismInput);
    }
    if (saved.puzzleState?.selectedOptionId) {
      setSelectedOptionId(saved.puzzleState.selectedOptionId);
    }
  }, [slot.slotIndex]);

  // Reset exit pause guard whenever player switches to another level slot
  useEffect(() => {
    pauseHandledOnExitRef.current = false;
  }, [slot.slotIndex]);

  // Automatically pause and save game state on browser navigation, refresh, tab close, or hiding tab
  useEffect(() => {
    if (!onPauseRequest) return;
    const sendSilentPause = () => {
      if (isCompletedRef.current || pauseHandledOnExitRef.current) return;
      if (sessionProgress.completedCount >= sessionProgress.totalRequired) return;
      try {
        void onPauseRequestRef.current?.(buildPauseSnapshotRef.current(), {
          keepalive: true,
          silent: true,
        });
      } catch {
        // ignore silent pause error
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        sendSilentPause();
      }
    };
    const onPageHide = () => sendSilentPause();
    const onBeforeUnload = () => sendSilentPause();

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [onPauseRequest, sessionProgress.completedCount, sessionProgress.totalRequired]);

  // Update mission ref tracking before continuing
  useEffect(() => {
    if (!sceneCfg || sceneCfg.items.length === 0) return;
  }, [sceneCfg]);

  // Reset loading state whenever level changes
  useEffect(() => {
    setSceneReady(false);
    setLoading3D(true);
    setLoadProgress(4);
    setLoadStage('Initializing 3D engine...');
  }, [slot.slotIndex, slot.gameId, slot.levelNumber]);

  // Ambient music + confirm launch + deduplicated Start API fired automatically as soon as scene is ready
  useEffect(() => {
    if (!sceneReady) return;
    if (sceneCfg?.musicProfile) {
      mystery3dAudio.startAmbient(sceneCfg.musicProfile);
    }
    let cancelled = false;
    const startKey = `${sessionKey}:${slot.slotIndex}:${slot.gameId}:${slot.levelNumber}`;
    const runStartFlow = async () => {
      if (!gameReadyNotifiedRef.current) {
        gameReadyNotifiedRef.current = true;
        if (onGameReadyRef.current) {
          const ok = await onGameReadyRef.current();
          if (cancelled || ok === false) return;
        }
      }
      if (slot.status === 'Not Started' && !startedSlotKeysRef.current.has(startKey)) {
        startedSlotKeysRef.current.add(startKey);
        try {
          const res = await apiRequest<{ started: boolean; session: CustomerMysterySession }>(
            `${mysteryBase}/${slot.slotIndex}/start`,
            {
              method: 'POST',
              token: customerToken || undefined,
              body: { sessionKey },
            }
          );
          if (!cancelled && res?.session) onSessionUpdate(res.session);
        } catch {
          startedSlotKeysRef.current.delete(startKey);
        }
      }
    };
    void runStartFlow();
    return () => {
      cancelled = true;
      mystery3dAudio.stopAmbient();
    };
  }, [sceneReady, slot.slotIndex, slot.gameId, slot.levelNumber]);

  // Keep Three.js renderer synchronized with native & CSS orientation toggles
  useEffect(() => {
    triggerResizeRef.current();
  }, [resizeVersion, layoutMode]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    mystery3dAudio.setMuted(next);
  };

  // ==================== SERVER MUTATION HELPERS ====================

  const sendAction = useCallback(
    async (
      action: string,
      payload: Record<string, unknown>,
      options?: { silentOkToast?: boolean }
    ) => {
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
        if (res.feedback && !(options?.silentOkToast && res.ok)) {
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

  const toggleFlashlightAction = useCallback(async () => {
    if (!stateRef.current.flashlightPowered || !stateRef.current.held.has('tool_flashlight_powered')) {
      showToast('info', 'Combine the Brass Flashlight + Power Cell in your Bag [I] first.');
      return;
    }
    mystery3dAudio.playSwitchClick();
    await sendAction('toggle_flashlight', {});
  }, [sendAction, showToast]);

  const handleProximityPickup = useCallback(
    async (itemId: string, options?: { openInspect?: boolean }) => {
      if (!sceneCfg || pickingUpIdsRef.current.has(itemId)) return false;
      const spec =
        sceneCfg.items.find((it) => it.id === itemId) ||
        (cfg.craftedItems || []).find((it) => it.id === itemId);
      if (!spec) return false;
      if (stateRef.current.held.has(itemId)) {
        showToast('info', `${spec.label} is already in your Bag.`);
        return false;
      }
      if (
        spec.parentContainerId &&
        !stateRef.current.openedContainers.has(spec.parentContainerId)
      ) {
        showToast('err', 'Open its container first.');
        return false;
      }

      pickingUpIdsRef.current.add(itemId);
      setPickupBusyIds((prev) => ({ ...prev, [itemId]: true }));
      startPickupAnimRef.current(itemId);
      mystery3dAudio.playPickupChime();

      const res = await sendAction('pickup_item', { itemId }, { silentOkToast: true });
      pickingUpIdsRef.current.delete(itemId);
      setPickupBusyIds((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });

      if (res?.ok) {
        stateRef.current.held.add(itemId);
        stateRef.current.collected.add(itemId);
        setNearbyLoot((prev) => prev.filter((entry) => entry.id !== itemId));
        setActiveItemMenuId((cur) => (cur === itemId ? null : cur));
        triggerPickupBanner(spec);
        const isKeyItem =
          spec.category === 'key' ||
          spec.itemType.includes('key') ||
          spec.itemType === 'keycard';
        setBagBounceKey((k) => k + 1);
        if (isKeyItem) setKeysBounceKey((k) => k + 1);
        syncSceneItemsRef.current();
        if (options?.openInspect) {
          inspectRotRef.current = { x: 0.25, y: 0 };
          setInspectingItem(spec);
        }
        return true;
      } else {
        restoreItemMeshRef.current(itemId);
        return false;
      }
    },
    [sceneCfg, cfg.craftedItems, sendAction, showToast, triggerPickupBanner]
  );

  const handleProximityReadDoc = useCallback(
    (docId: string) => {
      if (!sceneCfg) return;
      const doc = sceneCfg.documents.find((d) => d.id === docId);
      if (!doc) return;
      if (
        doc.parentContainerId &&
        !stateRef.current.openedContainers.has(doc.parentContainerId)
      ) {
        showToast('err', 'Open its container first.');
        return;
      }
      stateRef.current.inspectedDocs.add(docId);
      mystery3dAudio.playPaperInspect();
      mystery3dAudio.playClueDiscovered();
      vfxApiRef.current.clue(doc.x, doc.y + 0.12, doc.z);
      setActiveDoc(doc);
      setNearbyLoot((prev) => prev.filter((entry) => !(entry.kind === 'document' && entry.id === docId)));
      if (document.pointerLockElement) document.exitPointerLock?.();
      void sendAction('inspect_doc', { docId });
    },
    [sceneCfg, sendAction, showToast]
  );

  const handleProximityPickupRef = useRef(handleProximityPickup);
  const handleProximityReadDocRef = useRef(handleProximityReadDoc);
  useEffect(() => {
    handleProximityPickupRef.current = handleProximityPickup;
  }, [handleProximityPickup]);
  useEffect(() => {
    handleProximityReadDocRef.current = handleProximityReadDoc;
  }, [handleProximityReadDoc]);

  const handleDropItem = useCallback(
    async (itemId: string) => {
      const pt = calcDropPointRef.current();
      const res = await sendAction('drop_item', { itemId, x: pt.x, y: pt.y, z: pt.z });
      if (res?.ok) {
        mystery3dAudio.playDrawerSlide();
        stateRef.current.held.delete(itemId);
        // Immediately reflect dropped floor coordinates & cleared parentContainerId before React effect flushes
        const updatedSlot = res.session?.slots?.find((sl) => sl.slotIndex === slot.slotIndex);
        const updatedScene = updatedSlot?.publicConfig?.scene3d;
        if (updatedScene) {
          syncSceneItemsRef.current(updatedScene);
        } else if (sceneCfg) {
          syncSceneItemsRef.current({
            ...sceneCfg,
            items: sceneCfg.items.map((it) =>
              it.id === itemId
                ? { ...it, x: pt.x, y: pt.y, z: pt.z, parentContainerId: null, collected: false }
                : it
            ),
          });
        }
        restoreItemMeshRef.current(itemId);
        if (selectedKeyId === itemId) setSelectedKeyId(null);
        if (combineSourceId === itemId) setCombineSourceId(null);
      }
    },
    [sendAction, slot.slotIndex, sceneCfg, selectedKeyId, combineSourceId]
  );

  const handleCombineItems = useCallback(
    async (itemIdA: string, itemIdB: string) => {
      const res = await sendAction('combine_items', { itemIdA, itemIdB });
      setCombineSourceId(null);
      if (res?.ok) {
        mystery3dAudio.playVictoryChord();
      }
    },
    [sendAction]
  );

  const handleAddJournalNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteContentInput.trim()) return;
    setJournalBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; session: CustomerMysterySession }>(
        `${mysteryBase}/${slot.slotIndex}/journal`,
        {
          method: 'POST',
          token: customerToken || undefined,
          body: {
            sessionKey,
            title: noteTitleInput.trim(),
            content: noteContentInput.trim(),
          },
        }
      );
      if (res?.session) onSessionUpdate(res.session);
      setNoteTitleInput('');
      setNoteContentInput('');
      mystery3dAudio.playPaperInspect();
      showToast('ok', 'Observation saved to Investigation Journal.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to save note.');
    } finally {
      setJournalBusy(false);
    }
  };

  const handleDeleteJournalNote = async (noteId: number) => {
    setJournalBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; session: CustomerMysterySession }>(
        `${mysteryBase}/${slot.slotIndex}/journal/${noteId}?sessionKey=${encodeURIComponent(sessionKey)}`,
        {
          method: 'DELETE',
          token: customerToken || undefined,
          body: { sessionKey },
        }
      );
      if (res?.session) onSessionUpdate(res.session);
      showToast('info', 'Removed custom field note.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to delete note.');
    } finally {
      setJournalBusy(false);
    }
  };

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
        showToast('info', `Free Hint ${res.hintsUsed}/3 unlocked and saved in Bag -> Clues.`);
      }
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to reveal hint.');
    } finally {
      setHintBusy(false);
    }
  };

  const handleSubmitMechanism = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sceneCfg || busyAction || mechanismFeedback?.status === 'correct') return;
    const mode = sceneCfg.mechanism.inputMode;
    const isCodePuzzle = mode === 'code_digits' || mode === 'code_word';
    const answerValue =
      mode === 'suspect_verdict'
        ? selectedOptionId
        : mode === 'switch_pattern'
          ? (cfg.toggledSwitchIds || []).join(',')
          : mechanismInput.trim().toUpperCase();

    if (!answerValue && mode !== 'switch_pattern') {
      mystery3dAudio.playLockedBeep();
      const emptyMsg = isCodePuzzle
        ? 'WRONG CODE! TRY AGAIN.'
        : 'Select a suspect before submitting.';
      setMechanismFeedback({ status: 'wrong', message: emptyMsg, ts: Date.now() });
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
        mystery3dAudio.playPuzzleSolved();
        vfxApiRef.current.puzzleSolved(sceneCfg.mechanism.x, 1.1, sceneCfg.mechanism.z);
        stateRef.current.mechanismSolved = true;
        stateRef.current.exitUnlocked = true;
        const okMsg = 'CORRECT CODE! UNLOCKED.';
        setMechanismFeedback({ status: 'correct', message: okMsg, ts: Date.now() });
        showToast('ok', `${okMsg} Proceed through the glowing Exit Portal.`);
        if (mechanismCloseTimerRef.current !== null) {
          window.clearTimeout(mechanismCloseTimerRef.current);
        }
        mechanismCloseTimerRef.current = window.setTimeout(() => {
          mechanismCloseTimerRef.current = null;
          setShowMechanismModal(false);
          setMechanismFeedback(null);
        }, 1400);
      } else {
        mystery3dAudio.playLockedBeep();
        const errMsg = isCodePuzzle
          ? 'WRONG CODE! TRY AGAIN.'
          : res.feedback || 'WRONG CODE! TRY AGAIN.';
        setMechanismFeedback({ status: 'wrong', message: errMsg, ts: Date.now() });
      }
    } catch (err) {
      mystery3dAudio.playLockedBeep();
      const errMsg = isCodePuzzle
        ? 'WRONG CODE! TRY AGAIN.'
        : err instanceof Error
          ? err.message
          : 'Submission error.';
      setMechanismFeedback({ status: 'wrong', message: errMsg, ts: Date.now() });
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
      if (sceneCfg) {
        vfxApiRef.current.levelComplete(sceneCfg.exitPortal.x, sceneCfg.exitPortal.z);
      }
      stateRef.current.completed = true;
      setEndingBanner(sceneCfg?.endingSummary || res.feedback);
    }
  }, [mysteryBase, slot.slotIndex, customerToken, sessionKey, onSessionUpdate, sceneCfg, showToast]);

  const interactTriggerRef = useRef<() => void>(() => {});
  const requestPointerLockRef = useRef<() => void>(() => {});

  // Virtual joystick + smooth camera target refs
  const touchMoveRef = useRef({ x: 0, y: 0 });
  const joystickStartRef = useRef<{ id: number; cx: number; cy: number } | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const lookTouchRef = useRef<{ id: number; lastX: number; lastY: number } | null>(null);
  const targetYawRef = useRef(sceneCfg?.spawn.yaw ?? 0);
  const targetPitchRef = useRef(0);
  const inspectRotRef = useRef({ x: 0.25, y: 0 });

  // ==================== THREE.JS ENGINE MOUNT ====================

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !sceneCfg) return;

    let disposed = false;
    let disposeRuntime: (() => void) | null = null;
    const nextFrame = () =>
      new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => resolve());
      });

    const buildSceneAsync = async () => {
      setLoadProgress(8);
      setLoadStage('Initializing 3D renderer...');
      await nextFrame();
      if (disposed) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return false;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param) || '');
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /swiftshader|llvmpipe|mesa|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && quality !== 'low',
        powerPreference: 'high-performance',
      });
    } catch {
      const msg = 'WebGL is disabled or unavailable in this browser.';
      setWebglError(msg);
      setLoading3D(false);
      if (!launchErrorNotifiedRef.current) {
        launchErrorNotifiedRef.current = true;
        onLaunchErrorRef.current?.(msg);
      }
      return;
    }

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const dprCap = quality === 'high' ? 1.75 : quality === 'medium' ? 1.35 : 1;
    const pbrResolution: 512 | 1024 = quality === 'high' && !isSoftwareGl ? 1024 : 512;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 500);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Biome-tuned cinematic color grading exposure
    const isMoodyBiome =
      sceneCfg.biome === 'graveyard' ||
      sceneCfg.biome === 'catacomb' ||
      sceneCfg.biome === 'cave' ||
      sceneCfg.biome === 'mine' ||
      sceneCfg.biome === 'tunnel';
    const isBrightBiome =
      sceneCfg.biome === 'garage' ||
      sceneCfg.biome === 'hospital' ||
      sceneCfg.biome === 'lab' ||
      sceneCfg.biome === 'research_facility' ||
      sceneCfg.biome === 'museum' ||
      sceneCfg.biome === 'snow_mountain' ||
      sceneCfg.biome === 'desert_town';
    renderer.toneMappingExposure = isMoodyBiome ? 1.18 : isBrightBiome ? 1.32 : 1.26;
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
    const isOutdoor = Boolean(sceneCfg.isOutdoor);
    const baseBgColor = new THREE.Color(
      isOutdoor ? sceneCfg.skyHorizonHex || sceneCfg.theme.fogHex : sceneCfg.theme.fogHex
    );
    const stormBgColor = new THREE.Color('#7C96B8');
    scene.background = baseBgColor.clone();
    scene.fog = new THREE.Fog(
      isOutdoor ? sceneCfg.skyHorizonHex || sceneCfg.theme.fogHex : sceneCfg.theme.fogHex,
      isOutdoor ? 26 : 19,
      isOutdoor ? 82 : 56
    );

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    setLoadProgress(26);
    setLoadStage('Loading studio lighting & camera...');
    await nextFrame();
    if (disposed) {
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      return;
    }

    const camera = new THREE.PerspectiveCamera(
      68,
      (container.clientWidth || 800) / (container.clientHeight || 500),
      0.08,
      95
    );
    const savedForSlot =
      initialSavedStateRef.current &&
      (!initialSavedStateRef.current.currentSlotIndex ||
        initialSavedStateRef.current.currentSlotIndex === slot.slotIndex)
        ? initialSavedStateRef.current
        : null;
    const savedPos = savedForSlot?.playerPosition;
    const hasValidSavedPos =
      Boolean(
        savedPos &&
          Number.isFinite(savedPos.x) &&
          Number.isFinite(savedPos.z) &&
          Math.abs(savedPos.x) < 150 &&
          Math.abs(savedPos.z) < 150
      );
    const playerPos = hasValidSavedPos && savedPos
      ? new THREE.Vector3(savedPos.x, Number.isFinite(savedPos.y) && savedPos.y > 0.5 && savedPos.y < 6 ? savedPos.y : 1.65, savedPos.z)
      : new THREE.Vector3(sceneCfg.spawn.x, 1.65, sceneCfg.spawn.z);
    livePlayerPosRef.current = { x: playerPos.x, y: playerPos.y, z: playerPos.z };
    targetYawRef.current =
      typeof savedForSlot?.cameraYaw === 'number' && Number.isFinite(savedForSlot.cameraYaw)
        ? savedForSlot.cameraYaw
        : sceneCfg.spawn.yaw || 0;
    targetPitchRef.current =
      typeof savedForSlot?.cameraPitch === 'number' && Number.isFinite(savedForSlot.cameraPitch)
        ? THREE.MathUtils.clamp(savedForSlot.cameraPitch, -1.35, 1.35)
        : 0;
    let smoothYaw = targetYawRef.current;
    let smoothPitch = targetPitchRef.current;

    // Skip intro dolly glide when resuming from a saved position so player continues right where they left off
    let introTimer = hasValidSavedPos ? 0 : 1.65;
    const introCardTimeout = 0;

    // Three-point + architectural rim lighting rig for crisp depth & silhouette separation
    const hemiBaseIntensity = isMoodyBiome ? 0.96 : 1.12;
    const hemi = new THREE.HemisphereLight(sceneCfg.theme.keyLightHex, sceneCfg.theme.ambientHex, hemiBaseIntensity);
    scene.add(hemi);

    const keyBaseIntensity = isBrightBiome ? 1.65 : isMoodyBiome ? 1.38 : 1.52;
    const keyLight = new THREE.DirectionalLight(sceneCfg.theme.keyLightHex, keyBaseIntensity);
    keyLight.position.set(7, 13, 6);
    if (renderer.shadowMap.enabled) {
      keyLight.castShadow = true;
      const smSize = quality === 'high' ? 2048 : 1024;
      keyLight.shadow.mapSize.set(smSize, smSize);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 44;
      keyLight.shadow.camera.left = -18;
      keyLight.shadow.camera.right = 18;
      keyLight.shadow.camera.top = 18;
      keyLight.shadow.camera.bottom = -18;
      keyLight.shadow.bias = -0.00035;
      keyLight.shadow.normalBias = 0.025;
      if (quality === 'high') {
        keyLight.shadow.radius = 2.5;
      }
    }
    scene.add(keyLight);

    // Non-shadow-casting cool/complementary Rim Light to cleanly separate silhouettes, vehicles, brass & keys
    const rimLight = new THREE.DirectionalLight(
      isOutdoor ? '#B8D4FF' : '#D8E6FF',
      isMoodyBiome ? 0.42 : 0.55
    );
    rimLight.position.set(-8, 7, -9);
    scene.add(rimLight);

    // Camera-mounted Tactical Flashlight SpotLight (active when assembled & toggled ON)
    const flashlightSpot = new THREE.SpotLight('#FFF8DC', 0, 18, Math.PI * 0.22, 0.45, 1.2);
    flashlightSpot.position.set(0.14, -0.1, -0.12);
    const flashlightTarget = new THREE.Object3D();
    flashlightTarget.position.set(0, -0.04, -5);
    camera.add(flashlightSpot);
    camera.add(flashlightTarget);
    flashlightSpot.target = flashlightTarget;

    const disposables: Array<{ dispose: () => void }> = [];

    setLoadProgress(42);
    setLoadStage('Loading room textures & surface finishes...');
    await nextFrame();
    if (disposed) {
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      return;
    }

    // Ceiling material
    const ceilingMat = new THREE.MeshStandardMaterial({
      color: sceneCfg.theme.ceilingHex,
      roughness: 0.85,
      metalness: 0.08,
    });

    // Rooms with per-room world-scaled 1024px PBR floor textures
    for (let ri = 0; ri < sceneCfg.rooms.length; ri++) {
      const r = sceneCfg.rooms[ri];
      const floorPbr = createProceduralFloorPbr(
        sceneCfg.theme.floorPattern,
        sceneCfg.theme.floorHex,
        sceneCfg.theme.accentHex,
        maxAnisotropy,
        r.w,
        r.d,
        pbrResolution
      );
      disposables.push(floorPbr.map, floorPbr.bumpMap, floorPbr.roughnessMap);

      const fMat = new THREE.MeshStandardMaterial({
        map: floorPbr.map,
        bumpMap: floorPbr.bumpMap,
        bumpScale: 0.02,
        roughnessMap: floorPbr.roughnessMap,
        color: r.floorHex || '#FFFFFF',
        roughness: 0.72,
        metalness: sceneCfg.biome === 'submarine' || sceneCfg.biome === 'station' ? 0.36 : 0.08,
      });
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), fMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(r.x, 0, r.z);
      floor.receiveShadow = true;
      scene.add(floor);

      if (!isOutdoor) {
        const ceil = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), ceilingMat);
        ceil.rotation.x = Math.PI / 2;
        ceil.position.set(r.x, r.h, r.z);
        scene.add(ceil);
      }

      // Keep total dynamic PointLights compact (main + vault centers) for silky 60fps everywhere
      if (ri < 2) {
        const roomLight = new THREE.PointLight(
          sceneCfg.theme.keyLightHex,
          sceneCfg.biome === 'garage' ? 3.2 : isOutdoor ? 2.4 : 2.8,
          isOutdoor ? 24 : 22,
          1.25
        );
        roomLight.position.set(r.x, isOutdoor ? 4.4 : r.h - 0.55, r.z);
        scene.add(roomLight);
      }
    }

    const colliders: ColliderBox[] = [];
    const interactables: THREE.Object3D[] = [];

    // Walls with cached width-proportional 512px PBR wall materials (no stretching or duplicate allocs!)
    const wallPbrBySpan = new Map<number, ReturnType<typeof createProceduralWallPbr>>();
    const wallMatBySpan = new Map<number, THREE.MeshStandardMaterial>();
    for (const w of sceneCfg.walls) {
      const span = Math.max(w.w, w.d);
      const repX = Math.max(1, Math.round(span / 3.2));
      let wallMat = wallMatBySpan.get(repX);
      if (!wallMat) {
        let pbr = wallPbrBySpan.get(repX);
        if (!pbr) {
          pbr = createProceduralWallPbr(
            sceneCfg.theme.wallHex,
            sceneCfg.theme.accentHex,
            sceneCfg.biome,
            maxAnisotropy,
            repX,
            pbrResolution
          );
          wallPbrBySpan.set(repX, pbr);
          disposables.push(pbr.map, pbr.bumpMap, pbr.roughnessMap);
        }
        wallMat = new THREE.MeshStandardMaterial({
          map: pbr.map,
          bumpMap: pbr.bumpMap,
          bumpScale: 0.024,
          roughnessMap: pbr.roughnessMap,
          roughness: 0.78,
          metalness: sceneCfg.biome === 'submarine' || sceneCfg.biome === 'station' ? 0.35 : 0.08,
        });
        wallMatBySpan.set(repX, wallMat);
      }

      // Outdoor worlds use natural trees/cliffs/fences/ruins instead of enclosed indoor walls
      if (!isOutdoor) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w.w, w.h, w.d), wallMat);
        mesh.position.set(w.x, (w.y || 0) + w.h / 2, w.z);
        mesh.castShadow = renderer.shadowMap.enabled;
        mesh.receiveShadow = renderer.shadowMap.enabled;
        scene.add(mesh);
      }

      if ((w.y || 0) < 2.2) {
        colliders.push({
          id: w.id,
          minX: w.x - w.w / 2,
          maxX: w.x + w.w / 2,
          minZ: w.z - w.d / 2,
          maxZ: w.z + w.d / 2,
          active: true,
          isWall: true,
        });
      }
    }

    setLoadProgress(64);
    setLoadStage('Building location architecture & props...');
    await nextFrame();
    if (disposed) {
      disposables.forEach((d) => d.dispose());
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      return;
    }

    // Pooled event-driven 3D VFX Engine (zero GC allocations per frame)
    const vfx = new Mystery3DVfxEngine(quality);
    scene.add(vfx.group);
    vfxApiRef.current = {
      pickup: (x, y, z, isKey, colorHex) => vfx.spawnPickupBurst(x, y, z, isKey, colorHex),
      doorUnlock: (x, y, z, rotY) => vfx.spawnDoorUnlockBurst(x, y, z, rotY),
      doorSwing: (x, z) => vfx.spawnDoorSwingFlash(x, z),
      clue: (x, y, z) => vfx.spawnClueBurst(x, y, z),
      secretReveal: (x, z) => vfx.spawnSecretRevealBurst(x, z),
      puzzleSolved: (x, y, z) => vfx.spawnPuzzleSolvedBurst(x, y, z),
      levelComplete: (x, z) => vfx.spawnLevelCompleteBurst(x, z),
    };

    // Location-specific 3D world architecture (Flagships: Mansion, Forest, Garage + 47 unique locations)
    const locationWorld = buildLocationWorld(sceneCfg, maxAnisotropy, {
      quality,
      onLightning: () => {
        window.setTimeout(() => {
          if (!disposed) mystery3dAudio.playDistantThunder();
        }, 480);
      },
      onSpark: (pos) => {
        vfx.spawnDirectionalSparks(pos.x, pos.y, pos.z);
      },
    });
    scene.add(locationWorld.group);
    disposables.push(...locationWorld.disposables);

    // Subtle crisp golden wireframe outline shown ONLY on the directly aimed interactable within reach
    const hoverBoxHelper = new THREE.BoxHelper(new THREE.Object3D(), '#F2D27C');
    hoverBoxHelper.visible = false;
    (hoverBoxHelper.material as THREE.LineBasicMaterial).transparent = true;
    (hoverBoxHelper.material as THREE.LineBasicMaterial).opacity = 0.85;
    scene.add(hoverBoxHelper);

    // Only keep generic biome extras for legacy rooms (avoid cluttering bespoke flagship scenes)
    const hasBespokeWorld =
      isOutdoor ||
      sceneCfg.biome === 'mansion' ||
      sceneCfg.biome === 'garage' ||
      sceneCfg.biome === 'hospital' ||
      sceneCfg.biome === 'prison' ||
      sceneCfg.biome === 'school' ||
      sceneCfg.biome === 'library' ||
      sceneCfg.biome === 'church' ||
      sceneCfg.biome === 'chapel' ||
      sceneCfg.biome === 'theatre' ||
      sceneCfg.biome === 'museum' ||
      sceneCfg.biome === 'factory' ||
      sceneCfg.biome === 'power_plant' ||
      sceneCfg.biome === 'warehouse' ||
      sceneCfg.biome === 'parking' ||
      sceneCfg.biome === 'lab' ||
      sceneCfg.biome === 'research_facility' ||
      sceneCfg.biome === 'deep_sea';
    let envExtras: ReturnType<typeof buildBiomeEnvironmentExtras> | null = null;
    if (!hasBespokeWorld) {
      envExtras = buildBiomeEnvironmentExtras(sceneCfg, maxAnisotropy);
      scene.add(envExtras.group);
      disposables.push(...envExtras.disposables);
    }

    // Landmarks (skip generic hanging chandelier on outdoor or garage bays)
    for (const lm of sceneCfg.landmarks) {
      if (isOutdoor && lm.landmarkType === 'chandelier') continue;
      if (sceneCfg.biome === 'garage' && lm.landmarkType === 'vault_wheel') continue;
      const lmGroup = buildLandmarkModel(lm, sceneCfg.theme.accentHex);
      scene.add(lmGroup);
    }

    // Doors
    const doorRefs = new Map<
      string,
      { hinge: THREE.Group; lockMesh: THREE.Mesh; colliderIdx: number }
    >();
    const steelDoorBiomes = new Set([
      'garage', 'factory', 'power_plant', 'lab', 'research_facility', 'deep_sea',
      'bunker', 'prison', 'warehouse', 'parking', 'airport', 'metro', 'military_base',
      'hospital', 'water_facility', 'dam', 'submarine', 'station',
    ]);
    const ironDoorBiomes = new Set([
      'forest', 'graveyard', 'waterfall', 'cave', 'mine', 'tunnel', 'catacomb',
      'swamp', 'jungle', 'mountain_village', 'snow_mountain', 'desert_town',
    ]);
    const doorStyle: 'wood' | 'steel' | 'iron' = steelDoorBiomes.has(sceneCfg.biome)
      ? 'steel'
      : ironDoorBiomes.has(sceneCfg.biome)
        ? 'iron'
        : 'wood';
    for (const d of sceneCfg.doors) {
      const isOpen = stateRef.current.openedDoors.has(d.id) || d.isOpen;
      const built = buildDoorModel({ ...d, isOpen }, sceneCfg.theme.accentHex, doorStyle);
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

    // Containers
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
        minX: c.x - 0.72,
        maxX: c.x + 0.72,
        minZ: c.z - 0.5,
        maxZ: c.z + 0.5,
        active: true,
      });
      containerRefs.set(c.id, { movingPart: built.movingPart, containerType: c.containerType });
    }

    // Pick-up Items
    const itemRefs = new Map<string, { group: THREE.Group; baseY: number; parentContainerId?: string | null }>();
    for (const it of sceneCfg.items) {
      const collected = stateRef.current.collected.has(it.id) || it.collected;
      const disp = normalizeDisplayItemPos(it);
      const built = buildItemModel({ ...it, ...disp, collected });
      const parentOpened = !it.parentContainerId || stateRef.current.openedContainers.has(it.parentContainerId);
      built.visible = !collected && parentOpened;
      scene.add(built);
      interactables.push(built);
      itemRefs.set(it.id, { group: built, baseY: disp.y, parentContainerId: it.parentContainerId });
    }

    // Documents & Photos
    const docRefs = new Map<string, { group: THREE.Group; parentContainerId?: string | null }>();
    for (const doc of sceneCfg.documents) {
      const built = buildDocumentModel(doc, sceneCfg.theme.accentHex);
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
        minX: npc.x - 0.38,
        maxX: npc.x + 0.38,
        minZ: npc.z - 0.38,
        maxZ: npc.z + 0.38,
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
      minX: sceneCfg.mechanism.x - 0.54,
      maxX: sceneCfg.mechanism.x + 0.54,
      minZ: sceneCfg.mechanism.z - 0.54,
      maxZ: sceneCfg.mechanism.z + 0.54,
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

    // Helper for synchronizing dropped/crafted/respawned items and door locks with latest React config
    const cfgSceneRef = { current: sceneCfg };

    // Active 3D pickup glide animations (lifts & scales smoothly toward player before hiding)
    const pickupAnims = new Map<
      string,
      { group: THREE.Group; sx: number; sy: number; sz: number; elapsed: number; dur: number }
    >();

    startPickupAnimRef.current = (itemId: string) => {
      const ir = itemRefs.get(itemId);
      if (!ir || !ir.group.visible) return;
      const spec = cfgSceneRef.current.items.find((it) => it.id === itemId);
      const isKey = Boolean(
        spec && (spec.category === 'key' || spec.itemType.includes('key') || spec.itemType === 'keycard')
      );
      vfx.spawnPickupBurst(ir.group.position.x, ir.group.position.y, ir.group.position.z, isKey, spec?.colorHex);
      pickupAnims.set(itemId, {
        group: ir.group,
        sx: ir.group.position.x,
        sy: ir.group.position.y,
        sz: ir.group.position.z,
        elapsed: 0,
        dur: 0.28,
      });
    };

    restoreItemMeshRef.current = (itemId: string) => {
      pickupAnims.delete(itemId);
      const ir = itemRefs.get(itemId);
      if (ir) {
        ir.group.scale.setScalar(1);
        const spec = cfgSceneRef.current.items.find((it) => it.id === itemId);
        if (spec) {
          const disp = normalizeDisplayItemPos(spec);
          ir.group.position.set(disp.x, disp.y, disp.z);
          const parentOpened =
            !spec.parentContainerId || stateRef.current.openedContainers.has(spec.parentContainerId);
          ir.group.visible = !stateRef.current.held.has(itemId) && parentOpened;
        }
      }
    };

    const syncDynamicWorld = (latestSceneCfg?: Mystery3DSceneConfig) => {
      const targetCfg = latestSceneCfg || cfgSceneRef.current;
      cfgSceneRef.current = targetCfg;
      const s = stateRef.current;

      // Sync Doors (colliders + realistic latch colors)
      targetCfg.doors.forEach((d) => {
        const dr = doorRefs.get(d.id);
        if (!dr) return;
        const isOpen = s.openedDoors.has(d.id);
        const isLocked = d.lockedByMechanism
          ? !s.mechanismSolved
          : d.lockedBySwitchId
            ? !s.toggledSwitches.has(d.lockedBySwitchId)
            : d.lockedByItemId
              ? s.lockedDoors.has(d.id) || !s.unlockedDoors.has(d.id)
              : false;
        colliders[dr.colliderIdx].active = !isOpen;
        const latchColor = isOpen || !isLocked ? '#16A34A' : '#B91C1C';
        (dr.lockMesh.material as THREE.MeshStandardMaterial).color.set(latchColor);
        (dr.lockMesh.material as THREE.MeshStandardMaterial).emissive.set(latchColor);
      });

      // Sync Pick-up & Dropped Objects (zero float, solidly grounded, clear of cabinet walls)
      targetCfg.items.forEach((it) => {
        const disp = normalizeDisplayItemPos(it);
        let ir = itemRefs.get(it.id);
        if (!ir) {
          const built = buildItemModel({ ...it, ...disp });
          scene.add(built);
          interactables.push(built);
          ir = { group: built, baseY: disp.y, parentContainerId: it.parentContainerId };
          itemRefs.set(it.id, ir);
        }
        ir.baseY = disp.y;
        ir.parentContainerId = it.parentContainerId;
        if (!pickupAnims.has(it.id)) {
          ir.group.scale.setScalar(1);
          ir.group.position.set(disp.x, disp.y, disp.z);
          const parentOpened = !it.parentContainerId || s.openedContainers.has(it.parentContainerId);
          ir.group.visible = !it.collected && !s.held.has(it.id) && parentOpened;
        }
      });

      // Sync Documents inside containers so opening a desk/cupboard immediately reveals them
      docRefs.forEach((dr) => {
        const parentOpened = !dr.parentContainerId || s.openedContainers.has(dr.parentContainerId);
        dr.group.visible = parentOpened;
      });
    };

    syncSceneItemsRef.current = (latestSceneCfg?: Mystery3DSceneConfig) => {
      syncDynamicWorld(latestSceneCfg);
    };

    // Live In-Camera 3D Inspection Anchor
    const inspectAnchor = new THREE.Group();
    camera.add(inspectAnchor);
    scene.add(camera);
    inspectAnchor.visible = false;
    let builtInspectKey = '';
    let currentInspectMesh: THREE.Group | null = null;

    setLoadProgress(88);
    setLoadStage('Compiling shaders & preparing first frame...');
    await nextFrame();
    if (disposed) {
      disposables.forEach((d) => d.dispose());
      vfx.dispose();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      return;
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Input Tracking
    const pressedKeys = new Set<string>();
    let dragLooking = false;
    let lastMouseX = 0;
    let lastMouseY = 0;
    let draggedDistance = 0;

    requestPointerLockRef.current = () => {
      if (!stateRef.current.modalOpen && renderer.domElement.requestPointerLock) {
        try {
          renderer.domElement.requestPointerLock();
        } catch {
          // ignore browser rejection
        }
      }
    };

    const onPointerLockChange = () => {
      setPointerLocked(document.pointerLockElement === renderer.domElement);
    };
    document.addEventListener('pointerlockchange', onPointerLockChange);

    const onKeyDown = (e: KeyboardEvent) => {
      // Allow typing normally inside input/textarea (e.g. search or custom journal note)
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') {
          setShowInventoryBag(false);
          setActiveDoorMenuId(null);
          setActiveItemMenuId(null);
          setActiveContainerMenuId(null);
        }
        return;
      }

      introTimer = 0;
      if (stateRef.current.modalOpen) {
        if (e.key === 'Escape') {
          setActiveDoc(null);
          setActiveNpc(null);
          setInspectingItem(null);
          setActiveDoorMenuId(null);
          setActiveItemMenuId(null);
          setActiveContainerMenuId(null);
          setShowInventoryBag(false);
          setShowMechanismModal(false);
          setShowHints(false);
          setPaused(false);
        } else if (e.code === 'KeyI' && !activeDoc && !activeNpc && !inspectingItem && !showMechanismModal) {
          setShowInventoryBag((prev) => !prev);
        }
        return;
      }
      pressedKeys.add(e.code);
      if (e.code === 'KeyE' || e.code === 'Space') {
        e.preventDefault();
        interactTriggerRef.current();
      } else if (e.code === 'KeyF') {
        e.preventDefault();
        void toggleFlashlightAction();
      } else if (e.code === 'KeyH') {
        setShowHints((prev) => !prev);
      } else if (e.code === 'KeyI') {
        setShowInventoryBag((prev) => !prev);
      } else if (e.code === 'KeyJ') {
        setMissionGuideOpen((prev) => !prev);
      } else if (e.code === 'KeyM') {
        requestPointerLockRef.current();
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        if (e.code === 'Escape' && missionGuideOpenRef.current) {
          setMissionGuideOpen(false);
          return;
        }
        setPaused(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeys.delete(e.code);
    };

    const onMouseDown = (e: MouseEvent) => {
      introTimer = 0;
      if (stateRef.current.modalOpen) return;
      dragLooking = true;
      draggedDistance = 0;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (stateRef.current.inspectItemSpec && e.buttons === 1) {
        inspectRotRef.current.y += e.movementX * 0.012;
        inspectRotRef.current.x = THREE.MathUtils.clamp(
          inspectRotRef.current.x + e.movementY * 0.012,
          -1.2,
          1.2
        );
        return;
      }
      if (stateRef.current.modalOpen) return;
      if (document.pointerLockElement === renderer.domElement) {
        if (Math.abs(e.movementX) > 120 || Math.abs(e.movementY) > 120) return;
        targetYawRef.current -= e.movementX * 0.0024;
        targetPitchRef.current = THREE.MathUtils.clamp(
          targetPitchRef.current - e.movementY * 0.0022,
          -Math.PI * 0.42,
          Math.PI * 0.42
        );
      } else if (dragLooking) {
        const sdx = e.clientX - lastMouseX;
        const sdy = e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        const isCssRotated = layoutModeRef.current === 'css-landscape';
        const dx = isCssRotated ? sdy : sdx;
        const dy = isCssRotated ? -sdx : sdy;
        if (Math.abs(dx) > 120 || Math.abs(dy) > 120) return;
        draggedDistance += Math.abs(dx) + Math.abs(dy);
        targetYawRef.current -= dx * 0.0038;
        targetPitchRef.current = THREE.MathUtils.clamp(
          targetPitchRef.current - dy * 0.0032,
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

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth || window.innerWidth || 800);
      const h = Math.max(1, container.clientHeight || window.innerHeight || 500);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
    };
    triggerResizeRef.current = handleResize;
    handleResize();
    const handleOrientationResize = () => {
      handleResize();
      window.setTimeout(handleResize, 120);
      window.setTimeout(handleResize, 320);
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleOrientationResize);
    window.visualViewport?.addEventListener('resize', handleResize);

    const raycaster = new THREE.Raycaster();
    raycaster.far = 3.8; // Realistic physical interaction reach
    const screenCenter = new THREE.Vector2(0, 0);
    const forwardVec = new THREE.Vector3();
    const rightVec = new THREE.Vector3();
    const moveVec = new THREE.Vector3();
    const upVec = new THREE.Vector3(0, 1, 0);
    const camEuler = new THREE.Euler(0, 0, 0, 'YXZ');

    let currentHovered: { kind: string; id: string; label: string } | null = null;
    let lastOutlineKey = '';
    let lastRaycastAt = 0;
    let lastProximityAt = 0;
    let lastProximityKey = '';
    let currentNearestLoot: NearbyLootEntry | null = null;
    let velX = 0;
    let velZ = 0;
    let footstepAccum = 0;
    let bobPhase = 0;
    let bobOffset = 0;
    let trapCooldown = 0;
    let exitCheckCooldown = 0;

    // 2D segment-vs-AABB check against solid walls so players can never grab items or open doors through walls
    const segmentHitsAABB = (
      x0: number,
      z0: number,
      x1: number,
      z1: number,
      c: ColliderBox
    ): boolean => {
      let tmin = 0;
      let tmax = 1;
      const dx = x1 - x0;
      const dz = z1 - z0;
      if (Math.abs(dx) < 1e-6) {
        if (x0 < c.minX || x0 > c.maxX) return false;
      } else {
        let tx1 = (c.minX - x0) / dx;
        let tx2 = (c.maxX - x0) / dx;
        if (tx1 > tx2) {
          const tmp = tx1;
          tx1 = tx2;
          tx2 = tmp;
        }
        tmin = Math.max(tmin, tx1);
        tmax = Math.min(tmax, tx2);
        if (tmin > tmax) return false;
      }
      if (Math.abs(dz) < 1e-6) {
        if (z0 < c.minZ || z0 > c.maxZ) return false;
      } else {
        let tz1 = (c.minZ - z0) / dz;
        let tz2 = (c.maxZ - z0) / dz;
        if (tz1 > tz2) {
          const tmp = tz1;
          tz1 = tz2;
          tz2 = tmp;
        }
        tmin = Math.max(tmin, tz1);
        tmax = Math.min(tmax, tz2);
        if (tmin > tmax) return false;
      }
      return tmin < 0.96 && tmax > 0.04;
    };

    const hasLineOfSight = (px: number, pz: number, tx: number, tz: number): boolean => {
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (!c.active || !c.isWall) continue;
        if (segmentHitsAABB(px, pz, tx, tz, c)) return false;
      }
      return true;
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

    calcDropPointRef.current = () => {
      const fwdX = -Math.sin(smoothYaw);
      const fwdZ = -Math.cos(smoothYaw);
      for (const dist of [0.85, 0.55, 0.32]) {
        const candX = playerPos.x + fwdX * dist;
        const candZ = playerPos.z + fwdZ * dist;
        if (canStandAt(candX, candZ)) {
          return { x: Number(candX.toFixed(2)), y: 0.04, z: Number(candZ.toFixed(2)) };
        }
      }
      return { x: Number(playerPos.x.toFixed(2)), y: 0.04, z: Number(playerPos.z.toFixed(2)) };
    };

    proximityTriggerRef.current = () => {
      if (!currentNearestLoot || stateRef.current.modalOpen) return false;
      if (currentNearestLoot.kind === 'item') {
        void handleProximityPickupRef.current(currentNearestLoot.id);
        return true;
      }
      if (currentNearestLoot.kind === 'document') {
        handleProximityReadDocRef.current(currentNearestLoot.id);
        return true;
      }
      return false;
    };

    interactTriggerRef.current = () => {
      if (stateRef.current.modalOpen) return;
      if (!currentHovered) {
        // Free Fire-style quick interact: pressing E picks up/reads the nearest unobstructed proximity loot card
        if (currentNearestLoot) {
          proximityTriggerRef.current();
        }
        return;
      }
      const { kind, id } = currentHovered;
      const s = stateRef.current;

      if (kind === 'item') {
        const spec = cfgSceneRef.current.items.find((x) => x.id === id);
        if (!spec || s.held.has(id)) return;
        void handleProximityPickupRef.current(id);
      } else if (kind === 'container') {
        const spec = cfgSceneRef.current.containers.find((x) => x.id === id);
        if (!spec) return;
        if (s.openedContainers.has(id)) {
          showToast('info', `${spec.label} is already open. Inspect or pick up objects inside.`);
          return;
        }
        if (spec.lockedByItemId && !s.held.has(spec.lockedByItemId)) {
          mystery3dAudio.playLockedBeep();
          setActiveContainerMenuId(id);
          if (document.pointerLockElement) document.exitPointerLock?.();
          return;
        }
        s.openedContainers.add(id);
        mystery3dAudio.playDrawerSlide();
        syncDynamicWorld(cfgSceneRef.current);
        void sendAction('open_container', { containerId: id });
      } else if (kind === 'door') {
        const spec = cfgSceneRef.current.doors.find((x) => x.id === id);
        if (!spec) return;
        mystery3dAudio.playHoverTick();
        setDoorInspectNote(null);
        setActiveDoorMenuId(id);
        if (document.pointerLockElement) document.exitPointerLock?.();
      } else if (kind === 'secret') {
        const spec = cfgSceneRef.current.secretPassages.find((x) => x.id === id);
        if (!spec) return;
        if (s.revealedSecrets.has(id)) return;
        if (spec.triggerSwitchId && !s.toggledSwitches.has(spec.triggerSwitchId)) {
          mystery3dAudio.playLockedBeep();
          showToast('info', spec.clueText || 'A concealed mechanism holds this passage shut.');
          return;
        }
        s.revealedSecrets.add(id);
        const sr = secretRefs.get(id);
        if (sr) colliders[sr.colliderIdx].active = false;
        mystery3dAudio.playSecretRumble();
        vfx.spawnSecretRevealBurst(spec.x, spec.z);
        void sendAction('reveal_secret', { secretId: id });
      } else if (kind === 'document') {
        const doc = cfgSceneRef.current.documents.find((x) => x.id === id);
        if (!doc) return;
        s.inspectedDocs.add(id);
        mystery3dAudio.playPaperInspect();
        mystery3dAudio.playClueDiscovered();
        vfx.spawnClueBurst(doc.x, doc.y + 0.12, doc.z);
        setActiveDoc(doc);
        if (document.pointerLockElement) document.exitPointerLock?.();
        void sendAction('inspect_doc', { docId: id });
      } else if (kind === 'npc') {
        const npc = cfgSceneRef.current.npcs.find((x) => x.id === id);
        if (!npc) return;
        s.talkedNpcs.add(id);
        mystery3dAudio.playHoverTick();
        setActiveNpc(npc);
        if (document.pointerLockElement) document.exitPointerLock?.();
        void sendAction('talk_npc', { npcId: id });
      } else if (kind === 'switch') {
        const sw = cfgSceneRef.current.switches.find((x) => x.id === id);
        if (!sw) return;
        const canToggleOff = !sw.disarmsTrapId && !sw.revealsSecretId;
        const nextOn = canToggleOff ? !s.toggledSwitches.has(id) : true;
        if (!canToggleOff && s.toggledSwitches.has(id)) {
          showToast('info', `${sw.label} is already active.`);
          return;
        }
        if (nextOn) s.toggledSwitches.add(id);
        else s.toggledSwitches.delete(id);

        mystery3dAudio.playSwitchClick();
        const sr = switchRefs.get(id);
        if (sr) {
          const indHex = nextOn ? '#22C55E' : sw.colorHex || '#EF4444';
          (sr.indicator.material as THREE.MeshStandardMaterial).color.set(indHex);
          (sr.indicator.material as THREE.MeshStandardMaterial).emissive.set(indHex);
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
          const secSpec = cfgSceneRef.current.secretPassages.find((x) => x.id === sw.revealsSecretId);
          if (secSpec) vfx.spawnSecretRevealBurst(secSpec.x, secSpec.z);
          mystery3dAudio.playSecretRumble();
        }
        void sendAction('toggle_switch', { switchId: id });
      } else if (kind === 'mechanism') {
        if (s.mechanismSolved) {
          showToast('ok', 'Mechanism unlocked! Step into the green Exit Portal.');
          return;
        }
        mystery3dAudio.playSwitchClick();
        setMechanismFeedback(null);
        setShowMechanismModal(true);
        if (document.pointerLockElement) document.exitPointerLock?.();
      } else if (kind === 'exit') {
        void handleEnterExitPortal();
      }
    };

    let hasFirstRender = false;
    const clock = new THREE.Clock();
    let timerId: number | null = null;
    let rafId: number | null = null;

    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      const gl2 = renderer.getContext() as WebGL2RenderingContext;
      if (!gl2 || typeof gl2.fenceSync !== 'function') {
        timerId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl2.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl2.deleteSync(sync);
          return;
        }
        const status = sync ? gl2.getSyncParameter(sync, gl2.SYNC_STATUS) : gl2.SIGNALED;
        if (status === gl2.UNSIGNALED) {
          timerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl2.deleteSync(sync);
          timerId = window.setTimeout(cb, 80);
        }
      };
      timerId = window.setTimeout(poll, 5);
    };

    const scheduleNext = () => {
      if (disposed) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.05, clock.getDelta() || 0.016);
      const elapsed = clock.getElapsedTime();
      const s = stateRef.current;

      // Sync 3D Close-Up Item Inspector Mesh
      if (s.inspectItemSpec) {
        const key = s.inspectItemSpec.id;
        if (builtInspectKey !== key) {
          builtInspectKey = key;
          if (currentInspectMesh) {
            inspectAnchor.remove(currentInspectMesh);
          }
          const copy = buildItemModel({ ...s.inspectItemSpec, x: 0, y: 0, z: 0, collected: false });
          copy.scale.setScalar(1.45);
          inspectAnchor.add(copy);
          currentInspectMesh = copy;
        }
        inspectAnchor.visible = true;
        inspectAnchor.position.set(0, -0.02, -0.68);
        if (currentInspectMesh) {
          inspectRotRef.current.y += dt * 0.45;
          currentInspectMesh.rotation.set(inspectRotRef.current.x, inspectRotRef.current.y, 0);
        }
      } else {
        inspectAnchor.visible = false;
      }

      // Exponential look damping for crisp, jitter-free camera motion
      const lookAlpha = 1 - Math.exp(-18 * dt);
      smoothYaw += (targetYawRef.current - smoothYaw) * lookAlpha;
      smoothPitch += (targetPitchRef.current - smoothPitch) * lookAlpha;
      camEuler.set(smoothPitch, smoothYaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(camEuler);

      let moving = false;
      let targetVX = 0;
      let targetVZ = 0;
      let isSprinting = false;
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
          isSprinting = pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight');
          const walkSpeed = isSprinting ? 5.8 : 4.4;
          forwardVec.set(-Math.sin(smoothYaw), 0, -Math.cos(smoothYaw));
          rightVec.crossVectors(forwardVec, upVec).normalize();
          moveVec
            .set(0, 0, 0)
            .addScaledVector(forwardVec, moveZ)
            .addScaledVector(rightVec, moveX)
            .multiplyScalar(walkSpeed);
          targetVX = moveVec.x;
          targetVZ = moveVec.z;
        }
      }
      // Smooth acceleration & deceleration for buttery non-jerky movement
      const accelAlpha = 1 - Math.exp(-14 * dt);
      velX += (targetVX - velX) * accelAlpha;
      velZ += (targetVZ - velZ) * accelAlpha;
      const speedNow = Math.hypot(velX, velZ);
      if (speedNow > 0.06) {
        moving = true;
        const nextX = playerPos.x + velX * dt;
        if (canStandAt(nextX, playerPos.z)) playerPos.x = nextX;
        const nextZ = playerPos.z + velZ * dt;
        if (canStandAt(playerPos.x, nextZ)) playerPos.z = nextZ;

        bobPhase += dt * (isSprinting ? 11.5 : 8.8);
        bobOffset = Math.sin(bobPhase) * 0.028;

        footstepAccum += dt * speedNow;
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
      if (!moving) {
        bobOffset += (0 - bobOffset) * Math.min(1, dt * 10);
      }

      livePlayerPosRef.current = { x: playerPos.x, y: playerPos.y, z: playerPos.z };
      if (introTimer > 0) {
        if (moving) {
          introTimer = 0;
        } else {
          introTimer = Math.max(0, introTimer - dt);
          const raw = introTimer / 1.65;
          const eased = raw * raw * (3 - 2 * raw);
          camera.position.set(playerPos.x, playerPos.y + eased * 0.72, playerPos.z + eased * 1.15);
        }
      } else {
        camera.position.set(playerPos.x, playerPos.y + bobOffset, playerPos.z);
      }
      flashlightSpot.intensity =
        s.flashlightPowered && s.held.has('tool_flashlight_powered') && s.flashlightOn ? 5.5 : 0;

      // Door, Secret, Container, NPC, Switch, Mechanism Animations (objects stay grounded — zero floating spin)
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
          const targetZ = open ? 0.5 : 0;
          cr.movingPart.position.z += (targetZ - cr.movingPart.position.z) * Math.min(1, dt * 8);
        } else if (cr.containerType === 'cupboard') {
          const targetY = open ? -Math.PI * 0.52 : 0;
          cr.movingPart.rotation.y += (targetY - cr.movingPart.rotation.y) * Math.min(1, dt * 8);
        } else {
          const targetX = open ? -Math.PI * 0.44 : 0;
          cr.movingPart.rotation.x += (targetX - cr.movingPart.rotation.x) * Math.min(1, dt * 8);
        }
      });

      npcRefs.forEach((ng, idx) => {
        const head = ng.userData.headGroup as THREE.Group | undefined;
        if (head) {
          const distSq = (ng.position.x - playerPos.x) ** 2 + (ng.position.z - playerPos.z) ** 2;
          if (distSq < 25) {
            const dx = playerPos.x - ng.position.x;
            const dz = playerPos.z - ng.position.z;
            const worldYaw = Math.atan2(dx, dz) - ng.rotation.y;
            const clampedRel = THREE.MathUtils.clamp(((worldYaw + Math.PI) % (Math.PI * 2)) - Math.PI, -0.75, 0.75);
            head.rotation.y += (clampedRel - head.rotation.y) * Math.min(1, dt * 5);
          } else {
            head.rotation.y = Math.sin(elapsed * 1.0 + idx * 1.7) * 0.25;
          }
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

      envExtras?.animatedProps.spinMeshes.forEach((sm, idx) => {
        sm.rotation.z += dt * (idx % 2 === 0 ? 0.35 : -0.35);
      });

      // Traps movement & check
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
            showToast('err', `Hit ${tr.spec.label}! Returned to checkpoint — watch timing or pull the Disarm Switch.`);
            void sendAction('trap_hit', { trapId: id });
          }
        }
      });

      mechBuilt.ringMesh.rotation.y += dt * (s.mechanismSolved ? 2.4 : 0.75);
      if (s.mechanismSolved) {
        (mechBuilt.ringMesh.material as THREE.MeshStandardMaterial).color.set('#22C55E');
        (mechBuilt.ringMesh.material as THREE.MeshStandardMaterial).emissive.set('#22C55E');
      }
      if (s.exitUnlocked) {
        const coreMat = exitBuilt.coreMesh.material as THREE.MeshStandardMaterial;
        coreMat.color.set('#10B981');
        coreMat.emissive.set('#10B981');
        coreMat.opacity = 0.56 + Math.sin(elapsed * 3.5) * 0.14;
        exitBuilt.innerRing.rotation.z += dt * 0.9;
        const innerMat = exitBuilt.innerRing.material as THREE.MeshStandardMaterial;
        innerMat.emissive.set('#22C55E');
        innerMat.emissiveIntensity = 1.0 + Math.sin(elapsed * 4.2) * 0.25;
        const groundMat = exitBuilt.groundRing.material as THREE.MeshBasicMaterial;
        groundMat.color.set('#34D399');
        const gScale = 0.96 + Math.sin(elapsed * 3.1) * 0.08;
        exitBuilt.groundRing.scale.set(gScale, gScale, 1);
        groundMat.opacity = 0.45 + Math.sin(elapsed * 3.1) * 0.15;

        if (exitCheckCooldown > 0) exitCheckCooldown -= dt;
        const exDx = playerPos.x - sceneCfg.exitPortal.x;
        const exDz = playerPos.z - sceneCfg.exitPortal.z;
        if (exDx * exDx + exDz * exDz < 1.15 && !s.completed && !s.modalOpen && exitCheckCooldown <= 0) {
          exitCheckCooldown = 2.0;
          void handleEnterExitPortal();
        }
      } else {
        exitBuilt.innerRing.rotation.z += dt * 0.18;
      }

      // Animate location-specific props (waterfall flow, splash mist, forest wind/leaves, rain, beacons)
      locationWorld.update(elapsed, dt);

      // Smooth distant lightning flash tint (only active during graveyard storms)
      const flash = locationWorld.getStormFlash();
      if (flash > 0.005) {
        keyLight.intensity = keyBaseIntensity + flash * 1.45;
        hemi.intensity = hemiBaseIntensity + flash * 0.72;
        if (scene.background instanceof THREE.Color) {
          scene.background.copy(baseBgColor).lerp(stormBgColor, flash * 0.55);
        }
      } else {
        keyLight.intensity = keyBaseIntensity;
        hemi.intensity = hemiBaseIntensity;
        if (scene.background instanceof THREE.Color) {
          scene.background.copy(baseBgColor);
        }
      }

      // Update pooled event-driven 3D VFX
      vfx.update(dt);

      // Throttled Crosshair Raycast (~16Hz) + Wall Line-of-Sight check + Cached BoxHelper outline
      if (!s.modalOpen) {
        const nowMs = performance.now();
        if (nowMs - lastRaycastAt >= 60) {
          lastRaycastAt = nowMs;
          raycaster.setFromCamera(screenCenter, camera);
          const hits = raycaster.intersectObjects(interactables, true);
          let found: { kind: string; id: string; label: string } | null = null;
          let outlineTarget: THREE.Object3D | null = null;
          for (const h of hits) {
            if (h.object.visible && h.object.userData?.interactId) {
              let vis = true;
              let curr: THREE.Object3D | null = h.object;
              let topGroup: THREE.Object3D = h.object;
              while (curr) {
                if (!curr.visible) {
                  vis = false;
                  break;
                }
                if (interactables.includes(curr)) {
                  topGroup = curr;
                }
                curr = curr.parent;
              }
              if (!vis) continue;
              // Never allow reaching through solid walls
              if (!hasLineOfSight(playerPos.x, playerPos.z, h.point.x, h.point.z)) {
                continue;
              }
              found = {
                kind: String(h.object.userData.interactKind),
                id: String(h.object.userData.interactId),
                label: String(h.object.userData.interactLabel),
              };
              outlineTarget = topGroup;
              break;
            }
          }

          const nextOutlineKey = outlineTarget && found ? `${found.kind}:${found.id}` : '';
          if (nextOutlineKey !== lastOutlineKey) {
            lastOutlineKey = nextOutlineKey;
            if (outlineTarget && found) {
              hoverBoxHelper.setFromObject(outlineTarget);
              hoverBoxHelper.visible = true;
            } else {
              hoverBoxHelper.visible = false;
            }
          }

          if (
            found?.id !== currentHovered?.id ||
            found?.kind !== currentHovered?.kind ||
            found?.label !== currentHovered?.label
          ) {
            if (found && !currentHovered) {
              mystery3dAudio.playHoverTick();
            }
            currentHovered = found;
            setHoveredTarget(found);
          }
        }
      } else if (hoverBoxHelper.visible || lastOutlineKey !== '') {
        lastOutlineKey = '';
        hoverBoxHelper.visible = false;
      }

      // Advance active 3D pickup glide animations (smooth lift toward player camera + shrink)
      if (pickupAnims.size > 0) {
        pickupAnims.forEach((anim, id) => {
          anim.elapsed += dt;
          const k = Math.min(1, anim.elapsed / anim.dur);
          const ease = 1 - (1 - k) * (1 - k);
          anim.group.position.set(
            anim.sx + (playerPos.x - anim.sx) * ease * 0.45,
            anim.sy + (playerPos.y - 0.3 - anim.sy) * ease * 0.55 + Math.sin(k * Math.PI) * 0.22,
            anim.sz + (playerPos.z - anim.sz) * ease * 0.45
          );
          anim.group.scale.setScalar(Math.max(0.05, 1 - ease * 0.92));
          anim.group.rotation.y += dt * 7;
          if (k >= 1) {
            pickupAnims.delete(id);
            anim.group.visible = false;
            anim.group.scale.setScalar(1);
            anim.group.rotation.y = 0;
          }
        });
      }

      // Throttled Proximity Loot Scanner (~10Hz) — Free Fire-style auto-appear pickup cards within 2.6–3.0m & clear line of sight
      const proxNowMs = performance.now();
      if (proxNowMs - lastProximityAt >= 100) {
        lastProximityAt = proxNowMs;
        if (s.modalOpen) {
          if (lastProximityKey !== '') {
            lastProximityKey = '';
            currentNearestLoot = null;
            setNearbyLoot([]);
          }
        } else {
          const candidates: NearbyLootEntry[] = [];
          const curScene = cfgSceneRef.current;

          for (let i = 0; i < curScene.items.length; i++) {
            const it = curScene.items[i];
            if (it.collected || s.held.has(it.id) || pickingUpIdsRef.current.has(it.id)) continue;
            if (it.parentContainerId && !s.openedContainers.has(it.parentContainerId)) continue;
            const disp = normalizeDisplayItemPos(it);
            const dist = Math.hypot(disp.x - playerPos.x, disp.z - playerPos.z);
            const radius = getLootPickupRadius('item', it.itemType);
            if (dist > radius) continue;
            if (!hasLineOfSight(playerPos.x, playerPos.z, disp.x, disp.z)) continue;
            candidates.push({
              kind: 'item',
              id: it.id,
              label: it.label,
              categoryLabel: getLootCategoryLabel(it),
              distance: dist,
              itemType: it.itemType,
              colorHex: it.colorHex,
              radius,
            });
          }

          for (let i = 0; i < curScene.documents.length; i++) {
            const doc = curScene.documents[i];
            if (s.inspectedDocs.has(doc.id)) continue;
            if (doc.parentContainerId && !s.openedContainers.has(doc.parentContainerId)) continue;
            const dist = Math.hypot(doc.x - playerPos.x, doc.z - playerPos.z);
            const radius = getLootPickupRadius('document');
            if (dist > radius) continue;
            if (!hasLineOfSight(playerPos.x, playerPos.z, doc.x, doc.z)) continue;
            candidates.push({
              kind: 'document',
              id: doc.id,
              label: doc.title,
              categoryLabel: doc.docType.toUpperCase(),
              distance: dist,
              docType: doc.docType,
              radius,
            });
          }

          candidates.sort((a, b) => a.distance - b.distance);
          const top = candidates.slice(0, 4);
          currentNearestLoot = top[0] || null;
          const nextKey = top.map((e) => `${e.kind}:${e.id}:${e.distance.toFixed(1)}`).join('|');
          if (nextKey !== lastProximityKey) {
            lastProximityKey = nextKey;
            setNearbyLoot(top);
          }
        }
      }

      renderer.render(scene, camera);
      if (!hasFirstRender) {
        hasFirstRender = true;
        setLoadProgress(100);
        setLoadStage('Ready to play');
        setSceneReady(true);
        setLoading3D(false);
      }
      scheduleNext();
    };

    rafId = window.requestAnimationFrame(tick);

    disposeRuntime = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      triggerResizeRef.current = () => {};
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleOrientationResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      window.clearTimeout(introCardTimeout);
      disposables.forEach((d) => d.dispose());
      vfx.dispose();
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
    };

    void buildSceneAsync();

    return () => {
      disposed = true;
      disposeRuntime?.();
    };
  }, [slot.gameId, slot.levelNumber, quality]);

  useEffect(() => {
    if (!sceneCfg && !launchErrorNotifiedRef.current) {
      launchErrorNotifiedRef.current = true;
      onLaunchErrorRef.current?.('3D World Configuration Unavailable. Please try again.');
    }
  }, [sceneCfg]);

  if (!sceneCfg) {
    return (
      <div className="fixed inset-0 z-[100] bg-[#0D0D10] text-white flex items-center justify-center p-6">
        <div className="max-w-md border border-white/20 bg-[#141418] p-6 space-y-4">
          <h2 className="font-display text-xl">3D World Configuration Unavailable</h2>
          <p className="text-xs text-white/70">Please refresh the mystery session and relaunch.</p>
          <button
            type="button"
            onClick={handleExitViewport}
            className="px-4 py-2 bg-[#8C1D2F] text-white text-xs font-semibold uppercase tracking-wider cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const hintsRevealed = cfg.hintsRevealed || [];
  const nextHintIndex = hintsRevealed.length + 1;
  const heldSet = new Set(cfg.heldItemIds || cfg.collectedItemIds || []);
  const allKnownItemsMap = new Map<string, Mystery3DItemSpec>();
  for (const it of sceneCfg.items) allKnownItemsMap.set(it.id, it);
  for (const ci of cfg.craftedItems || []) allKnownItemsMap.set(ci.id, ci);
  const allKnownItems = Array.from(allKnownItemsMap.values());
  const heldItemsList = allKnownItems.filter((it) => heldSet.has(it.id));
  const heldKeysList = heldItemsList.filter(
    (it) => it.category === 'key' || it.itemType.includes('key') || it.itemType === 'keycard'
  );
  const inspectedDocsList = sceneCfg.documents.filter((d) => cfg.inspectedDocIds?.includes(d.id));
  const talkedNpcsList = sceneCfg.npcs.filter((n) => cfg.talkedNpcIds?.includes(n.id));
  const journalEntries = cfg.journalEntries || [];

  const activeDoorSpec: Mystery3DDoorSpec | null = activeDoorMenuId
    ? sceneCfg.doors.find((d) => d.id === activeDoorMenuId) || null
    : null;
  const activeItemSpec: Mystery3DItemSpec | null = activeItemMenuId
    ? allKnownItems.find((it) => it.id === activeItemMenuId) || null
    : null;
  const activeContainerSpec: Mystery3DContainerSpec | null = activeContainerMenuId
    ? sceneCfg.containers.find((c) => c.id === activeContainerMenuId) || null
    : null;

  // Build searchable & comparable clues pool (inspected docs + witness notes + revealed hints)
  const clueEntries = useMemo(() => {
    const list: Array<{ id: string; source: string; title: string; subtitle: string; body: string[] }> = [];
    inspectedDocsList.forEach((doc) => {
      list.push({
        id: `doc_${doc.id}`,
        source: doc.docType.toUpperCase(),
        title: doc.title,
        subtitle: doc.headline,
        body: doc.bodyLines,
      });
    });
    talkedNpcsList.forEach((npc) => {
      list.push({
        id: `npc_${npc.id}`,
        source: 'WITNESS',
        title: npc.name,
        subtitle: npc.role,
        body: [...npc.dialogueLines, `Note: ${npc.suspiciousNote}`],
      });
    });
    hintsRevealed.forEach((h, idx) => {
      list.push({
        id: `hint_${idx}`,
        source: 'HINT',
        title: `Free Hint #${idx + 1}`,
        subtitle: 'Progressive Investigation Hint',
        body: [h],
      });
    });
    return list;
  }, [inspectedDocsList, talkedNpcsList, hintsRevealed]);

  const filteredClueEntries = useMemo(() => {
    const q = clueSearch.trim().toLowerCase();
    if (!q) return clueEntries;
    return clueEntries.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.subtitle.toLowerCase().includes(q) ||
        c.body.some((b) => b.toLowerCase().includes(q))
    );
  }, [clueEntries, clueSearch]);

  const compareClueA = clueEntries.find((c) => c.id === compareSlotA) || clueEntries[0] || null;
  const compareClueB = clueEntries.find((c) => c.id === compareSlotB) || clueEntries[1] || null;

  const showTouchControls = isMobile || layoutMode !== 'native';
  const innerFrameClass =
    layoutMode === 'css-landscape'
      ? 'absolute top-1/2 left-1/2 w-[100dvh] h-[100vw] -translate-x-1/2 -translate-y-1/2 rotate-90 origin-center bg-[#0A0A0D] text-[#FAF9F7] overflow-hidden select-none'
      : layoutMode === 'css-portrait'
      ? 'relative w-[min(100vw,calc(100dvh*0.5625))] h-[100dvh] border-x border-[#C6A769]/30 bg-[#0A0A0D] text-[#FAF9F7] overflow-hidden select-none shadow-2xl'
      : 'relative w-full h-full bg-[#0A0A0D] text-[#FAF9F7] overflow-hidden select-none';

  return (
    <div
      ref={viewportRootRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${cfg.gameTitle} 3D Mystery Viewport`}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#070709] text-[#FAF9F7] overflow-hidden select-none"
    >
      <div className={innerFrameClass}>
      {/* Isolated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-full cursor-crosshair" />

      {/* Subtle cinematic optical edge vignette (non-blocking, preserves bright sharp center) */}
      <div className="zenze-vignette pointer-events-none absolute inset-0 z-[5]" />

      {/* Trap Damage Flash */}
      {trapFlash && (
        <div className="pointer-events-none absolute inset-0 z-10 bg-red-600/35 border-4 border-red-500" />
      )}

      {/* Compact Real-Progress Loading Overlay (auto-dismisses immediately when ready) */}
      {loading3D && !webglError && (
        <div className="absolute inset-0 z-40 bg-[#0A0A0D]/95 flex flex-col items-center justify-center p-5 text-center">
          <div className="w-full max-w-xs border border-[#C6A769]/40 bg-[#121216]/95 px-5 py-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between text-[11px] font-mono-tabular">
              <span className="text-white/85 flex items-center gap-2 font-semibold uppercase tracking-[0.14em]">
                <Loader2 className="w-3.5 h-3.5 text-[#D8BA73] animate-spin shrink-0" />
                <span>LEVEL {slot.slotIndex}</span>
              </span>
              <span className="text-[#D8BA73] font-bold">{loadProgress}%</span>
            </div>
            <div className="w-full h-1.5 bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#D8BA73] transition-[width] duration-200 ease-out"
                style={{ width: `${Math.max(4, Math.min(100, loadProgress))}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* WebGL Error Overlay */}
      {webglError && (
        <div className="absolute inset-0 z-40 bg-[#0A0A0D]/95 flex items-center justify-center p-6">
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
                onClick={handleExitViewport}
                className="px-4 py-2 border border-white/25 text-xs font-semibold cursor-pointer"
              >
                Exit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOP HUD BAR: Compact Landscape-Ready Header (Left) + Action Bar (Right) */}
      <div
        className="pointer-events-none absolute top-0 inset-x-0 z-20 flex flex-wrap items-start justify-between gap-1.5"
        style={
          layoutMode === 'native'
            ? {
                paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
                paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
                paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
              }
            : { paddingTop: '0.5rem', paddingLeft: '0.5rem', paddingRight: '0.5rem' }
        }
      >
        <div className="pointer-events-auto bg-[#101014]/94 border border-white/15 px-2.5 py-1 flex flex-col gap-0.5 max-w-[min(48%,280px)]">
          <div className="flex items-center gap-1.5 text-[10px] font-mono-tabular uppercase tracking-[0.14em] text-[#D8BA73] truncate">
            <span className="truncate">{cfg.gameTitle}</span>
            <span>·</span>
            <span>Lvl {cfg.levelNumber}/50</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] text-white/75 font-mono-tabular whitespace-nowrap">
            <span>Slot {slot.slotIndex}/5</span>
            <span>Clues {inspectedDocsList.length}/{sceneCfg.documents.length}</span>
            <span>Case {sessionProgress.completedCount}/{sessionProgress.totalRequired}</span>
            {challengeRemainingSec !== null && (
              <span
                className={`px-1.5 py-0.5 border font-bold tracking-wider ${
                  challengeRemainingSec <= 45
                    ? 'border-[#F87171] bg-[#7F1D1D]/80 text-[#FECACA]'
                    : challengeRemainingSec <= 90
                      ? 'border-[#FBBF24] bg-[#78350F]/80 text-[#FDE68A]'
                      : 'border-[#D8BA73]/70 bg-[#1B1914] text-[#D8BA73]'
                }`}
                aria-label="Continuous 7-minute challenge timer"
              >
                {`${Math.floor(challengeRemainingSec / 60)}:${String(challengeRemainingSec % 60).padStart(2, '0')}`}
              </span>
            )}
          </div>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => requestPointerLockRef.current()}
            title="Lock Mouse Aim [M]"
            className={`${
              showTouchControls ? 'hidden' : 'hidden lg:flex'
            } px-2.5 py-2 border text-[11px] font-semibold items-center gap-1.5 cursor-pointer ${
              pointerLocked
                ? 'bg-[#D8BA73] text-black border-[#D8BA73]'
                : 'bg-[#101014]/94 border-white/20 text-white hover:border-[#D8BA73]'
            }`}
          >
            <MousePointer className="w-3.5 h-3.5" />
            <span>{pointerLocked ? 'FPS Aim Active' : 'Lock Mouse [M]'}</span>
          </button>

          {cfg.flashlightPowered && heldSet.has('tool_flashlight_powered') && (
            <button
              type="button"
              onClick={() => void toggleFlashlightAction()}
              className={`px-2 py-1.5 border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                cfg.flashlightOn
                  ? 'bg-[#D8BA73] text-black border-[#D8BA73]'
                  : 'bg-[#101014]/94 border-white/20 text-white hover:border-[#D8BA73]'
              }`}
            >
              <Flashlight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{cfg.flashlightOn ? 'Light ON [F]' : 'Light OFF [F]'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setBagTab('objects');
              setShowInventoryBag((p) => !p);
            }}
            aria-label="Open Inventory Bag and Journal"
            className="px-2 py-1.5 bg-[#101014]/94 border border-[#D8BA73]/60 hover:bg-[#D8BA73] hover:text-black text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Briefcase
              key={`bag_${bagBounceKey}`}
              className={`w-3.5 h-3.5 text-[#D8BA73] ${bagBounceKey > 0 ? 'zenze-bag-bounce' : ''}`}
            />
            <span>Bag</span>
            <span className="px-1 py-0.5 bg-[#8C1D2F] text-white text-[10px] font-mono-tabular">
              {heldItemsList.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBagTab('keys');
              setShowInventoryBag(true);
            }}
            aria-label={`Keys collected: ${heldKeysList.length}`}
            className="px-2 py-1.5 bg-[#101014]/94 border border-[#F2D27C]/70 hover:bg-[#F2D27C] hover:text-black text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <KeyRound
              key={`keys_${keysBounceKey}`}
              className={`w-3.5 h-3.5 text-[#F2D27C] ${keysBounceKey > 0 ? 'zenze-bag-bounce' : ''}`}
            />
            <span>Keys</span>
            <span className="px-1 py-0.5 bg-[#F2D27C]/25 text-[#FDE68A] text-[10px] font-mono-tabular">
              {heldKeysList.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowHints(true)}
            className="px-2 py-1.5 bg-[#101014]/94 border border-white/20 hover:border-[#D8BA73] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Lightbulb className="w-3.5 h-3.5 text-[#FCD34D]" />
            <span className="hidden sm:inline">Hints ({3 - hintsRevealed.length}/3)</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleOrientation()}
            aria-label={`Rotate game to ${effectiveOrientation === 'landscape' ? 'portrait' : 'landscape'}`}
            title={`Switch to ${effectiveOrientation === 'landscape' ? 'Portrait' : 'Landscape'}`}
            className={`px-2 py-1.5 border text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.06em] flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              layoutMode !== 'native'
                ? 'bg-[#D8BA73] text-[#0B0B0D] border-[#D8BA73]'
                : 'bg-[#101014]/94 border-[#D8BA73]/80 text-[#F2D27C] hover:bg-[#D8BA73] hover:text-[#0B0B0D]'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5 shrink-0" />
            <span>ROTATE GAME</span>
          </button>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="p-1.5 bg-[#101014]/94 border border-white/20 hover:border-white cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-white/60" /> : <Volume2 className="w-4 h-4 text-[#D8BA73]" />}
          </button>

          <button
            type="button"
            onClick={() => setPaused(true)}
            aria-label="Pause and settings"
            className="p-1.5 bg-[#101014]/94 border border-white/20 hover:border-white cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={requestExitLevel}
            aria-label="Exit 3D adventure"
            className="p-1.5 bg-[#8C1D2F]/95 border border-[#E06D7E]/40 hover:bg-[#8C1D2F] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* FLOATING LEFT-SIDE MISSION JOURNAL ICON & NON-BLOCKING SLIDE-OUT PANEL */}
      {!isModalOpen && (
        <div className="pointer-events-none absolute left-2 sm:left-4 top-[92px] sm:top-[78px] z-20 flex flex-col items-start gap-2.5 max-h-[calc(100%-108px)]">
          <MissionJournalIcon
            open={missionGuideOpen}
            completedCount={completedStepsCount}
            totalCount={missionSteps.length}
            pulseKey={missionPulseKey}
            onClick={() => setMissionGuideOpen((prev) => !prev)}
          />

          {missionGuideOpen && (
            <aside
              id="zenze-mission-panel"
              aria-label="Mission Journal"
              className="zenze-mission-drawer-in pointer-events-auto w-[min(284px,calc(100%-16px))] sm:w-[300px] bg-[#0F0E13]/96 border border-[#D8BA73]/55 shadow-[0_18px_40px_rgba(0,0,0,0.65)] flex flex-col max-h-[calc(100%-64px)]"
            >
              <div className="px-3 py-2.5 border-b border-white/12 flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-mono-tabular uppercase tracking-[0.16em] text-[#F2D27C] font-bold truncate">
                    MISSION: {missionLocationName}
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[10px] font-mono-tabular text-white/75">
                    <span>
                      {completedStepsCount}/{missionSteps.length} Steps Completed
                    </span>
                    <span className={completedStepsCount === missionSteps.length && missionSteps.length > 0 ? 'text-emerald-300 font-semibold' : 'text-[#FDE68A]'}>
                      {missionSteps.length > 0
                        ? `${Math.round((completedStepsCount / missionSteps.length) * 100)}%`
                        : '0%'}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1 w-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full transition-transform duration-500 ease-out origin-left ${
                        completedStepsCount === missionSteps.length && missionSteps.length > 0
                          ? 'bg-emerald-400'
                          : 'bg-[#F2D27C]'
                      }`}
                      style={{
                        transform: `scaleX(${
                          missionSteps.length > 0
                            ? Math.min(1, Math.max(0, completedStepsCount / missionSteps.length))
                            : 0
                        })`,
                      }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMissionGuideOpen(false)}
                  aria-label="Close Mission Panel"
                  className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center border border-white/15 hover:border-[#F2D27C] text-white/75 hover:text-white cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="overflow-y-auto px-2.5 py-2 space-y-1.5">
                {missionSteps.map((step, idx) => {
                  const isActive = idx === activeMissionStepIdx;
                  return (
                    <div
                      key={step.id}
                      aria-current={isActive ? 'step' : undefined}
                      className={`px-2.5 py-2 border text-left transition-colors duration-200 ${
                        step.done
                          ? 'border-emerald-500/35 bg-emerald-950/35'
                          : isActive
                            ? 'border-[#F2D27C]/85 bg-[#241E13]/95'
                            : 'border-white/8 bg-[#141319]/70'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {step.done ? (
                          <CheckCircle2
                            aria-label="Completed"
                            className="zenze-tick-pop w-4 h-4 text-emerald-400 shrink-0 mt-0.5"
                          />
                        ) : isActive ? (
                          <span
                            aria-label="Current mission"
                            className="w-4 h-4 mt-0.5 shrink-0 flex items-center justify-center"
                          >
                            <span className="w-2.5 h-2.5 rounded-full bg-[#F2D27C] ring-2 ring-[#F2D27C]/35" />
                          </span>
                        ) : (
                          <span
                            aria-label="Upcoming mission"
                            className="w-4 h-4 mt-0.5 shrink-0 flex items-center justify-center"
                          >
                            <span className="w-2.5 h-2.5 rounded-full border border-white/35" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-[11px] leading-snug ${
                              step.done
                                ? 'font-medium text-emerald-200/90'
                                : isActive
                                  ? 'font-bold text-[#FDE68A]'
                                  : 'font-normal text-white/55'
                            }`}
                          >
                            <span className="font-mono-tabular">Step {step.stepNumber}</span>
                            {' – '}
                            {step.title}
                          </div>
                          {isActive && !step.done && (
                            <p className="text-[10px] text-white/80 leading-snug mt-1">
                              {step.detail}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="px-3 py-1.5 border-t border-white/10 text-[9px] font-mono-tabular text-white/50 flex items-center justify-between">
                <span>Press J or tap icon to hide</span>
                <span>Game stays live</span>
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Center Crosshair + Clear 3-Line Object Detection Card */}
      {!isModalOpen && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="relative flex flex-col items-center">
            <div
              className={`rounded-full border-2 transition-all duration-150 ${
                hoveredTarget
                  ? 'w-5 h-5 border-[#F2D27C] bg-[#F2D27C]/25'
                  : 'w-2 h-2 border-white/75 bg-white/75'
              }`}
            />
            {hoveredTarget && (() => {
              const sNow = stateRef.current;
              let badgeLine = 'OBJECT DETECTED';
              let nameLine = hoveredTarget.label;
              let actionLine = 'Press E to Interact';
              if (hoveredTarget.kind === 'item') {
                const itSpec = sceneCfg.items.find((x) => x.id === hoveredTarget.id);
                const isKey =
                  itSpec?.category === 'key' ||
                  itSpec?.itemType.includes('key') ||
                  itSpec?.itemType === 'keycard';
                badgeLine = isKey ? 'KEY DETECTED' : 'OBJECT DETECTED';
                actionLine = 'Press E to Pick Up';
              } else if (hoveredTarget.kind === 'document') {
                badgeLine = 'CLUE DETECTED';
                actionLine = 'Press E to Read';
              } else if (hoveredTarget.kind === 'npc') {
                badgeLine = 'WITNESS NEARBY';
                actionLine = 'Press E to Talk';
              } else if (hoveredTarget.kind === 'door') {
                const ds = sceneCfg.doors.find((x) => x.id === hoveredTarget.id);
                const isLockedNow =
                  ds &&
                  (sNow.lockedDoors.has(ds.id) ||
                    (ds.lockedByItemId &&
                      !sNow.unlockedDoors.has(ds.id) &&
                      !sNow.openedDoors.has(ds.id)));
                if (isLockedNow) {
                  badgeLine = 'DOOR LOCKED';
                  actionLine =
                    ds?.lockedByItemId && sNow.held.has(ds.lockedByItemId)
                      ? `Press E to Use ${ds.lockedByItemLabel || 'Key'}`
                      : 'Find the correct key.';
                } else {
                  badgeLine = 'DOOR';
                  actionLine = sNow.openedDoors.has(hoveredTarget.id)
                    ? 'Press E to Close'
                    : 'Press E to Open';
                }
              } else if (hoveredTarget.kind === 'container') {
                const cs = sceneCfg.containers.find((x) => x.id === hoveredTarget.id);
                if (
                  cs &&
                  cs.lockedByItemId &&
                  !sNow.held.has(cs.lockedByItemId) &&
                  !sNow.openedContainers.has(cs.id)
                ) {
                  badgeLine = 'LOCKED CONTAINER';
                  actionLine = `Requires ${sceneCfg.items.find((it) => it.id === cs.lockedByItemId)?.label || 'a Key'}`;
                } else {
                  badgeLine = 'CONTAINER';
                  actionLine = sNow.openedContainers.has(hoveredTarget.id)
                    ? 'Already Opened'
                    : 'Press E to Open';
                }
              } else if (hoveredTarget.kind === 'secret') {
                badgeLine = 'HIDDEN PASSAGE';
                actionLine = sNow.revealedSecrets.has(hoveredTarget.id)
                  ? 'Revealed'
                  : 'Press E to Inspect';
              } else if (hoveredTarget.kind === 'switch') {
                badgeLine = 'SWITCH';
                actionLine = sNow.toggledSwitches.has(hoveredTarget.id)
                  ? 'Press E to Switch Off'
                  : 'Press E to Pull Switch';
              } else if (hoveredTarget.kind === 'mechanism') {
                badgeLine = 'VAULT MECHANISM';
                actionLine = sNow.mechanismSolved ? 'Unlocked' : 'Press E to Enter Code';
              } else if (hoveredTarget.kind === 'exit') {
                badgeLine = 'EXIT PORTAL';
                actionLine = sNow.mechanismSolved
                  ? 'Press E to Complete Location'
                  : 'Solve the Vault Lock First';
              }
              return (
                <div className="mt-4 px-3.5 sm:px-4 py-2 sm:py-2.5 bg-[#101014]/96 border border-[#F2D27C] text-center shadow-2xl max-w-[calc(100vw-2rem)] sm:min-w-[210px]">
                  <div className="text-[10px] font-mono-tabular font-bold tracking-[0.18em] text-[#FDE047] leading-tight">
                    {badgeLine}
                  </div>
                  <div className="text-sm font-semibold text-white mt-0.5 leading-snug">
                    {nameLine}
                  </div>
                  <div className="text-[11px] font-medium text-emerald-300 mt-0.5 leading-tight">
                    {actionLine}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* FREE FIRE-STYLE PROXIMITY LOOT PICKUP CARDS (Desktop: Lower-Right Flank | Mobile: Above Touch Controls) */}
      {!isModalOpen && nearbyLoot.length > 0 && (
        <div
          aria-label="Nearby Collectible Loot"
          className="pointer-events-none absolute z-30 bottom-[132px] inset-x-2.5 sm:inset-x-auto sm:right-4 sm:bottom-20 flex flex-row sm:flex-col gap-2 overflow-x-auto sm:overflow-visible max-w-full sm:w-[304px] pb-1 sm:pb-0"
        >
          {nearbyLoot.map((entry, idx) => {
            const isNearest = idx === 0;
            const isBusy = Boolean(pickupBusyIds[entry.id]);
            const isItem = entry.kind === 'item';
            return (
              <div
                key={`${entry.kind}_${entry.id}`}
                className={`pointer-events-auto shrink-0 w-[256px] sm:w-full bg-[#111015]/96 border shadow-2xl p-2.5 flex items-center gap-2.5 transition-all duration-200 ${
                  isNearest
                    ? 'border-[#F2D27C] shadow-[#F2D27C]/15'
                    : 'border-white/25'
                }`}
              >
                {isItem && entry.itemType ? (
                  <LootItemThumbnail
                    itemType={entry.itemType}
                    colorHex={entry.colorHex}
                    size={54}
                  />
                ) : (
                  <LootDocumentThumbnail
                    docType={entry.docType || 'letter'}
                    size={54}
                  />
                )}

                <div className="min-w-0 flex-1 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-1 text-[9px] font-mono-tabular uppercase tracking-[0.14em]">
                    <span className="text-[#FDE047] font-bold truncate">{entry.categoryLabel}</span>
                    <span className="text-white/65 shrink-0">{entry.distance.toFixed(1)}m</span>
                  </div>
                  <div className="text-xs font-bold text-white uppercase tracking-wide leading-tight line-clamp-2 break-words">
                    {entry.label}
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      if (isItem) {
                        void handleProximityPickup(entry.id);
                      } else {
                        handleProximityReadDoc(entry.id);
                      }
                    }}
                    className={`mt-0.5 w-full py-1.5 px-2.5 text-[11px] font-extrabold uppercase tracking-[0.12em] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors ${
                      isItem
                        ? isNearest
                          ? 'bg-[#F2D27C] hover:bg-[#FDE68A] text-black'
                          : 'bg-[#2A251B] hover:bg-[#F2D27C] hover:text-black text-[#FDE68A] border border-[#F2D27C]/60'
                        : 'bg-[#17334F] hover:bg-[#38BDF8] hover:text-black text-[#BAE6FD] border border-[#38BDF8]/60'
                    }`}
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Collecting...</span>
                      </>
                    ) : isItem ? (
                      <>
                        <Hand className="w-3.5 h-3.5" />
                        <span>Pick Up{isNearest ? ' [E]' : ''}</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Read Clue{isNearest ? ' [E]' : ''}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Animated Pickup Confirmation Banner */}
      {pickupBanner && (
        <div
          key={pickupBanner.ts}
          className="pointer-events-none absolute bottom-24 left-1/2 -translate-x-1/2 z-40 px-4 py-3 bg-[#121614]/97 border border-emerald-400 shadow-2xl flex items-center gap-3 transition-all duration-200"
        >
          {pickupBanner.kind === 'key' ? (
            <KeyRound className="w-5 h-5 text-[#FDE047] shrink-0" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          )}
          <div>
            <div className="text-[10px] font-mono-tabular uppercase tracking-[0.16em] text-emerald-300 font-bold">
              {pickupBanner.kind === 'key' ? 'Key Collected' : 'Item Collected'}
            </div>
            <div className="text-sm font-semibold text-white leading-tight">
              {pickupBanner.label} Added to Bag
            </div>
            <div className="text-[10px] text-white/75 mt-0.5">
              Press I anytime to inspect, use, or drop
            </div>
          </div>
        </div>
      )}

      {/* Mission Step Notification + Status Toast (stacked cleanly to prevent overlap) */}
      {(missionNotice || toastMsg) && (
        <div className="pointer-events-none absolute top-[68px] sm:top-16 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2 max-w-[min(420px,calc(100%-24px))] w-full px-2">
          {missionNotice && (
            <div
              key={missionNotice.ts}
              role="status"
              aria-live="polite"
              className={`zenze-mission-toast-in px-3.5 py-2.5 bg-[#111216]/97 border shadow-2xl flex items-start gap-2.5 ${
                missionNotice.kind === 'completed'
                  ? 'border-emerald-400/80 zenze-mission-sweep'
                  : 'border-[#F2D27C]/80'
              }`}
            >
              {missionNotice.kind === 'completed' ? (
                <CheckCircle2 className="zenze-tick-pop w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <span className="w-2.5 h-2.5 rounded-full bg-[#F2D27C] ring-2 ring-[#F2D27C]/35 shrink-0 mt-1" />
              )}
              <div className="min-w-0">
                <div
                  className={`text-[10px] font-mono-tabular uppercase tracking-[0.15em] font-bold ${
                    missionNotice.kind === 'completed' ? 'text-emerald-300' : 'text-[#F2D27C]'
                  }`}
                >
                  {missionNotice.heading}
                </div>
                <div className="text-xs font-semibold text-white leading-snug">
                  {missionNotice.detail}
                </div>
                {missionNotice.nextDetail && (
                  <div className="text-[10px] text-white/70 leading-snug mt-0.5">
                    {missionNotice.nextDetail}
                  </div>
                )}
              </div>
            </div>
          )}

          {toastMsg && (
            <div className="max-w-md px-4 py-2 bg-[#121217]/96 border border-white/25 text-xs font-medium text-center shadow-xl">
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
        </div>
      )}

      {/* ==================== REALISTIC DOOR INTERACTION MENU ==================== */}
      {activeDoorSpec && (
        <div className="absolute inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#16151A] border border-[#D8BA73] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-white/15 pb-3">
              <div className="flex items-center gap-2 text-[#D8BA73]">
                <DoorOpen className="w-4 h-4" />
                <span className="text-[11px] uppercase tracking-[0.16em] font-semibold">
                  Door Controls
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveDoorMenuId(null)}
                className="p-1 border border-white/20 hover:border-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-white">{activeDoorSpec.label}</h3>
              <span
                className={`px-2 py-0.5 text-[10px] font-bold uppercase border ${
                  activeDoorSpec.isOpen
                    ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#86EFAC]'
                    : activeDoorSpec.isLocked
                      ? 'border-[#EF4444] bg-[#EF4444]/15 text-[#FCA5A5]'
                      : 'border-[#D8BA73] bg-[#D8BA73]/15 text-[#FCD34D]'
                }`}
              >
                {activeDoorSpec.isOpen ? 'Open' : activeDoorSpec.isLocked ? 'Locked' : 'Unlocked'}
              </span>
            </div>

            {doorInspectNote && (
              <div className="p-3 bg-[#101014] border border-[#D8BA73]/40 text-xs text-white/85">
                {doorInspectNote}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {!activeDoorSpec.isOpen ? (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={async () => {
                    const res = await sendAction('open_door', { doorId: activeDoorSpec.id });
                    if (res?.ok) {
                      mystery3dAudio.playDoorCreak();
                      vfxApiRef.current.doorSwing(activeDoorSpec.x, activeDoorSpec.z);
                      setActiveDoorMenuId(null);
                    } else {
                      mystery3dAudio.playLockedBeep();
                    }
                  }}
                  className="px-3 py-2.5 bg-[#D8BA73] text-black text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  Open Door
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={async () => {
                    const res = await sendAction('close_door', { doorId: activeDoorSpec.id });
                    if (res?.ok) {
                      mystery3dAudio.playDoorCreak();
                      vfxApiRef.current.doorSwing(activeDoorSpec.x, activeDoorSpec.z);
                      setActiveDoorMenuId(null);
                    }
                  }}
                  className="px-3 py-2.5 bg-[#2A2630] border border-white/25 text-white text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  Close Door
                </button>
              )}

              <button
                type="button"
                disabled={busyAction}
                onClick={async () => {
                  const res = await sendAction('inspect_door', { doorId: activeDoorSpec.id });
                  if (res?.ok && res.feedback) {
                    setDoorInspectNote(res.feedback);
                    mystery3dAudio.playHoverTick();
                  }
                }}
                className="px-3 py-2.5 bg-[#101014] border border-white/25 hover:border-[#D8BA73] text-white text-xs font-semibold uppercase tracking-wider cursor-pointer"
              >
                Inspect Door
              </button>
            </div>

            {activeDoorSpec.lockedByItemId && !activeDoorSpec.isOpen && (
              <div className="space-y-2 pt-2 border-t border-white/15">
                {activeDoorSpec.isLocked ? (
                  <>
                    <div className="text-[11px] uppercase tracking-wider text-[#D8BA73] font-semibold">
                      Use Key from Bag
                    </div>
                    {heldKeysList.length === 0 ? (
                      <div className="p-2.5 bg-[#101014] border border-white/10 text-xs text-white/60">
                        No keys held in your Bag. Search desks, drawers, and shelves first.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {heldKeysList.map((k) => (
                          <button
                            key={k.id}
                            type="button"
                            disabled={busyAction}
                            onClick={async () => {
                              const res = await sendAction('use_key_on_door', {
                                doorId: activeDoorSpec.id,
                                itemId: k.id,
                              });
                              if (res?.ok) {
                                mystery3dAudio.playDoorUnlock();
                                vfxApiRef.current.doorUnlock(
                                  activeDoorSpec.x,
                                  0,
                                  activeDoorSpec.z,
                                  activeDoorSpec.rotY
                                );
                                setDoorInspectNote(res.feedback);
                              }
                            }}
                            className="w-full px-3 py-2 bg-[#101014] hover:bg-[#1E1C24] border border-[#D8BA73]/50 flex items-center justify-between text-xs cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-2 text-[#FCD34D] font-semibold">
                              <KeyRound className="w-3.5 h-3.5" />
                              Use {k.label}
                            </span>
                            <span className="text-[10px] text-white/70 uppercase">Unlock</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={async () => {
                      const res = await sendAction('lock_door', { doorId: activeDoorSpec.id });
                      if (res?.ok) {
                        mystery3dAudio.playSwitchClick();
                        setDoorInspectNote(res.feedback);
                      }
                    }}
                    className="w-full px-3 py-2 bg-[#101014] border border-white/25 hover:border-[#D8BA73] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 text-[#D8BA73]" />
                    <span>Lock Door Again</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== WORLD OBJECT QUICK ACTION MENU ==================== */}
      {activeItemSpec && (
        <div className="absolute inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#16151A] border border-[#D8BA73] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-white/15 pb-3">
              <div className="flex items-center gap-2 text-[#D8BA73]">
                <Hand className="w-4 h-4" />
                <span className="text-[11px] uppercase tracking-[0.16em] font-semibold">
                  Object Found
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveItemMenuId(null)}
                className="p-1 border border-white/20 hover:border-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-3">
              <LootItemThumbnail
                itemType={activeItemSpec.itemType}
                colorHex={activeItemSpec.colorHex}
                size={60}
              />
              <div>
                <h3 className="font-display text-lg font-semibold text-white">{activeItemSpec.label}</h3>
                <p className="text-xs text-white/75 mt-1">{activeItemSpec.loreNote}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={busyAction || Boolean(pickupBusyIds[activeItemSpec.id])}
                onClick={() => void handleProximityPickup(activeItemSpec.id)}
                className="px-3 py-2.5 bg-[#D8BA73] text-black text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-60"
              >
                Pick Up (Store)
              </button>
              <button
                type="button"
                disabled={busyAction || Boolean(pickupBusyIds[activeItemSpec.id])}
                onClick={() => void handleProximityPickup(activeItemSpec.id, { openInspect: true })}
                className="px-3 py-2.5 bg-[#101014] border border-white/25 hover:border-[#D8BA73] text-white text-xs font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-60"
              >
                Pick Up & Inspect 3D
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== LOCKED CONTAINER ACTION MENU ==================== */}
      {activeContainerSpec && (
        <div className="absolute inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#16151A] border border-[#D8BA73] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-white/15 pb-3">
              <div className="flex items-center gap-2 text-[#D8BA73]">
                <Lock className="w-4 h-4" />
                <span className="text-[11px] uppercase tracking-[0.16em] font-semibold">
                  Locked Container
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveContainerMenuId(null)}
                className="p-1 border border-white/20 hover:border-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-white">{activeContainerSpec.label}</h3>
              <p className="text-xs text-white/75 mt-1">
                Secured latch. Requires {activeContainerSpec.lockedByItemLabel || 'a matching Key'}
                {activeContainerSpec.containerType === 'cupboard' ? ' (or a Brass Pry Bar)' : ''}.
              </p>
            </div>
            <div className="space-y-2">
              {heldItemsList.some((it) => it.id === 'tool_prybar') &&
                activeContainerSpec.containerType === 'cupboard' && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={async () => {
                      const res = await sendAction('open_container', {
                        containerId: activeContainerSpec.id,
                        itemId: 'tool_prybar',
                      });
                      if (res?.ok) {
                        mystery3dAudio.playDrawerSlide();
                        setActiveContainerMenuId(null);
                      }
                    }}
                    className="w-full px-3 py-2.5 bg-[#8C1D2F] border border-[#D8BA73] text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>Use Brass Pry Bar</span>
                  </button>
                )}
              <button
                type="button"
                onClick={() => setActiveContainerMenuId(null)}
                className="w-full px-3 py-2 border border-white/25 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TABBED INVENTORY BAG & NOTES JOURNAL ==================== */}
      {showInventoryBag && (
        <div className="absolute inset-0 z-40 bg-black/82 flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-4xl max-h-[88%] bg-[#141318] border border-[#D8BA73] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 sm:px-5 py-3 border-b border-white/15 flex items-center justify-between gap-3 bg-[#101014]">
              <div className="flex items-center gap-2.5">
                <Briefcase className="w-4 h-4 text-[#D8BA73]" />
                <span className="font-display text-base sm:text-lg font-semibold text-white">
                  Investigator Bag & Notes Journal
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowInventoryBag(false);
                  setCombineSourceId(null);
                }}
                aria-label="Close Bag"
                className="p-1.5 border border-white/20 hover:border-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 4 Realistic Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-white/15 bg-[#101014] text-[11px] font-semibold uppercase tracking-wider">
              {[
                { id: 'objects' as BagTab, label: `Objects (${heldItemsList.length})`, icon: Wrench },
                { id: 'keys' as BagTab, label: `Keys (${heldKeysList.length})`, icon: KeyRound },
                { id: 'clues' as BagTab, label: `Clues (${clueEntries.length})`, icon: Search },
                { id: 'journal' as BagTab, label: `Journal (${journalEntries.length})`, icon: BookOpen },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = bagTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setBagTab(tab.id);
                      setCombineSourceId(null);
                    }}
                    className={`py-2.5 px-2.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#D8BA73] bg-[#1C1A22] text-[#FCD34D]'
                        : 'border-transparent text-white/65 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="whitespace-nowrap">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
              {/* TAB 1: COLLECTED OBJECTS (Inspect, Combine, Toggle, Drop in World) */}
              {bagTab === 'objects' && (
                <div className="space-y-3">
                  {combineSourceId && (
                    <div className="p-3 bg-[#1E1A12] border border-[#D8BA73] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#FDE68A]">
                        <strong>Combine Mode:</strong> Choose a second object to combine with{' '}
                        <span className="underline">
                          {heldItemsList.find((x) => x.id === combineSourceId)?.label}
                        </span>
                        .
                      </span>
                      <button
                        type="button"
                        onClick={() => setCombineSourceId(null)}
                        className="px-2.5 py-1 border border-white/25 text-[11px] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {heldItemsList.length === 0 ? (
                    <div className="p-6 text-center border border-white/10 bg-[#101014] text-white/60">
                      Your Bag is empty. Search desks, drawers, cupboards, and room corners to collect tools, batteries, keys, and relics.
                    </div>
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-3">
                      {heldItemsList.map((it) => {
                        const isCombineSource = combineSourceId === it.id;
                        return (
                          <div
                            key={it.id}
                            className={`p-3.5 border space-y-2.5 ${
                              isCombineSource
                                ? 'border-[#D8BA73] bg-[#1F1C14]'
                                : 'border-white/15 bg-[#101014]'
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <LootItemThumbnail
                                itemType={it.itemType}
                                colorHex={it.colorHex}
                                size={48}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold text-white text-sm leading-tight">{it.label}</div>
                                <span className="inline-block mt-1 text-[10px] uppercase tracking-wider px-1.5 py-0.5 bg-white/10 text-[#D8BA73]">
                                  {it.category || (it.itemType.includes('key') ? 'key' : 'item')}
                                </span>
                              </div>
                            </div>
                            <p className="text-[11px] text-white/75 leading-relaxed">{it.loreNote}</p>

                            <div className="flex flex-wrap gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  inspectRotRef.current = { x: 0.25, y: 0 };
                                  setInspectingItem(it);
                                  setShowInventoryBag(false);
                                }}
                                className="px-2.5 py-1 bg-[#1E1D25] border border-white/20 hover:border-[#D8BA73] text-[10px] font-semibold uppercase cursor-pointer"
                              >
                                Inspect 3D
                              </button>

                              {it.id === 'tool_flashlight_powered' && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => void toggleFlashlightAction()}
                                  className="px-2.5 py-1 bg-[#D8BA73] text-black text-[10px] font-bold uppercase cursor-pointer"
                                >
                                  {cfg.flashlightOn ? 'Turn OFF' : 'Turn ON'}
                                </button>
                              )}

                              {!combineSourceId ? (
                                <button
                                  type="button"
                                  onClick={() => setCombineSourceId(it.id)}
                                  className="px-2.5 py-1 bg-[#1E1D25] border border-[#D8BA73]/40 text-[#FCD34D] text-[10px] font-semibold uppercase cursor-pointer"
                                >
                                  Combine
                                </button>
                              ) : !isCombineSource ? (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => void handleCombineItems(combineSourceId, it.id)}
                                  className="px-2.5 py-1 bg-[#8C1D2F] border border-[#D8BA73] text-white text-[10px] font-bold uppercase cursor-pointer"
                                >
                                  Combine With This
                                </button>
                              ) : null}

                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleDropItem(it.id)}
                                className="px-2.5 py-1 bg-[#1E1416] border border-[#8C1D2F]/60 text-[#FCA5A5] text-[10px] font-semibold uppercase cursor-pointer"
                              >
                                Drop on Floor
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: KEYS & LOCK REGISTRY */}
              {bagTab === 'keys' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="text-[11px] uppercase tracking-wider text-[#D8BA73] font-semibold">
                      Collected Keys ({heldKeysList.length})
                    </div>
                    {heldKeysList.length === 0 ? (
                      <div className="p-4 border border-white/10 bg-[#101014] text-white/60">
                        You are not carrying any keys yet. Check desk drawers and secret alcoves.
                      </div>
                    ) : (
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {heldKeysList.map((k) => {
                          const selected = selectedKeyId === k.id;
                          return (
                            <div
                              key={k.id}
                              className={`p-3 border space-y-2 ${
                                selected
                                  ? 'border-[#D8BA73] bg-[#1F1C14]'
                                  : 'border-white/15 bg-[#101014]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <LootItemThumbnail
                                    itemType={k.itemType}
                                    colorHex={k.colorHex}
                                    size={40}
                                  />
                                  <span className="font-semibold text-[#FCD34D] text-sm truncate">
                                    {k.label}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setSelectedKeyId(selected ? null : k.id)}
                                  className={`px-2 py-0.5 text-[10px] font-bold uppercase border cursor-pointer ${
                                    selected
                                      ? 'bg-[#D8BA73] text-black border-[#D8BA73]'
                                      : 'border-white/25 text-white/80'
                                  }`}
                                >
                                  {selected ? 'Equipped' : 'Equip Key'}
                                </button>
                              </div>
                              <p className="text-[11px] text-white/75">{k.loreNote}</p>
                              {hoveredTarget?.kind === 'door' && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={async () => {
                                    const res = await sendAction('use_key_on_door', {
                                      doorId: hoveredTarget.id,
                                      itemId: k.id,
                                    });
                                    if (res?.ok) setShowInventoryBag(false);
                                  }}
                                  className="w-full py-1.5 bg-[#8C1D2F] text-white text-[10px] font-bold uppercase cursor-pointer"
                                >
                                  Use on {hoveredTarget.label}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/15">
                    <div className="text-[11px] uppercase tracking-wider text-white/65 font-semibold">
                      Doors & Lock Status in Chapter
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {sceneCfg.doors.map((d) => {
                        const discovered = cfg.discoveredLockInfo?.[d.id];
                        return (
                          <div
                            key={d.id}
                            className="p-2.5 bg-[#101014] border border-white/15 flex items-center justify-between gap-2"
                          >
                            <div>
                              <div className="font-semibold text-white">{d.label}</div>
                              <div className="text-[10px] text-white/65">
                                {discovered || (d.isLocked ? 'Inspect door up close to check lock' : 'Passable / Unlocked')}
                              </div>
                            </div>
                            {d.isLocked ? (
                              <Lock className="w-4 h-4 text-[#FCA5A5] shrink-0" />
                            ) : (
                              <Unlock className="w-4 h-4 text-[#86EFAC] shrink-0" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: HINTS, CLUES, SEARCH & SIDE-BY-SIDE COMPARISON */}
              {bagTab === 'clues' && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 bg-[#101014] border border-white/20 px-3 py-2">
                    <Search className="w-4 h-4 text-[#D8BA73] shrink-0" />
                    <input
                      type="text"
                      value={clueSearch}
                      onChange={(e) => setClueSearch(e.target.value)}
                      placeholder="Search saved clues, codes, witnesses, or hints..."
                      className="w-full bg-transparent text-xs text-white placeholder:text-white/45 focus:outline-none"
                    />
                  </div>

                  {/* Side-by-Side Clue Comparison Panel */}
                  {clueEntries.length >= 2 && (
                    <div className="p-3 bg-[#101014] border border-[#D8BA73]/40 space-y-2.5">
                      <div className="flex items-center gap-2 text-[#D8BA73] text-[11px] font-semibold uppercase tracking-wider">
                        <Columns2 className="w-3.5 h-3.5" />
                        <span>Compare Two Clues Side-by-Side</span>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-3">
                        {[
                          { val: compareClueA?.id || '', setter: setCompareSlotA, item: compareClueA },
                          { val: compareClueB?.id || '', setter: setCompareSlotB, item: compareClueB },
                        ].map((slotPane, idx) => (
                          <div key={idx} className="space-y-1.5 bg-[#18171E] border border-white/15 p-2.5">
                            <select
                              value={slotPane.val}
                              onChange={(e) => slotPane.setter(e.target.value)}
                              className="w-full bg-[#101014] border border-white/20 px-2 py-1 text-[11px] text-[#FCD34D]"
                            >
                              {clueEntries.map((ce) => (
                                <option key={ce.id} value={ce.id}>
                                  [{ce.source}] {ce.title}
                                </option>
                              ))}
                            </select>
                            {slotPane.item && (
                              <div className="space-y-1 pt-1">
                                <div className="text-[11px] font-semibold text-white">
                                  {slotPane.item.subtitle}
                                </div>
                                {slotPane.item.body.map((ln, li) => (
                                  <div key={li} className="text-[11px] font-mono text-white/80">
                                    {ln}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {filteredClueEntries.length === 0 ? (
                    <div className="p-4 text-center border border-white/10 bg-[#101014] text-white/60">
                      No matching clues found. Inspect ledgers, blueprints, witnesses, or unlock free hints.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {filteredClueEntries.map((c) => {
                        const rawDoc = c.id.startsWith('doc_')
                          ? sceneCfg.documents.find((d) => `doc_${d.id}` === c.id)
                          : null;
                        return (
                          <div
                            key={c.id}
                            className="p-3 bg-[#101014] border border-white/15 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="px-1.5 py-0.5 text-[9px] font-bold bg-[#8C1D2F] text-white uppercase">
                                  {c.source}
                                </span>
                                <span className="font-semibold text-white">{c.title}</span>
                              </div>
                              {rawDoc && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveDoc(rawDoc);
                                    setShowInventoryBag(false);
                                  }}
                                  className="text-[10px] text-[#D8BA73] underline cursor-pointer"
                                >
                                  Re-read Original
                                </button>
                              )}
                            </div>
                            <div className="text-[11px] text-[#FCD34D]">{c.subtitle}</div>
                            {c.body.map((b, bi) => (
                              <div key={bi} className="text-[11px] text-white/80 font-mono">
                                {b}
                              </div>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: CROSS-LEVEL PERSISTENT NOTES & JOURNAL */}
              {bagTab === 'journal' && (
                <div className="space-y-4">
                  <form
                    onSubmit={handleAddJournalNote}
                    className="p-3.5 bg-[#101014] border border-[#D8BA73]/45 space-y-2.5"
                  >
                    <div className="text-[11px] uppercase tracking-wider text-[#D8BA73] font-semibold flex items-center gap-1.5">
                      <Plus className="w-3.5 h-3.5" />
                      <span>Write Custom Field Note (Saved Across Chapters of This Game)</span>
                    </div>
                    <input
                      type="text"
                      value={noteTitleInput}
                      onChange={(e) => setNoteTitleInput(e.target.value)}
                      placeholder="Short note title (optional, e.g. Vault Prefix Code)"
                      className="w-full px-3 py-1.5 bg-[#18171E] border border-white/20 text-xs text-white focus:outline-none focus:border-[#D8BA73]"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={noteContentInput}
                        onChange={(e) => setNoteContentInput(e.target.value)}
                        placeholder="Record codes, suspects, door locks, or theories..."
                        className="flex-1 px-3 py-1.5 bg-[#18171E] border border-white/20 text-xs text-white focus:outline-none focus:border-[#D8BA73]"
                      />
                      <button
                        type="submit"
                        disabled={journalBusy || !noteContentInput.trim()}
                        className="px-4 py-1.5 bg-[#D8BA73] text-black text-xs font-bold uppercase cursor-pointer disabled:opacity-50"
                      >
                        {journalBusy ? 'Saving...' : 'Save Note'}
                      </button>
                    </div>
                  </form>

                  {journalEntries.length === 0 ? (
                    <div className="p-4 text-center border border-white/10 bg-[#101014] text-white/60">
                      Your Investigation Journal will automatically record clues, lock insights, codes, and your custom notes across levels.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {journalEntries.map((entry) => (
                        <div
                          key={entry.id}
                          className="p-3 bg-[#101014] border border-white/15 flex items-start justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase bg-white/10 text-[#D8BA73]">
                                {entry.entryType.replace('_', ' ')} · Lvl {entry.levelNumber}
                              </span>
                              <span className="font-semibold text-white">{entry.title}</span>
                            </div>
                            <p className="text-[11px] text-white/80 leading-relaxed">{entry.content}</p>
                          </div>
                          {entry.entryType === 'player_note' && (
                            <button
                              type="button"
                              disabled={journalBusy}
                              onClick={() => void handleDeleteJournalNote(Number(entry.id))}
                              aria-label="Delete note"
                              className="p-1.5 text-white/50 hover:text-[#FCA5A5] cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* LIVE 3D OBJECT INSPECTOR HUD */}
      {inspectingItem && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-between p-4 sm:p-6">
          <div className="pointer-events-auto self-center mt-14 px-4 py-2 bg-[#101014]/94 border border-[#D8BA73] text-center">
            <div className="text-[10px] uppercase tracking-[0.18em] text-[#D8BA73] font-semibold">
              3D Evidence Inspection · Drag Anywhere to Rotate
            </div>
            <div className="font-display text-lg font-semibold text-white">{inspectingItem.label}</div>
          </div>

          <div className="pointer-events-auto self-center mb-4 max-w-md w-full bg-[#101014]/94 border border-[#D8BA73]/70 p-4 space-y-3 text-center">
            <p className="text-xs text-white/85">{inspectingItem.loreNote}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  inspectRotRef.current = { x: 0.25, y: 0 };
                }}
                className="px-3 py-1.5 border border-white/25 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Angle</span>
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={async () => {
                  const id = inspectingItem.id;
                  setInspectingItem(null);
                  await handleDropItem(id);
                }}
                className="px-3 py-1.5 border border-[#8C1D2F] text-[#FCA5A5] text-[11px] font-semibold cursor-pointer"
              >
                Drop on Floor
              </button>
              <button
                type="button"
                onClick={() => setInspectingItem(null)}
                className="px-5 py-1.5 bg-[#D8BA73] text-black text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                Keep in Bag
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Dual Touch Controls & Collapsible Desktop Controls Dock */}
      {!stateRef.current.modalOpen && !loading3D && (
        <>
          {/* Mobile / Tablet Touch Controls (optimized for two-thumb landscape play & rotated frames) */}
          <div className={`${showTouchControls ? '' : 'lg:hidden'} absolute inset-0 z-10 pointer-events-none`}>
            <div
              aria-label="Touch camera look area"
              className="pointer-events-auto absolute top-14 right-0 bottom-0 w-1/2 touch-none"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                lookTouchRef.current = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY };
              }}
              onPointerMove={(e) => {
                const lk = lookTouchRef.current;
                if (!lk || lk.id !== e.pointerId) return;
                const sdx = e.clientX - lk.lastX;
                const sdy = e.clientY - lk.lastY;
                lk.lastX = e.clientX;
                lk.lastY = e.clientY;
                const isCssRotated = layoutModeRef.current === 'css-landscape';
                const dx = isCssRotated ? sdy : sdx;
                const dy = isCssRotated ? -sdx : sdy;
                targetYawRef.current -= dx * 0.0062;
                targetPitchRef.current = THREE.MathUtils.clamp(
                  targetPitchRef.current - dy * 0.0052,
                  -Math.PI * 0.42,
                  Math.PI * 0.42
                );
              }}
              onPointerUp={() => {
                lookTouchRef.current = null;
              }}
              onPointerCancel={() => {
                lookTouchRef.current = null;
              }}
            />

            <div
              className="absolute inset-x-0 bottom-0 flex items-end justify-between"
              style={
                layoutMode === 'native'
                  ? {
                      paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
                      paddingLeft: 'max(1rem, env(safe-area-inset-left))',
                      paddingRight: 'max(1rem, env(safe-area-inset-right))',
                    }
                  : { paddingBottom: '0.75rem', paddingLeft: '1rem', paddingRight: '1rem' }
              }
            >
              {/* Left Thumb Movement Joystick */}
              <div
                aria-label="Virtual movement thumbstick"
                className="pointer-events-auto relative w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[#101014]/70 border-2 border-white/25 flex items-center justify-center touch-none"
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
                  const maxR = 36;
                  const sdx = e.clientX - st.cx;
                  const sdy = e.clientY - st.cy;
                  const isCssRotated = layoutModeRef.current === 'css-landscape';
                  const dx = isCssRotated ? sdy : sdx;
                  const dy = isCssRotated ? -sdx : sdy;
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
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#D8BA73] border-2 border-white shadow"
                  style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
                />
              </div>

              {/* Right Thumb Action Cluster */}
              <div className="flex flex-col items-end gap-2">
                <div className="flex items-center gap-2">
                  {cfg.flashlightPowered && heldSet.has('tool_flashlight_powered') && (
                    <button
                      type="button"
                      onClick={() => void toggleFlashlightAction()}
                      aria-label="Toggle flashlight"
                      className={`pointer-events-auto h-10 px-3 text-[10px] font-bold uppercase border flex items-center gap-1.5 cursor-pointer ${
                        cfg.flashlightOn
                          ? 'bg-[#D8BA73] text-black border-[#D8BA73]'
                          : 'bg-[#101014]/85 text-white border-white/25'
                      }`}
                    >
                      <Flashlight className="w-3.5 h-3.5" />
                      <span>{cfg.flashlightOn ? 'ON' : 'OFF'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setBagTab('objects');
                      setShowInventoryBag(true);
                    }}
                    aria-label="Quick open bag"
                    className="pointer-events-auto h-10 px-3 bg-[#101014]/85 border border-[#D8BA73]/55 text-[10px] font-bold uppercase text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Briefcase className="w-3.5 h-3.5 text-[#D8BA73]" />
                    <span>Bag</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!hoveredTarget || busyAction}
                  onClick={() => interactTriggerRef.current()}
                  className={`pointer-events-auto min-w-[118px] h-12 sm:h-14 px-4 font-semibold text-xs uppercase tracking-wider border flex items-center justify-center gap-1.5 cursor-pointer ${
                    hoveredTarget
                      ? 'bg-[#8C1D2F] border-[#D8BA73] text-white shadow-lg'
                      : 'bg-[#101014]/75 border-white/20 text-white/60'
                  }`}
                >
                  <Hand className="w-4 h-4" />
                  <span>{hoveredTarget ? 'Interact' : 'Look'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Desktop Collapsible Controls Dock */}
          <div className={`${showTouchControls ? 'hidden' : 'hidden lg:flex'} absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex-col items-center`}>
            {showControlsDock ? (
              <div className="flex items-center gap-4 px-4 py-1.5 bg-[#101014]/94 border border-white/15 text-[11px] text-white/80">
                <span><strong className="text-[#D8BA73]">WASD</strong> Move</span>
                <span><strong className="text-[#D8BA73]">Mouse</strong> Look</span>
                <span><strong className="text-[#D8BA73]">E / Click</strong> Interact</span>
                {cfg.flashlightPowered && heldSet.has('tool_flashlight_powered') && (
                  <span><strong className="text-[#D8BA73]">F</strong> Flashlight</span>
                )}
                <span><strong className="text-[#D8BA73]">I</strong> Bag & Journal</span>
                <span><strong className="text-[#D8BA73]">ESC</strong> Pause</span>
                <button
                  type="button"
                  onClick={() => setShowControlsDock(false)}
                  aria-label="Collapse controls bar"
                  className="text-white/50 hover:text-white cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowControlsDock(true)}
                className="px-3 py-1 bg-[#101014]/90 border border-white/15 text-[10px] uppercase tracking-wider text-white/70 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <ChevronUp className="w-3 h-3" />
                <span>Controls</span>
              </button>
            )}
          </div>
        </>
      )}

      {/* ==================== ZOOMABLE DOCUMENT / BLUEPRINT / PHOTO INSPECTOR MODAL ==================== */}
      {activeDoc && (
        <div className="absolute inset-0 z-40 bg-black/88 flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-2xl bg-[#16151A] border border-[#F2D27C] p-5 sm:p-6 space-y-4 max-h-[92%] flex flex-col">
            <div className="flex items-start justify-between gap-3 border-b border-white/15 pb-3 shrink-0">
              <div className="flex items-center gap-2 text-[#F2D27C]">
                <FileText className="w-4 h-4" />
                <span className="text-xs uppercase tracking-[0.15em] font-semibold">
                  {activeDoc.docType.toUpperCase()} EVIDENCE · SAVED TO JOURNAL
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDocZoom(1);
                  setActiveDoc(null);
                }}
                className="p-1.5 border border-white/25 hover:border-white cursor-pointer"
                aria-label="Close document"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              <h3 className="font-display text-lg sm:text-xl font-semibold text-white">{activeDoc.title}</h3>
              <div className="flex items-center gap-1.5 bg-[#0F0E12] border border-white/20 p-1">
                <button
                  type="button"
                  onClick={() => setDocZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                  className="px-2.5 py-1 text-xs font-bold text-white hover:bg-white/10 cursor-pointer"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => setDocZoom(1)}
                  className="px-2 py-1 text-[11px] font-mono-tabular text-[#F2D27C] cursor-pointer"
                >
                  {Math.round(docZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setDocZoom((z) => Math.min(2.5, Number((z + 0.5).toFixed(1))))}
                  className="px-2.5 py-1 text-xs font-bold text-white hover:bg-white/10 cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <div className="overflow-auto flex-1 border border-white/15 bg-[#0B0B0E] p-3">
              <div
                style={{
                  transform: `scale(${docZoom})`,
                  transformOrigin: 'top left',
                  width: docZoom > 1 ? `${100 / docZoom}%` : '100%',
                }}
                className={`p-5 sm:p-6 border-2 space-y-3 transition-transform duration-150 ${
                  activeDoc.docType === 'blueprint'
                    ? 'bg-[#0C2947] text-[#F0F9FF] border-[#38BDF8]'
                    : activeDoc.docType === 'photo'
                      ? 'bg-[#1D1C21] text-[#F8FAFC] border-[#F2D27C]'
                      : 'bg-[#FBF5E6] text-[#1A1614] border-[#8C1D2F]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-current/25 pb-2">
                  <span className="font-serif font-bold text-base sm:text-lg tracking-wide">
                    {activeDoc.headline}
                  </span>
                  {activeDoc.badgeCode && (
                    <span className="px-2 py-0.5 text-xs font-mono-tabular font-bold border border-current">
                      {activeDoc.badgeCode}
                    </span>
                  )}
                </div>
                {activeDoc.docType === 'photo' && (
                  <div className="h-28 sm:h-36 w-full bg-[#11151B] border border-white/20 flex flex-col items-center justify-center p-3 text-center">
                    <div className="text-[11px] uppercase tracking-[0.22em] text-[#F2D27C] font-semibold">
                      ARCHIVED EVIDENCE PHOTOGRAPH
                    </div>
                    <div className="mt-1.5 text-sm sm:text-base font-mono font-bold text-white tracking-wider">
                      {activeDoc.headline}
                    </div>
                  </div>
                )}
                {activeDoc.bodyLines.map((line, i) => (
                  <p key={i} className="font-sans font-medium text-sm sm:text-base leading-relaxed">
                    {line}
                  </p>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs text-white/70">Use + / − above to zoom clearly on codes & details.</span>
              <button
                type="button"
                onClick={() => {
                  setDocZoom(1);
                  setActiveDoc(null);
                }}
                className="px-5 py-2.5 bg-[#F2D27C] text-black text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                Back to World
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 3D NPC INTERROGATION MODAL ==================== */}
      {activeNpc && (
        <div className="absolute inset-0 z-40 bg-black/82 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#16151A] border border-[#D8BA73] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-white/15 pb-3">
              <div className="flex items-center gap-2 text-[#D8BA73]">
                <MessageSquare className="w-4 h-4" />
                <span className="text-[11px] uppercase tracking-[0.16em] font-semibold">
                  WITNESS STATEMENT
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
            <div className="space-y-2 bg-[#101014] border border-white/10 p-4 text-xs sm:text-sm text-white/90 leading-relaxed">
              {activeNpc.dialogueLines.map((ln, idx) => (
                <p key={idx}>“{ln}”</p>
              ))}
            </div>
            <div className="p-3 bg-[#1E1418] border border-[#8C1D2F]/60 text-xs text-[#FCA5A5]">
              <strong>Investigator Note:</strong> {activeNpc.suspiciousNote}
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

      {/* ==================== TACTILE 3D MECHANISM CONSOLE MODAL ==================== */}
      {showMechanismModal && (() => {
        const isWrong = mechanismFeedback?.status === 'wrong';
        const isCorrect = mechanismFeedback?.status === 'correct';
        return (
          <div className="absolute inset-0 z-40 bg-black/82 flex items-center justify-center p-4 overflow-y-auto">
            <form
              onSubmit={handleSubmitMechanism}
              className={`w-full max-w-lg bg-[#16151A] border-2 p-6 space-y-4 transition-colors duration-200 ${
                isCorrect
                  ? 'border-emerald-400 shadow-[0_0_28px_rgba(16,185,129,0.28)]'
                  : isWrong
                    ? 'border-red-500/85 shadow-[0_0_24px_rgba(239,68,68,0.24)]'
                    : 'border-[#D8BA73]'
              }`}
            >
              <div className="flex items-start justify-between gap-3 border-b border-white/15 pb-3">
                <div
                  className={`flex items-center gap-2 transition-colors ${
                    isCorrect ? 'text-emerald-400' : isWrong ? 'text-red-400' : 'text-[#D8BA73]'
                  }`}
                >
                  {isCorrect ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span className="text-[11px] uppercase tracking-[0.16em] font-semibold">
                    {sceneCfg.mechanism.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={closeMechanismModal}
                  aria-label="Close puzzle lock"
                  className="p-1 border border-white/20 hover:border-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-white/85 leading-relaxed">{sceneCfg.mechanism.prompt}</p>

              {sceneCfg.mechanism.inputMode === 'suspect_verdict' && sceneCfg.mechanism.options ? (
                <div className="space-y-2">
                  <div className="text-[10px] uppercase tracking-wider text-white/60">
                    Indict the Suspect Based on Physical Receipts & Testimony
                  </div>
                  {sceneCfg.mechanism.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isCorrect}
                      onClick={() => {
                        mystery3dAudio.playDialClick();
                        setSelectedOptionId(opt.id);
                        setMechanismFeedback((prev) => (prev?.status === 'wrong' ? null : prev));
                      }}
                      className={`w-full text-left px-3.5 py-2.5 border text-xs transition-colors cursor-pointer disabled:opacity-70 ${
                        selectedOptionId === opt.id
                          ? 'border-[#D8BA73] bg-[#D8BA73]/18 text-white font-semibold'
                          : 'border-white/20 bg-[#101014] text-white/80 hover:border-white/50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              ) : sceneCfg.mechanism.inputMode === 'switch_pattern' ? (
                <div className="p-3.5 bg-[#101014] border border-white/15 space-y-2.5 text-xs text-white/85">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#D8BA73]">Conduit Relay Calibration</span>
                    <span className="font-mono-tabular text-[11px] text-white/70">
                      {(cfg.toggledSwitchIds || []).filter((id) => id.startsWith('sw_node_')).length} engaged
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {sceneCfg.switches
                      .filter((sw) => sw.id.startsWith('sw_node_'))
                      .map((sw) => {
                        const engaged = (cfg.toggledSwitchIds || []).includes(sw.id);
                        return (
                          <div
                            key={sw.id}
                            className={`px-2.5 py-2 border flex items-center justify-between ${
                              engaged
                                ? 'border-[#22C55E]/70 bg-[#22C55E]/15 text-[#86EFAC]'
                                : 'border-white/15 bg-[#18181F] text-white/65'
                            }`}
                          >
                            <span className="font-medium truncate">{sw.label}</span>
                            <span className="font-mono-tabular text-[10px] font-bold">
                              {engaged ? 'ON' : 'OFF'}
                            </span>
                          </div>
                        );
                      })}
                  </div>
                  <p className="text-white/70 text-[11px]">
                    Flip the exact 3 circuit levers/valves matching the schematics and keep the shorted relay OFF before pressing Unlock Sanctum.
                  </p>
                </div>
              ) : sceneCfg.mechanism.inputMode === 'code_digits' ? (
                <div
                  key={isWrong ? `shake_${mechanismFeedback?.ts}` : 'dials'}
                  className={`space-y-3 ${isWrong ? 'zenze-code-shake' : ''}`}
                >
                  <div className="text-[11px] uppercase tracking-wider text-[#D8BA73] font-semibold">
                    Turn Brass Vault Tumblers ({dialCount} Dials) or Type Code
                  </div>
                  <div
                    className={`flex items-center justify-center gap-2 sm:gap-3 py-2 bg-[#101014] border transition-colors ${
                      isCorrect
                        ? 'border-emerald-400/75'
                        : isWrong
                          ? 'border-red-500/75'
                          : 'border-white/15'
                    }`}
                  >
                    {dialDigits.map((digit, i) => (
                      <div key={i} className="flex flex-col items-center gap-1">
                        <button
                          type="button"
                          disabled={isCorrect}
                          onClick={() => setDialDigit(i, 1)}
                          className="w-10 h-7 bg-[#1F1D24] hover:bg-[#D8BA73] hover:text-black border border-white/20 text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          ▲
                        </button>
                        <div
                          className={`w-10 h-12 bg-[#09090B] border-2 flex items-center justify-center font-mono-tabular text-xl font-bold transition-colors ${
                            isCorrect
                              ? 'border-emerald-400 text-emerald-300'
                              : isWrong
                                ? 'border-red-500 text-red-300'
                                : 'border-[#D8BA73]/70 text-[#FCD34D]'
                          }`}
                        >
                          {digit}
                        </div>
                        <button
                          type="button"
                          disabled={isCorrect}
                          onClick={() => setDialDigit(i, -1)}
                          className="w-10 h-7 bg-[#1F1D24] hover:bg-[#D8BA73] hover:text-black border border-white/20 text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          ▼
                        </button>
                      </div>
                    ))}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={isCorrect}
                    value={mechanismInput}
                    onChange={(e) => {
                      setMechanismInput(e.target.value.replace(/\D/g, '').slice(0, dialCount));
                      setMechanismFeedback((prev) => (prev?.status === 'wrong' ? null : prev));
                    }}
                    placeholder={`Direct digits (${dialCount}) e.g. ${'0'.repeat(dialCount)}`}
                    className={`w-full px-3.5 py-2 bg-[#0D0D10] border text-white font-mono-tabular text-sm tracking-[0.22em] text-center focus:outline-none disabled:opacity-60 transition-colors ${
                      isCorrect
                        ? 'border-emerald-400'
                        : isWrong
                          ? 'border-red-500 focus:border-red-400'
                          : 'border-white/20 focus:border-[#D8BA73]'
                    }`}
                  />
                </div>
              ) : (
                <div
                  key={isWrong ? `shake_${mechanismFeedback?.ts}` : 'word'}
                  className={`space-y-2.5 ${isWrong ? 'zenze-code-shake' : ''}`}
                >
                  <label className="block text-[11px] uppercase tracking-wider text-[#D8BA73] font-semibold">
                    Enter Decoded Cryptex Passphrase
                  </label>
                  <input
                    type="text"
                    autoFocus
                    disabled={isCorrect}
                    value={mechanismInput}
                    onChange={(e) => {
                      setMechanismInput(e.target.value.toUpperCase());
                      setMechanismFeedback((prev) => (prev?.status === 'wrong' ? null : prev));
                    }}
                    placeholder="e.g. CIPHER"
                    className={`w-full px-3.5 py-2.5 bg-[#0D0D10] border text-white font-mono-tabular text-base tracking-[0.2em] uppercase focus:outline-none disabled:opacity-60 transition-colors ${
                      isCorrect
                        ? 'border-emerald-400'
                        : isWrong
                          ? 'border-red-500 focus:border-red-400'
                          : 'border-white/25 focus:border-[#D8BA73]'
                    }`}
                  />
                </div>
              )}

              {/* Inline Red Warning / Green Success Validation Indicator */}
              {mechanismFeedback && (
                <div
                  key={mechanismFeedback.ts}
                  role={isCorrect ? 'status' : 'alert'}
                  aria-live="assertive"
                  className={`px-3.5 py-2.5 border flex items-center gap-2.5 text-xs font-bold tracking-[0.1em] ${
                    isCorrect
                      ? 'bg-emerald-950/75 border-emerald-400 text-emerald-200 zenze-mission-sweep'
                      : 'bg-red-950/75 border-red-500/85 text-red-200'
                  }`}
                >
                  {isCorrect ? (
                    <CheckCircle2 className="zenze-tick-pop w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                  )}
                  <span>{mechanismFeedback.message}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    closeMechanismModal();
                    setShowHints(true);
                  }}
                  className="text-xs text-[#FCD34D] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  <span>Free Hint ({3 - hintsRevealed.length} left)</span>
                </button>

                {isCorrect ? (
                  <button
                    type="button"
                    onClick={closeMechanismModal}
                    className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold uppercase tracking-wider cursor-pointer"
                  >
                    Continue
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="px-5 py-2.5 bg-[#8C1D2F] hover:bg-[#a62238] text-white text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                  >
                    {busyAction ? 'Verifying...' : 'Unlock Sanctum'}
                  </button>
                )}
              </div>
            </form>
          </div>
        );
      })()}

      {/* ==================== CRYSTAL-CLEAR HINT & CLUE COMPARISON CENTER ==================== */}
      {showHints && (() => {
        const compareItems: Array<{ key: string; label: string; text: string }> = [
          ...hintsRevealed.map((t, idx) => ({
            key: `hint:${idx}`,
            label: `Hint #${idx + 1}`,
            text: t,
          })),
          ...inspectedDocsList
            .map((d) => ({
              key: `doc:${d.id}`,
              label: `Doc: ${d.title}`,
              text: `${d.headline}\n${d.bodyLines.join('\n')}`,
            })),
          ...journalEntries.map((j) => ({
            key: `j:${j.id}`,
            label: `Note: ${j.title}`,
            text: j.content,
          })),
        ];
        const selA = compareItems.find((x) => x.key === hintCmpA) || compareItems[0];
        const selB = compareItems.find((x) => x.key === hintCmpB) || compareItems[1] || compareItems[0];
        return (
          <div className="absolute inset-0 z-40 bg-black/86 flex items-center justify-center p-3 sm:p-5">
            <div className="w-full max-w-2xl bg-[#16151A] border border-[#F2D27C] p-5 sm:p-6 space-y-4 max-h-[90%] overflow-y-auto">
              <div className="flex items-start justify-between gap-2 border-b border-white/15 pb-3">
                <div>
                  <div className="flex items-center gap-2 text-[#FDE047]">
                    <Lightbulb className="w-4 h-4" />
                    <span className="text-xs uppercase tracking-[0.16em] font-bold">
                      Hints & Clue Comparison
                    </span>
                  </div>
                  <p className="text-[11px] text-white/75 mt-1">
                    Mission Guide shows <strong>what to do next</strong>. Hints explain <strong>how to solve the puzzle</strong>.
                  </p>
                </div>
                <button type="button" onClick={() => setShowHints(false)} className="cursor-pointer p-1 border border-white/20 hover:border-white shrink-0">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setHintTab('hints')}
                  className={`py-2 text-xs font-bold uppercase tracking-wider border cursor-pointer ${
                    hintTab === 'hints'
                      ? 'bg-[#F2D27C] text-black border-[#F2D27C]'
                      : 'bg-[#0F0E12] text-white/80 border-white/20'
                  }`}
                >
                  Progressive Hints ({hintsRevealed.length}/3)
                </button>
                <button
                  type="button"
                  onClick={() => setHintTab('compare')}
                  className={`py-2 text-xs font-bold uppercase tracking-wider border cursor-pointer ${
                    hintTab === 'compare'
                      ? 'bg-[#F2D27C] text-black border-[#F2D27C]'
                      : 'bg-[#0F0E12] text-white/80 border-white/20'
                  }`}
                >
                  Compare Clues ({compareItems.length})
                </button>
              </div>

              {hintTab === 'hints' ? (
                <div className="space-y-3">
                  {[0, 1, 2].map((idx) => {
                    const text = hintsRevealed[idx];
                    const codeTokens = text ? (text.match(/\b[A-Z0-9]{3,}\b/g) || []).filter((t) => /\d/.test(t) || t.length >= 5) : [];
                    return (
                      <div
                        key={idx}
                        className={`p-4 border text-sm sm:text-base leading-relaxed ${
                          text
                            ? 'border-[#F2D27C]/70 bg-[#221F19] text-white'
                            : 'border-white/15 bg-[#101014] text-white/55'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-[11px] font-mono-tabular uppercase tracking-wider font-bold text-[#F2D27C]">
                            Hint #{idx + 1} · {text ? 'Discovered (Reopen Anytime)' : 'Locked'}
                          </span>
                          {codeTokens.length > 0 && (
                            <span className="px-2 py-0.5 bg-[#F2D27C]/20 border border-[#F2D27C]/60 text-[#FDE047] font-mono-tabular text-xs font-bold">
                              {codeTokens.slice(0, 2).join(' · ')}
                            </span>
                          )}
                        </div>
                        <p>{text ? text : 'Click Reveal Next Hint below to unlock this clue.'}</p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-3">
                  {compareItems.length === 0 ? (
                    <div className="p-4 border border-white/15 bg-[#101014] text-sm text-white/75">
                      Unlock a hint or inspect a document first to compare clues side by side.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-2">
                        <select
                          value={selA?.key || ''}
                          onChange={(e) => setHintCmpA(e.target.value)}
                          className="w-full bg-[#0F0E12] border border-white/25 px-3 py-2 text-xs text-white"
                        >
                          {compareItems.map((it) => (
                            <option key={it.key} value={it.key}>
                              {it.label}
                            </option>
                          ))}
                        </select>
                        <div className="p-3.5 bg-[#1F1C18] border border-[#F2D27C]/50 text-sm text-white whitespace-pre-wrap leading-relaxed min-h-[120px]">
                          {selA?.text}
                        </div>
                      </div>
                      <div className="space-y-2">
                        <select
                          value={selB?.key || ''}
                          onChange={(e) => setHintCmpB(e.target.value)}
                          className="w-full bg-[#0F0E12] border border-white/25 px-3 py-2 text-xs text-white"
                        >
                          {compareItems.map((it) => (
                            <option key={it.key} value={it.key}>
                              {it.label}
                            </option>
                          ))}
                        </select>
                        <div className="p-3.5 bg-[#1F1C18] border border-[#F2D27C]/50 text-sm text-white whitespace-pre-wrap leading-relaxed min-h-[120px]">
                          {selB?.text}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {hintsRevealed.length < 3 ? (
                  <button
                    type="button"
                    disabled={hintBusy}
                    onClick={handleRevealHint}
                    className="px-4 py-2.5 bg-[#F2D27C] text-black text-xs font-bold uppercase tracking-wider cursor-pointer"
                  >
                    {hintBusy ? 'Revealing...' : `Reveal Hint ${nextHintIndex} / 3 (Free)`}
                  </button>
                ) : (
                  <span className="text-xs text-white/70">All 3 progressive hints unlocked & saved.</span>
                )}
                <button
                  type="button"
                  onClick={() => setShowHints(false)}
                  className="px-4 py-2.5 border border-white/25 text-xs font-semibold cursor-pointer"
                >
                  Back to 3D World
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ==================== PAUSE & QUALITY SETTINGS MODAL ==================== */}
      {paused && (
        <div className="absolute inset-0 z-40 bg-black/85 flex items-center justify-center p-4">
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
              <div><strong>Desktop:</strong> WASD Move · Mouse Look · E Interact · F Flashlight (when assembled) · I Bag & Journal · ESC Pause</div>
              <div><strong>Mobile:</strong> Left Stick Move · Drag Right Half Look · Tap Interact & Bag</div>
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
                onClick={() => {
                  setPaused(false);
                  requestExitLevel();
                }}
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

      {/* ==================== EXIT LEVEL CONFIRMATION MODAL ==================== */}
      {showExitConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="zenze-exit-confirm-title"
          className="absolute inset-0 z-50 bg-black/82 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-[#16151A] border border-[#D8BA73]/70 p-6 space-y-4 shadow-2xl">
            <div className="space-y-1.5">
              <div className="text-[10px] font-mono-tabular uppercase tracking-[0.18em] text-[#D8BA73]">
                {cfg.gameTitle} · Level {cfg.levelNumber}/50
              </div>
              <h2 id="zenze-exit-confirm-title" className="font-display text-2xl font-semibold text-white">
                Leave Active Mystery Level?
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
              Your timer will pause right here, and your current level, exact position, collected items &amp; keys, completed missions, and puzzle progress will be saved so you can resume later.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowExitConfirm(false)}
                className="px-4 py-2.5 bg-[#D8BA73] text-black text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                Stay &amp; Continue
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowExitConfirm(false);
                  void handleExitViewport();
                }}
                className="px-4 py-2.5 border border-[#8C1D2F] bg-[#8C1D2F]/20 hover:bg-[#8C1D2F] text-white text-xs font-semibold uppercase tracking-wider cursor-pointer"
              >
                Pause &amp; Exit Game
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CHAPTER VICTORY / EPILOGUE OVERLAY ==================== */}
      {endingBanner && (
        <div className="absolute inset-0 z-40 bg-black/85 flex items-center justify-center p-4">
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
                  onClick={() => {
                    if (
                      sessionProgress.completedCount >= sessionProgress.totalRequired &&
                      onAllLevelsComplete
                    ) {
                      setEndingBanner(null);
                      onAllLevelsComplete();
                      return;
                    }
                    handleExitViewport();
                  }}
                  className="px-5 py-2 bg-[#D8BA73] text-black text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  {completionActionLabel || 'Return to Dress Page'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
