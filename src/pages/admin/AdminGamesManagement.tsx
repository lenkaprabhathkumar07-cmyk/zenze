import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Edit3,
  Flame,
  Gamepad2,
  Layers,
  Play,
  Plus,
  Power,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import { GrandMeridianGame } from '../../components/grandMeridian/GrandMeridianGame';
import { SurvivalSprintGame } from '../../components/survivalSprint/SurvivalSprintGame';
import type { SSSessionData } from '../../components/survivalSprint/types';
import { Mystery3DViewport } from '../../components/mystery3d/Mystery3DViewport';
import { prewarmLevelPbrBitmaps } from '../../components/mystery3d/textures';
import { AdminSurvivalSprintPanel } from './AdminSurvivalSprintPanel';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import {
  AVAILABLE_GAME_ENGINES,
  GAME_LIBRARY_CATEGORIES,
  isSafeMediaUrl,
  type GameEngineKey,
  type GameLibraryRecord,
  type GameUsageDetails,
} from '../../shared/gameLibrary';
import type {
  MysteryMissionAdminOverview,
  MysteryMissionLevelAdminRecord,
} from '../../shared/mysteryMission';
import type {
  CustomerMysterySession,
  CustomerMysterySlotItem,
  Mystery3DSceneConfig,
} from '../../shared/types';

interface Props {
  token: string | null;
  onRefresh?: () => void | Promise<void>;
}

interface GenericGameProductOption {
  id: number;
  name: string;
  slug: string;
  imageUrl: string;
  sellingPrice: number;
  isPublished: boolean;
  isAssigned: boolean;
  assignedGameId: number | null;
  assignedGameTitle: string | null;
  tasksEnabled: boolean;
  unlockDiscountUnder2m: number;
}

interface GenericGameDetail {
  game: GameLibraryRecord;
  products: GenericGameProductOption[];
  stats: {
    totalRuns: number;
    completedRuns: number;
    activeRuns: number;
    abandonedOrExpiredRuns: number;
    rewardsUnlocked: number;
    totalDiscountAmount: number;
  };
}

const DIFFICULTY_STYLES: Record<string, string> = {
  EASY: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700/50',
  MEDIUM: 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-700/50',
  HARD: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700/50',
  'VERY HARD': 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-700/50',
  EXTREME: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-950/40 dark:text-red-300 dark:border-red-700/50',
};

const GRAND_MERIDIAN_STAGES = [
  {
    stage: 'STAGE 1',
    badge: 'CINEMATIC INTRO',
    title: 'Breaking News — Aerial Hotel Approach',
    description:
      'TV news broadcast over the night-time city as an aerial drone camera sweeps toward the Grand Meridian Hotel exterior.',
  },
  {
    stage: 'STAGE 2',
    badge: 'DEPLOYMENT',
    title: 'Security Arrival & Hero Introduction',
    description:
      'Emergency response perimeter with flashing vehicles, smoke atmosphere, and the hero stepping forward ("I will handle this"). Skippable anytime.',
  },
  {
    stage: 'STAGE 3',
    badge: 'COMBAT MISSION',
    title: 'Clear the Hotel — 10 Cover-Using Hostiles',
    description:
      'Full third-person over-the-shoulder 3D action inside the damaged luxury hotel lobby and rooms. Start with 500 HP and 10 rounds; collect +10 ammo crate drops while dodging enemy fire.',
  },
  {
    stage: 'STAGE 4',
    badge: 'VICTORY',
    title: 'Mission Cleared & Reward Unlock',
    description:
      'Defeat all 10 hostiles before the 7:00 timer ends with health remaining to complete the mission and unlock eligible cart discounts.',
  },
] as const;

function warmSlot(slot: CustomerMysterySlotItem | undefined): void {
  if (!slot) return;
  const scene3d = slot.publicConfig?.scene3d as Mystery3DSceneConfig | undefined;
  if (!scene3d?.theme) return;
  try {
    prewarmLevelPbrBitmaps({
      floorPattern: scene3d.theme.floorPattern,
      floorHex: scene3d.theme.floorHex,
      wallHex: scene3d.theme.wallHex,
      accentHex: scene3d.theme.accentHex,
      biome: scene3d.biome,
      targetSize: 512,
    });
  } catch {
    // ignore prewarm failure
  }
}

export function AdminGamesManagement({ token, onRefresh }: Props) {
  const [libraryGames, setLibraryGames] = useState<GameLibraryRecord[]>([]);
  const [overview, setOverview] = useState<MysteryMissionAdminOverview | null>(null);
  const [selectedView, setSelectedView] = useState<'overview' | 'mystery_mission' | number>('overview');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // ==================== ZENZE MYSTERY MISSION STATE ====================
  const [mmTitle, setMmTitle] = useState('');
  const [mmCover, setMmCover] = useState('');
  const [mmDesc, setMmDesc] = useState('');
  const [mmStatus, setMmStatus] = useState<'published' | 'draft'>('published');
  const [savingMm, setSavingMm] = useState(false);
  const [uploadingMmCover, setUploadingMmCover] = useState(false);
  const [mmUploadState, setMmUploadState] = useState<UploadProgressState | null>(null);

  const [editingLevelNum, setEditingLevelNum] = useState<number | null>(null);
  const [levelForm, setLevelForm] = useState({
    title: '',
    description: '',
    storyIntro: '',
    storyOutro: '',
    hint1: '',
    hint2: '',
    hint3: '',
  });
  const [savingLevel, setSavingLevel] = useState(false);
  const [expandedLocationsLvl, setExpandedLocationsLvl] = useState<number | null>(null);

  const [mmProductSearch, setMmProductSearch] = useState('');
  const [mmSelectedProductIds, setMmSelectedProductIds] = useState<number[]>([]);
  const [savingMmAssignments, setSavingMmAssignments] = useState(false);

  // Isolated Admin 3D Mystery Mission playtest state
  const [ptLoading, setPtLoading] = useState(false);
  const [ptSessionKey, setPtSessionKey] = useState<string | null>(null);
  const [ptSession, setPtSession] = useState<CustomerMysterySession | null>(null);
  const [ptSlotIndex, setPtSlotIndex] = useState<number | null>(null);

  // ==================== GENERIC / GRAND MERIDIAN GAME STATE ====================
  const [genericDetail, setGenericDetail] = useState<GenericGameDetail | null>(null);
  const [loadingGeneric, setLoadingGeneric] = useState(false);
  const [gmTitle, setGmTitle] = useState('');
  const [gmCover, setGmCover] = useState('');
  const [gmDesc, setGmDesc] = useState('');
  const [gmCategory, setGmCategory] = useState<string>(GAME_LIBRARY_CATEGORIES[1]);
  const [gmStatus, setGmStatus] = useState<'published' | 'draft'>('published');
  const [savingGm, setSavingGm] = useState(false);
  const [uploadingGmCover, setUploadingGmCover] = useState(false);
  const [gmUploadState, setGmUploadState] = useState<UploadProgressState | null>(null);

  const [gmProductSearch, setGmProductSearch] = useState('');
  const [gmSelectedProductIds, setGmSelectedProductIds] = useState<number[]>([]);
  const [savingGmAssignments, setSavingGmAssignments] = useState(false);

  // Isolated Admin Grand Meridian 3D test play overlay
  const [gmTestOpen, setGmTestOpen] = useState(false);

  // Isolated Admin Survival Sprint 3D test play overlay
  const [ssTestSession, setSsTestSession] = useState<SSSessionData | null>(null);

  // ==================== CREATE / DELETE / QUICK TOGGLE STATE ====================
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newGameTitle, setNewGameTitle] = useState('');
  const [newGameCover, setNewGameCover] = useState('');
  const [newGameDesc, setNewGameDesc] = useState('');
  const [newGameCategory, setNewGameCategory] = useState<string>(GAME_LIBRARY_CATEGORIES[0]);
  const [newGameEngineKey, setNewGameEngineKey] = useState<GameEngineKey>('mystery_mission');
  const [newGameEngineRef, setNewGameEngineRef] = useState('1');
  const [newGameStatus, setNewGameStatus] = useState<'draft' | 'published'>('published');
  const [creatingGame, setCreatingGame] = useState(false);
  const [uploadingNewCover, setUploadingNewCover] = useState(false);
  const [newCoverUploadState, setNewCoverUploadState] = useState<UploadProgressState | null>(null);
  const [togglingGameId, setTogglingGameId] = useState<number | null>(null);
  const [deleteUsage, setDeleteUsage] = useState<GameUsageDetails | null>(null);
  const [deletingGame, setDeletingGame] = useState(false);

  const hydrateMmForms = useCallback((data: MysteryMissionAdminOverview) => {
    setMmTitle(data.game.title);
    setMmCover(data.game.coverImageUrl);
    setMmDesc(data.game.description);
    setMmStatus(data.game.status);
    setMmSelectedProductIds(data.products.filter((p) => p.isAssigned).map((p) => p.id));
  }, []);

  const hydrateGmForms = useCallback((data: GenericGameDetail) => {
    setGmTitle(data.game.title);
    setGmCover(data.game.coverImageUrl);
    setGmDesc(data.game.description);
    setGmCategory(data.game.category || GAME_LIBRARY_CATEGORIES[1]);
    setGmStatus(data.game.status);
    setGmSelectedProductIds(data.products.filter((p) => p.isAssigned).map((p) => p.id));
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [libRes, mmRes] = await Promise.all([
        apiRequest<{ games: GameLibraryRecord[] }>('/api/admin/game-library', {
          token: token || undefined,
        }),
        apiRequest<MysteryMissionAdminOverview>('/api/admin/mystery-mission', {
          token: token || undefined,
        }).catch(() => null),
      ]);
      setLibraryGames(libRes.games || []);
      if (mmRes) {
        setOverview(mmRes);
        hydrateMmForms(mmRes);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Game Management.');
    } finally {
      setLoading(false);
    }
  }, [token, hydrateMmForms]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openGenericGame = useCallback(
    async (gameId: number) => {
      setError(null);
      setFeedback(null);
      setLoadingGeneric(true);
      setSelectedView(gameId);
      setGmProductSearch('');
      setGmUploadState(null);
      try {
        const detail = await apiRequest<GenericGameDetail>(
          `/api/admin/game-library/${gameId}/detail`,
          { token: token || undefined }
        );
        setGenericDetail(detail);
        hydrateGmForms(detail);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load game details.');
        setSelectedView('overview');
      } finally {
        setLoadingGeneric(false);
      }
    },
    [token, hydrateGmForms]
  );

  const openMysteryMission = useCallback(async () => {
    setError(null);
    setFeedback(null);
    setSelectedView('mystery_mission');
    try {
      const data = await apiRequest<MysteryMissionAdminOverview>('/api/admin/mystery-mission', {
        token: token || undefined,
      });
      setOverview(data);
      hydrateMmForms(data);
    } catch {
      // keep existing overview
    }
  }, [token, hydrateMmForms]);

  const handleBackToOverview = useCallback(() => {
    setSelectedView('overview');
    setFeedback(null);
    setError(null);
    void loadAll();
  }, [loadAll]);

  const handleCoverUpload = async (file: File, target: 'mm' | 'gm' | 'new') => {
    if (target === 'mm') setUploadingMmCover(true);
    else if (target === 'gm') setUploadingGmCover(true);
    else setUploadingNewCover(true);
    setError(null);
    try {
      const res = await uploadMediaFile({
        file,
        token: token || '',
        endpoint: '/api/admin/upload-image',
        purpose: 'admin_media',
        allowedKind: 'image_or_video',
        onProgress: (state) => {
          if (target === 'mm') setMmUploadState(state);
          else if (target === 'gm') setGmUploadState(state);
          else setNewCoverUploadState(state);
        },
      });
      if (target === 'mm') setMmCover(res.url);
      else if (target === 'gm') setGmCover(res.url);
      else setNewGameCover(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cover image upload failed.');
    } finally {
      if (target === 'mm') setUploadingMmCover(false);
      else if (target === 'gm') setUploadingGmCover(false);
      else setUploadingNewCover(false);
    }
  };

  const handleQuickToggleStatus = async (libGame: GameLibraryRecord) => {
    const nextStatus = libGame.status === 'published' ? 'draft' : 'published';
    setTogglingGameId(libGame.id);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/game-library/${libGame.id}`, {
        method: 'PUT',
        token: token || undefined,
        body: { status: nextStatus },
      });
      setFeedback(
        `${libGame.title} is now ${nextStatus === 'published' ? 'Active (available in ZENZE UNLOCK rotation)' : 'Inactive (excluded from ZENZE UNLOCK)'}.`
      );
      await loadAll();
      if (onRefresh) await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update game status.');
    } finally {
      setTogglingGameId(null);
    }
  };

  const handleCreateNewGame = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (newGameTitle.trim().length < 2) {
      setError('Game title must be at least 2 characters.');
      return;
    }
    if (newGameCover.trim() && !isSafeMediaUrl(newGameCover)) {
      setError('Cover image must be an uploaded path or valid http/https URL.');
      return;
    }
    setCreatingGame(true);
    try {
      const res = await apiRequest<{ game: GameLibraryRecord }>('/api/admin/game-library', {
        method: 'POST',
        token: token || undefined,
        body: {
          title: newGameTitle.trim(),
          coverImageUrl: newGameCover.trim(),
          description: newGameDesc.trim(),
          category: newGameCategory,
          engineKey: newGameEngineKey,
          engineRef: newGameEngineKey === 'mystery_world' ? newGameEngineRef : '',
          status: newGameStatus,
        },
      });
      setCreateModalOpen(false);
      setNewGameTitle('');
      setNewGameCover('');
      setNewGameDesc('');
      setNewGameEngineKey('mystery_mission');
      setNewGameEngineRef('1');
      setNewGameStatus('published');
      setNewCoverUploadState(null);
      setFeedback(`Created game "${res.game.title}".`);
      await loadAll();
      if (onRefresh) await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create game.');
    } finally {
      setCreatingGame(false);
    }
  };

  const handleRequestDeleteGame = async (gameId: number) => {
    setError(null);
    try {
      const usage = await apiRequest<GameUsageDetails>(
        `/api/admin/game-library/${gameId}/usage`,
        { token: token || undefined }
      );
      setDeleteUsage(usage);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check game usage.');
    }
  };

  const handleConfirmDeleteGame = async () => {
    if (!deleteUsage) return;
    setDeletingGame(true);
    setError(null);
    try {
      await apiRequest(`/api/admin/game-library/${deleteUsage.gameId}?confirmed=true`, {
        method: 'DELETE',
        token: token || undefined,
      });
      setFeedback(`Deleted game "${deleteUsage.title}".`);
      setDeleteUsage(null);
      setSelectedView('overview');
      await loadAll();
      if (onRefresh) await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete game.');
    } finally {
      setDeletingGame(false);
    }
  };

  // ==================== ZENZE MYSTERY MISSION HANDLERS ====================
  const handleSaveMmDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (mmTitle.trim().length < 2) {
      setError('Game name must be at least 2 characters.');
      return;
    }
    if (mmCover.trim() && !isSafeMediaUrl(mmCover)) {
      setError('Cover image must be an uploaded path or valid http/https URL.');
      return;
    }
    setSavingMm(true);
    try {
      const updated = await apiRequest<MysteryMissionAdminOverview>('/api/admin/mystery-mission', {
        method: 'PUT',
        token: token || undefined,
        body: {
          title: mmTitle.trim(),
          coverImageUrl: mmCover.trim(),
          description: mmDesc.trim(),
          status: mmStatus,
        },
      });
      setOverview(updated);
      hydrateMmForms(updated);
      setFeedback('Saved game settings.');
      void loadAll();
      if (onRefresh) await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save game settings.');
    } finally {
      setSavingMm(false);
    }
  };

  const openLevelEditor = (lvl: MysteryMissionLevelAdminRecord) => {
    setEditingLevelNum(lvl.levelNumber);
    setLevelForm({
      title: lvl.title,
      description: lvl.description,
      storyIntro: lvl.storyIntro,
      storyOutro: lvl.storyOutro,
      hint1: lvl.hints[0] || '',
      hint2: lvl.hints[1] || '',
      hint3: lvl.hints[2] || '',
    });
  };

  const handleSaveLevel = async (levelNumber: number) => {
    setError(null);
    setFeedback(null);
    if (levelForm.title.trim().length < 2) {
      setError('Level name must be at least 2 characters.');
      return;
    }
    setSavingLevel(true);
    try {
      const hints = [levelForm.hint1, levelForm.hint2, levelForm.hint3]
        .map((h) => h.trim())
        .filter(Boolean);
      const res = await apiRequest<{ level: MysteryMissionLevelAdminRecord }>(
        `/api/admin/mystery-mission/levels/${levelNumber}`,
        {
          method: 'PUT',
          token: token || undefined,
          body: {
            title: levelForm.title.trim(),
            description: levelForm.description.trim(),
            storyIntro: levelForm.storyIntro.trim(),
            storyOutro: levelForm.storyOutro.trim(),
            hints,
          },
        }
      );
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              levels: prev.levels.map((l) => (l.levelNumber === levelNumber ? res.level : l)),
            }
          : prev
      );
      setEditingLevelNum(null);
      setFeedback(`Updated Level ${levelNumber} (${res.level.difficultyLabel}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update level.');
    } finally {
      setSavingLevel(false);
    }
  };

  const handleLaunchPlaytest = async (targetSlot: number) => {
    setError(null);
    setPtLoading(true);
    try {
      let sess = ptSession;
      let sKey = ptSessionKey;
      if (!sess || !sKey) {
        const res = await apiRequest<{ sessionKey: string; session: CustomerMysterySession }>(
          '/api/admin/mystery-mission/playtest/session',
          { method: 'POST', token: token || undefined }
        );
        sKey = res.sessionKey;
        sess = res.session;
        setPtSessionKey(sKey);
        setPtSession(sess);
      }
      const chosenSlot = sess.slots.find((s) => s.slotIndex === targetSlot) || sess.slots[0];
      if (chosenSlot) {
        warmSlot(chosenSlot);
        setPtSlotIndex(chosenSlot.slotIndex);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch 3D test play.');
    } finally {
      setPtLoading(false);
    }
  };

  const handleSaveMmAssignments = async () => {
    setError(null);
    setFeedback(null);
    setSavingMmAssignments(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        assignedProductIds: number[];
        overview: MysteryMissionAdminOverview;
      }>('/api/admin/mystery-mission/assignments', {
        method: 'PUT',
        token: token || undefined,
        body: { productIds: mmSelectedProductIds },
      });
      setOverview(res.overview);
      hydrateMmForms(res.overview);
      setFeedback(
        `Saved product assignments (${res.assignedProductIds.length} product${res.assignedProductIds.length === 1 ? '' : 's'} assigned to ${res.overview.game.title}).`
      );
      if (onRefresh) await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product assignments.');
    } finally {
      setSavingMmAssignments(false);
    }
  };

  // ==================== GRAND MERIDIAN / GENERIC GAME HANDLERS ====================
  const handleSaveGmDetails = async (e: React.FormEvent) => {
    if (!genericDetail) return;
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (gmTitle.trim().length < 2) {
      setError('Game name must be at least 2 characters.');
      return;
    }
    if (gmCover.trim() && !isSafeMediaUrl(gmCover)) {
      setError('Cover image must be an uploaded path or valid http/https URL.');
      return;
    }
    setSavingGm(true);
    try {
      await apiRequest(`/api/admin/game-library/${genericDetail.game.id}`, {
        method: 'PUT',
        token: token || undefined,
        body: {
          title: gmTitle.trim(),
          coverImageUrl: gmCover.trim(),
          description: gmDesc.trim(),
          category: gmCategory,
          status: gmStatus,
        },
      });
      const fresh = await apiRequest<GenericGameDetail>(
        `/api/admin/game-library/${genericDetail.game.id}/detail`,
        { token: token || undefined }
      );
      setGenericDetail(fresh);
      hydrateGmForms(fresh);
      setFeedback(`Saved "${fresh.game.title}" settings.`);
      if (onRefresh) await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save game settings.');
    } finally {
      setSavingGm(false);
    }
  };

  const handleSaveGmAssignments = async () => {
    if (!genericDetail) return;
    setError(null);
    setFeedback(null);
    setSavingGmAssignments(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        assignedProductIds: number[];
        detail: GenericGameDetail;
      }>(`/api/admin/game-library/${genericDetail.game.id}/assignments`, {
        method: 'PUT',
        token: token || undefined,
        body: { productIds: gmSelectedProductIds },
      });
      setGenericDetail(res.detail);
      hydrateGmForms(res.detail);
      setFeedback(
        `Saved product assignments (${res.assignedProductIds.length} product${res.assignedProductIds.length === 1 ? '' : 's'} assigned to ${res.detail.game.title}).`
      );
      if (onRefresh) await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product assignments.');
    } finally {
      setSavingGmAssignments(false);
    }
  };

  // ==================== DERIVED FILTERS ====================
  const mmFilteredProducts = useMemo(() => {
    const all = overview?.products || [];
    const q = mmProductSearch.trim().toLowerCase();
    if (!q) return all;
    return all.filter((p) => `${p.name} ${p.slug}`.toLowerCase().includes(q));
  }, [overview?.products, mmProductSearch]);

  const mmSelectedObjects = useMemo(() => {
    const byId = new Map((overview?.products || []).map((p) => [p.id, p]));
    return mmSelectedProductIds
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [overview?.products, mmSelectedProductIds]);

  const mmSavedSet = useMemo(
    () => new Set((overview?.products || []).filter((p) => p.isAssigned).map((p) => p.id)),
    [overview?.products]
  );

  const mmDirty = useMemo(() => {
    if (mmSelectedProductIds.length !== mmSavedSet.size) return true;
    return mmSelectedProductIds.some((id) => !mmSavedSet.has(id));
  }, [mmSelectedProductIds, mmSavedSet]);

  const gmFilteredProducts = useMemo(() => {
    const all = genericDetail?.products || [];
    const q = gmProductSearch.trim().toLowerCase();
    if (!q) return all;
    return all.filter((p) => `${p.name} ${p.slug}`.toLowerCase().includes(q));
  }, [genericDetail?.products, gmProductSearch]);

  const gmSelectedObjects = useMemo(() => {
    const byId = new Map((genericDetail?.products || []).map((p) => [p.id, p]));
    return gmSelectedProductIds
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [genericDetail?.products, gmSelectedProductIds]);

  const gmSavedSet = useMemo(
    () => new Set((genericDetail?.products || []).filter((p) => p.isAssigned).map((p) => p.id)),
    [genericDetail?.products]
  );

  const gmDirty = useMemo(() => {
    if (gmSelectedProductIds.length !== gmSavedSet.size) return true;
    return gmSelectedProductIds.some((id) => !gmSavedSet.has(id));
  }, [gmSelectedProductIds, gmSavedSet]);

  const activePtSlot =
    ptSession && ptSlotIndex !== null
      ? ptSession.slots.find((s) => s.slotIndex === ptSlotIndex) || null
      : null;

  if (loading && libraryGames.length === 0) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-64 rounded-lg bg-[#E8E4DC]/60 dark:bg-[#1E1E24] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="h-72 rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#16161A] animate-pulse" />
          <div className="h-72 rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#16161A] animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Feedback & Error Alerts */}
      {feedback && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-emerald-600/35 bg-emerald-50 dark:bg-emerald-950/30 text-xs sm:text-sm text-emerald-800 dark:text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-red-600/35 bg-red-50 dark:bg-red-950/30 text-xs sm:text-sm text-red-800 dark:text-red-300">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ==================== OVERVIEW: ALL INTEGRATED GAMES ==================== */}
      {selectedView === 'overview' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <Gamepad2 className="w-5 h-5 text-[#8C1D2F] dark:text-[#E06D7E]" />
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-wide text-[#141413] dark:text-[#F5F3EE]">
                  Game Management
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97] mt-1">
                Manage all ZENZE 3D games in one place. Every Active game automatically joins the fair random rotation for ZENZE UNLOCK in the customer&apos;s Cart.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setCreateModalOpen(true);
              }}
              data-testid="add-new-game-btn"
              className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F6B4E] hover:bg-[#0B543D] text-white text-xs font-bold uppercase tracking-[0.14em] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add New Game
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {libraryGames.map((libGame) => {
              const isMission = libGame.engineKey === 'mystery_mission';
              const isGrand = libGame.engineKey === 'grand_meridian';
              const isSurvival = libGame.engineKey === 'survival_sprint';
              const cardStats = isMission && overview
                ? {
                    runs: overview.stats.totalRuns,
                    rewards: overview.stats.rewardsUnlocked,
                    discount: overview.stats.totalDiscountAmount,
                  }
                : null;

              return (
                <button
                  key={libGame.id}
                  type="button"
                  onClick={() => {
                    if (isMission) void openMysteryMission();
                    else void openGenericGame(libGame.id);
                  }}
                  data-testid={`game-card-${libGame.slug}`}
                  className="text-left group flex flex-col rounded-2xl border border-[#C6A769]/60 hover:border-[#8C1D2F] dark:hover:border-[#E2C98A] bg-white dark:bg-[#16161A] overflow-hidden shadow-sm hover:shadow-lg transition-all cursor-pointer"
                >
                  <div className="relative h-48 bg-[#0B0B0D] overflow-hidden">
                    {libGame.coverImageUrl ? (
                      <SmartImage
                        src={libGame.coverImageUrl}
                        alt={libGame.title}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#D8BA73]">
                        {isSurvival ? (
                          <Flame className="w-11 h-11 text-amber-400" />
                        ) : isGrand ? (
                          <Crosshair className="w-11 h-11" />
                        ) : (
                          <Gamepad2 className="w-11 h-11" />
                        )}
                        <span className="text-[11px] uppercase tracking-[0.2em] font-semibold">
                          {isSurvival ? '3D Hardcore Survival' : isGrand ? '3D Action Survival' : '3D Mission'}
                        </span>
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                    <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded ${
                            libGame.status === 'published'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-[#2B2B31] text-[#E5E2DB]'
                          }`}
                        >
                          {libGame.status === 'published' ? 'Active' : 'Inactive'}
                        </span>
                        <span className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded bg-[#0B0B0D]/85 text-[#D8BA73] border border-[#C6A769]/60">
                          {isSurvival ? '50 Levels · 1 Life · 7:00' : isMission ? '5 Levels' : isGrand ? '4 Stages · 10 Hostiles' : libGame.category}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={togglingGameId === libGame.id}
                        data-testid={`toggle-game-status-${libGame.slug}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleQuickToggleStatus(libGame);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-black/75 hover:bg-black text-white border border-white/25 text-[10px] font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                      >
                        <Power className="w-3 h-3" />
                        {libGame.status === 'published' ? 'Unpublish' : 'Publish'}
                      </button>
                    </div>
                    <div className="absolute bottom-3.5 left-4 right-4 text-white flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#D8BA73]">
                          {libGame.category}
                        </p>
                        <h3 className="font-display text-xl font-semibold tracking-wide truncate mt-0.5">
                          {libGame.title}
                        </h3>
                      </div>
                      <span className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#8C1D2F] text-white text-[10px] font-bold uppercase tracking-wider group-hover:bg-[#701625] transition-colors">
                        Manage
                        <Play className="w-3 h-3 fill-current" />
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <p className="text-xs sm:text-sm text-[#57544F] dark:text-[#B5B0A8] line-clamp-2 leading-relaxed">
                        {libGame.description}
                      </p>

                      {isMission && overview ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {overview.levels.map((lvl, idx) => (
                            <React.Fragment key={lvl.levelNumber}>
                              <span
                                className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border ${
                                  DIFFICULTY_STYLES[lvl.difficultyLabel] || DIFFICULTY_STYLES.EASY
                                }`}
                              >
                                L{lvl.levelNumber} · {lvl.difficultyLabel}
                              </span>
                              {idx < overview.levels.length - 1 && (
                                <span className="text-[#8E8980] text-xs">→</span>
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      ) : isGrand ? (
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
                          <span className="px-2 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/35 dark:text-amber-300 dark:border-amber-700/50">
                            Cinematic Intro
                          </span>
                          <span className="text-[#8E8980]">→</span>
                          <span className="px-2 py-0.5 rounded border border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950/35 dark:text-sky-300 dark:border-sky-700/50">
                            Third-Person 3D
                          </span>
                          <span className="text-[#8E8980]">→</span>
                          <span className="px-2 py-0.5 rounded border border-red-300 bg-red-50 text-red-800 dark:bg-red-950/35 dark:text-red-300 dark:border-red-700/50">
                            10 Hostiles · 500 HP
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <div className="grid grid-cols-3 gap-3 pt-4 border-t border-[#F0EDE6] dark:border-[#24242B]">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                          Assigned
                        </p>
                        <p className="font-mono-tabular text-base font-bold text-[#141413] dark:text-[#F5F3EE]">
                          {libGame.assignedProductCount} {libGame.assignedProductCount === 1 ? 'product' : 'products'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                          Active Runs
                        </p>
                        <p className="font-mono-tabular text-base font-bold text-[#141413] dark:text-[#F5F3EE]">
                          {libGame.activeRunCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                          {cardStats ? 'Rewards' : 'Launch'}
                        </p>
                        <p className="font-mono-tabular text-base font-bold text-emerald-700 dark:text-emerald-400">
                          {cardStats ? cardStats.rewards : 'Cart Only'}
                        </p>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== DETAIL: ZENZE MYSTERY MISSION ==================== */}
      {selectedView === 'mystery_mission' && overview && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
            <div className="space-y-1">
              <button
                type="button"
                onClick={handleBackToOverview}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B6862] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Game Management
              </button>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-wide text-[#141413] dark:text-[#F5F3EE]">
                  {overview.game.title}
                </h2>
                <span
                  className={`px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded ${
                    overview.game.status === 'published'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#2B2B31] text-[#E5E2DB]'
                  }`}
                >
                  {overview.game.status === 'published' ? 'Active' : 'Inactive'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLaunchPlaytest(1)}
              disabled={ptLoading}
              data-testid="admin-play-full-game-btn"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#8C1D2F] hover:bg-[#701625] text-white border border-[#C6A769]/60 text-xs font-bold uppercase tracking-[0.14em] transition-colors disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Play className="w-4 h-4 fill-current" />
              {ptLoading ? 'Launching 3D...' : 'Play Full Game (Test)'}
            </button>
          </div>

          <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/25 text-xs text-amber-900 dark:text-amber-200">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Admin Playtest Isolation:</strong> Playing any level here runs the real 3D engine in an isolated test session. It never consumes customer daily attempts and never generates customer rewards or discounts.
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Active Status', value: overview.game.status === 'published' ? 'Active' : 'Inactive' },
              { label: 'Assigned Products', value: String(overview.game.assignedProductCount) },
              { label: 'Completed Runs', value: String(overview.stats.completedRuns) },
              { label: 'Active Runs', value: String(overview.stats.activeRuns) },
              { label: 'Legacy Completions', value: String(overview.stats.historicalLevelCompletions) },
              { label: 'Worlds Combined', value: String(overview.stats.archivedLegacyGamesCount || 50) },
            ].map((item) => (
              <div
                key={item.label}
                className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
              >
                <p className="text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                  {item.label}
                </p>
                <p className="font-mono-tabular text-base font-bold text-[#141413] dark:text-[#F5F3EE] mt-0.5">
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => void handleSaveMmDetails(e)}
            className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Game Details
              </h3>
              <button
                type="submit"
                disabled={savingMm || uploadingMmCover}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingMm ? 'Saving...' : 'Save Game Details'}
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-4 space-y-2.5">
                <span className="text-xs font-semibold block">Cover Image</span>
                <div className="h-40 rounded-xl border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#0B0B0D] overflow-hidden flex items-center justify-center">
                  {mmCover ? (
                    <SmartImage src={mmCover} alt={mmTitle} className="w-full h-full object-cover" />
                  ) : (
                    <Gamepad2 className="w-10 h-10 text-[#D8BA73]/60" />
                  )}
                </div>
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] text-xs font-semibold hover:border-[#C6A769] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingMmCover ? 'Uploading...' : 'Upload New Cover'}</span>
                  <input
                    type="file"
                    accept={ALLOWED_MEDIA_ACCEPT}
                    className="hidden"
                    disabled={uploadingMmCover}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleCoverUpload(f, 'mm');
                      e.target.value = '';
                    }}
                  />
                </label>
                <input
                  type="text"
                  value={mmCover}
                  onChange={(e) => setMmCover(e.target.value)}
                  placeholder="/challenge-art/... or https://..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                />
                {mmUploadState && <UploadStatusIndicator state={mmUploadState} />}
              </div>

              <div className="lg:col-span-8 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="sm:col-span-2 block space-y-1">
                    <span className="text-xs font-semibold">Game Name *</span>
                    <input
                      type="text"
                      required
                      value={mmTitle}
                      onChange={(e) => setMmTitle(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold">Status</span>
                    <select
                      value={mmStatus}
                      onChange={(e) => setMmStatus(e.target.value as 'published' | 'draft')}
                      className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                    >
                      <option value="published">Active (Shown for assigned products)</option>
                      <option value="draft">Inactive (Hidden from Cart)</option>
                    </select>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Game Description</span>
                  <textarea
                    rows={4}
                    value={mmDesc}
                    onChange={(e) => setMmDesc(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                  />
                </label>
              </div>
            </div>
          </form>

          {/* 5 Playable Levels */}
          <div className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#C6A769]" />
                <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  5 Playable Levels (Continuous Mystery Story)
                </h3>
              </div>
              <span className="text-[11px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                EASY → MEDIUM → HARD → VERY HARD → EXTREME
              </span>
            </div>

            <div className="space-y-3">
              {overview.levels.map((lvl) => {
                const isEditing = editingLevelNum === lvl.levelNumber;
                const showLocations = expandedLocationsLvl === lvl.levelNumber;
                return (
                  <div
                    key={lvl.levelNumber}
                    className="rounded-xl border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#121216] p-4 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular text-xs font-bold text-[#8C1D2F] dark:text-[#E06D7E]">
                            LEVEL {lvl.levelNumber}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border ${
                              DIFFICULTY_STYLES[lvl.difficultyLabel] || DIFFICULTY_STYLES.EASY
                            }`}
                          >
                            {lvl.difficultyLabel}
                          </span>
                          <h4 className="text-sm sm:text-base font-semibold text-[#141413] dark:text-[#F5F3EE]">
                            {lvl.title}
                          </h4>
                        </div>
                        <p className="text-xs text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                          {lvl.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => (isEditing ? setEditingLevelNum(null) : openLevelEditor(lvl))}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] bg-white dark:bg-[#1A1A20] text-xs font-semibold hover:border-[#C6A769] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          {isEditing ? 'Close' : 'Edit Level'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleLaunchPlaytest(lvl.levelNumber)}
                          disabled={ptLoading}
                          data-testid={`admin-play-level-${lvl.levelNumber}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B0B0D] text-[#D8BA73] border border-[#C6A769]/60 text-xs font-bold hover:bg-[#1C1A16] disabled:opacity-50 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Play L{lvl.levelNumber}
                        </button>
                      </div>
                    </div>

                    <div>
                      <button
                        type="button"
                        onClick={() => setExpandedLocationsLvl(showLocations ? null : lvl.levelNumber)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B6862] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3 text-[#C6A769]" />
                        <span>Combines {lvl.inspiredByLocations.length} legacy worlds</span>
                        {showLocations ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                      {showLocations && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {lvl.inspiredByLocations.map((loc) => (
                            <span
                              key={loc}
                              className="px-2 py-0.5 text-[10px] rounded bg-white dark:bg-[#1A1A20] border border-[#E8E4DC] dark:border-[#2E2E36] text-[#3F3D39] dark:text-[#D5D1C8]"
                            >
                              {loc}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {isEditing && (
                      <div className="pt-3 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-3">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold">Level Name *</span>
                          <input
                            type="text"
                            value={levelForm.title}
                            onChange={(e) => setLevelForm((p) => ({ ...p, title: e.target.value }))}
                            className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-white dark:bg-[#16161A]"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold">Level Description</span>
                          <textarea
                            rows={2}
                            value={levelForm.description}
                            onChange={(e) => setLevelForm((p) => ({ ...p, description: e.target.value }))}
                            className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-white dark:bg-[#16161A]"
                          />
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label className="block space-y-1">
                            <span className="text-[11px] font-semibold">Chapter Opening Story</span>
                            <textarea
                              rows={2}
                              value={levelForm.storyIntro}
                              onChange={(e) => setLevelForm((p) => ({ ...p, storyIntro: e.target.value }))}
                              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-white dark:bg-[#16161A]"
                            />
                          </label>
                          <label className="block space-y-1">
                            <span className="text-[11px] font-semibold">Chapter Completion Story</span>
                            <textarea
                              rows={2}
                              value={levelForm.storyOutro}
                              onChange={(e) => setLevelForm((p) => ({ ...p, storyOutro: e.target.value }))}
                              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-white dark:bg-[#16161A]"
                            />
                          </label>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {(['hint1', 'hint2', 'hint3'] as const).map((key, idx) => (
                            <label key={key} className="block space-y-1">
                              <span className="text-[11px] font-semibold">Optional Hint {idx + 1}</span>
                              <input
                                type="text"
                                value={levelForm[key]}
                                onChange={(e) => setLevelForm((p) => ({ ...p, [key]: e.target.value }))}
                                placeholder="Leave blank for built-in hint"
                                className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-white dark:bg-[#16161A]"
                              />
                            </label>
                          ))}
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingLevelNum(null)}
                            className="px-3 py-1.5 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveLevel(lvl.levelNumber)}
                            disabled={savingLevel}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" />
                            {savingLevel ? 'Saving...' : 'Save Level'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* ASSIGN PRODUCTS TO THIS GAME */}
          <ProductAssignmentBox
            gameTitle={overview.game.title}
            products={mmFilteredProducts}
            selectedObjects={mmSelectedObjects}
            selectedIds={mmSelectedProductIds}
            search={mmProductSearch}
            onSearchChange={setMmProductSearch}
            onToggle={(pid) =>
              setMmSelectedProductIds((prev) =>
                prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
              )
            }
            onSelectAllVisible={() =>
              setMmSelectedProductIds((prev) =>
                Array.from(new Set([...prev, ...mmFilteredProducts.map((p) => p.id)]))
              )
            }
            onClearVisible={() => {
              const vis = new Set(mmFilteredProducts.map((p) => p.id));
              setMmSelectedProductIds((prev) => prev.filter((id) => !vis.has(id)));
            }}
            onSave={() => void handleSaveMmAssignments()}
            saving={savingMmAssignments}
            dirty={mmDirty}
          />
        </div>
      )}

      {/* ==================== DETAIL: GRAND MERIDIAN / LIBRARY GAME ==================== */}
      {typeof selectedView === 'number' && (
        loadingGeneric ? (
          <div className="h-72 rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#16161A] animate-pulse" />
        ) : genericDetail ? (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={handleBackToOverview}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B6862] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Game Management
                </button>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-wide text-[#141413] dark:text-[#F5F3EE]">
                    {genericDetail.game.title}
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded ${
                      genericDetail.game.status === 'published'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#2B2B31] text-[#E5E2DB]'
                    }`}
                  >
                    {genericDetail.game.status === 'published' ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {genericDetail.game.engineKey === 'grand_meridian' && (
                  <button
                    type="button"
                    onClick={() => setGmTestOpen(true)}
                    data-testid="admin-play-grand-meridian-btn"
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#8C1D2F] hover:bg-[#701625] text-white border border-[#C6A769]/60 text-xs font-bold uppercase tracking-[0.14em] transition-colors cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Play Game (Test)
                  </button>
                )}
                {!genericDetail.game.isSystem && (
                  <button
                    type="button"
                    onClick={() => void handleRequestDeleteGame(genericDetail.game.id)}
                    data-testid="admin-delete-game-btn"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-red-300 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950/30 text-xs font-bold uppercase tracking-wider cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/25 text-xs text-amber-900 dark:text-amber-200">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                <strong>Admin Playtest Isolation:</strong> Previewing and playing inside Admin runs the real 3D game in an isolated test mode. It never consumes customer daily attempts, never saves to customer progress, and never generates customer rewards.
              </span>
            </div>

            {/* Stats Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Active Status', value: genericDetail.game.status === 'published' ? 'Active' : 'Inactive' },
                { label: 'Assigned Products', value: String(genericDetail.game.assignedProductCount) },
                { label: 'Total Runs', value: String(genericDetail.stats.totalRuns) },
                { label: 'Completed Runs', value: String(genericDetail.stats.completedRuns) },
                { label: 'Rewards Unlocked', value: String(genericDetail.stats.rewardsUnlocked) },
                { label: 'Total Discount', value: formatINR(genericDetail.stats.totalDiscountAmount) },
              ].map((item) => (
                <div
                  key={item.label}
                  className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                >
                  <p className="text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                    {item.label}
                  </p>
                  <p className="font-mono-tabular text-base font-bold text-[#141413] dark:text-[#F5F3EE] mt-0.5">
                    {item.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Game Settings Form */}
            <form
              onSubmit={(e) => void handleSaveGmDetails(e)}
              className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  Game Details
                </h3>
                <button
                  type="submit"
                  disabled={savingGm || uploadingGmCover}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingGm ? 'Saving...' : 'Save Game Details'}
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-4 space-y-2.5">
                  <span className="text-xs font-semibold block">Cover Image</span>
                  <div className="h-40 rounded-xl border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#0B0B0D] overflow-hidden flex items-center justify-center">
                    {gmCover ? (
                      <SmartImage src={gmCover} alt={gmTitle} className="w-full h-full object-cover" />
                    ) : (
                      <Crosshair className="w-10 h-10 text-[#D8BA73]/60" />
                    )}
                  </div>
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] text-xs font-semibold hover:border-[#C6A769] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingGmCover ? 'Uploading...' : 'Upload New Cover'}</span>
                    <input
                      type="file"
                      accept={ALLOWED_MEDIA_ACCEPT}
                      className="hidden"
                      disabled={uploadingGmCover}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleCoverUpload(f, 'gm');
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    value={gmCover}
                    onChange={(e) => setGmCover(e.target.value)}
                    placeholder="/challenge-art/... or https://..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                  />
                  {gmUploadState && <UploadStatusIndicator state={gmUploadState} />}
                </div>

                <div className="lg:col-span-8 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold">Game Name *</span>
                      <input
                        type="text"
                        required
                        value={gmTitle}
                        onChange={(e) => setGmTitle(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold">Category</span>
                      <select
                        value={gmCategory}
                        onChange={(e) => setGmCategory(e.target.value)}
                        className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                      >
                        {GAME_LIBRARY_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold">Status</span>
                    <select
                      value={gmStatus}
                      onChange={(e) => setGmStatus(e.target.value as 'published' | 'draft')}
                      className="w-full sm:w-80 px-3 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                    >
                      <option value="published">Active (Available for assigned products in Cart)</option>
                      <option value="draft">Inactive (Hidden from customers)</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold">Game Description</span>
                    <textarea
                      rows={3}
                      value={gmDesc}
                      onChange={(e) => setGmDesc(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                    />
                  </label>
                </div>
              </div>
            </form>

            {/* Built-in Mission Stages (Grand Meridian) */}
            {genericDetail.game.engineKey === 'grand_meridian' && (
              <div className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Crosshair className="w-4 h-4 text-[#C6A769]" />
                    <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      Mission Stages &amp; Gameplay Specs
                    </h3>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                    500 HP · 10 Starting Rounds · +10 Ammo Crates · 7:00 Timer
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {GRAND_MERIDIAN_STAGES.map((st) => (
                    <div
                      key={st.stage}
                      className="rounded-xl border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#121216] p-4 space-y-1.5"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular text-xs font-bold text-[#8C1D2F] dark:text-[#E06D7E]">
                          {st.stage}
                        </span>
                        <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border border-[#C6A769]/50 bg-[#FAF7EE] dark:bg-[#211E17] text-[#6B5420] dark:text-[#D8BA73]">
                          {st.badge}
                        </span>
                      </div>
                      <h4 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        {st.title}
                      </h4>
                      <p className="text-xs text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                        {st.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SURVIVAL SPRINT Full Management Console */}
            {genericDetail.game.engineKey === 'survival_sprint' && (
              <AdminSurvivalSprintPanel
                token={token}
                onLaunchTestSession={(sess) => setSsTestSession(sess)}
              />
            )}

            {/* ASSIGN PRODUCTS TO THIS GAME */}
            <ProductAssignmentBox
              gameTitle={genericDetail.game.title}
              products={gmFilteredProducts}
              selectedObjects={gmSelectedObjects}
              selectedIds={gmSelectedProductIds}
              search={gmProductSearch}
              onSearchChange={setGmProductSearch}
              onToggle={(pid) =>
                setGmSelectedProductIds((prev) =>
                  prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
                )
              }
              onSelectAllVisible={() =>
                setGmSelectedProductIds((prev) =>
                  Array.from(new Set([...prev, ...gmFilteredProducts.map((p) => p.id)]))
                )
              }
              onClearVisible={() => {
                const vis = new Set(gmFilteredProducts.map((p) => p.id));
                setGmSelectedProductIds((prev) => prev.filter((id) => !vis.has(id)));
              }}
              onSave={() => void handleSaveGmAssignments()}
              saving={savingGmAssignments}
              dirty={gmDirty}
            />
          </div>
        ) : null
      )}

      {/* ==================== ISOLATED ADMIN 3D MYSTERY MISSION PLAYTEST ==================== */}
      {ptSession && ptSessionKey && activePtSlot && (
        <div className="fixed inset-0 z-[70] flex flex-col bg-black">
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#1A1610] border-b border-[#C6A769]/60 text-xs text-amber-200">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-[#D8BA73] shrink-0" />
              <span className="font-semibold truncate">
                Admin Test Play — Zero customer attempts or rewards affected
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {ptSession.slots.map((s) => (
                <button
                  key={s.slotIndex}
                  type="button"
                  onClick={() => {
                    warmSlot(s);
                    setPtSlotIndex(s.slotIndex);
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-bold font-mono-tabular cursor-pointer ${
                    s.slotIndex === activePtSlot.slotIndex
                      ? 'bg-[#C6A769] text-[#0B0B0D]'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  L{s.slotIndex}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPtSlotIndex(null)}
                className="ml-2 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-700 hover:bg-red-800 text-white text-[11px] font-bold cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Exit Test
              </button>
            </div>
          </div>

          <div className="relative flex-1 min-h-0">
            <Mystery3DViewport
              apiBasePath="/api/admin/mystery-mission/playtest"
              sessionKey={ptSessionKey}
              customerToken={token}
              slot={activePtSlot}
              sessionProgress={{
                completedCount: ptSession.completedCount,
                totalRequired: 5,
              }}
              onSessionUpdate={(next) => setPtSession(next)}
              nextSlotTitle={
                activePtSlot.slotIndex < 5 ? `LEVEL ${activePtSlot.slotIndex + 1}` : null
              }
              onNextSlot={
                activePtSlot.slotIndex < 5
                  ? () => {
                      const next = ptSession.slots.find(
                        (s) => s.slotIndex === activePtSlot.slotIndex + 1
                      );
                      if (next) {
                        warmSlot(next);
                        setPtSlotIndex(next.slotIndex);
                      }
                    }
                  : undefined
              }
              completionActionLabel="Finish Test Play"
              onAllLevelsComplete={() => setPtSlotIndex(null)}
              onClose={() => setPtSlotIndex(null)}
            />
          </div>
        </div>
      )}

      {/* ==================== ISOLATED ADMIN GRAND MERIDIAN 3D TEST PLAY ==================== */}
      {gmTestOpen && (
        <div className="fixed inset-0 z-[70] flex flex-col bg-black">
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 bg-[#1A1610] border-b border-[#C6A769]/60 text-xs text-amber-200">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-[#D8BA73] shrink-0" />
              <span className="font-semibold truncate">
                Admin Test Play — GRAND MERIDIAN: SOLO SURVIVOR (Zero customer attempts or rewards affected)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setGmTestOpen(false)}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-700 hover:bg-red-800 text-white text-[11px] font-bold cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Exit Test
            </button>
          </div>
          <div className="relative flex-1 min-h-0">
            <GrandMeridianGame
              embeddedMode
              forceFresh
              eligibleProductNames={['Admin Test Preview']}
              onPauseSession={() => {
                // Isolated admin preview — never persist to customer storage
              }}
              onCompleteSession={() => {
                // Isolated admin preview — never generate customer rewards
              }}
              onExit={() => setGmTestOpen(false)}
            />
          </div>
        </div>
      )}

      {/* ==================== ISOLATED ADMIN SURVIVAL SPRINT 3D TEST PLAY ==================== */}
      {ssTestSession && (
        <SurvivalSprintGame
          session={ssTestSession}
          embeddedMode="admin_preview"
          onCompleteSession={async () => ({
            ok: true,
            rewardPointsEarned: ssTestSession.level.rewardPoints,
            message: 'Admin preview completed (no customer attempts or rewards modified).',
          })}
          onFailSession={() => {
            // Isolated admin preview
          }}
          onRetry={async () => {
            try {
              const res = await apiRequest<{ session: SSSessionData }>(
                '/api/admin/survival-sprint/test-session',
                {
                  method: 'POST',
                  token: token || undefined,
                  body: { levelNumber: ssTestSession.level.levelNumber },
                }
              );
              setSsTestSession(res.session);
            } catch {
              setSsTestSession(null);
            }
          }}
          onNextLevel={async (nextLvl) => {
            try {
              const res = await apiRequest<{ session: SSSessionData }>(
                '/api/admin/survival-sprint/test-session',
                {
                  method: 'POST',
                  token: token || undefined,
                  body: { levelNumber: nextLvl },
                }
              );
              setSsTestSession(res.session);
            } catch {
              setSsTestSession(null);
            }
          }}
          onExit={() => setSsTestSession(null)}
        />
      )}

      {/* ==================== ADD NEW GAME MODAL ==================== */}
      {createModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-game-modal-title"
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
        >
          <form
            onSubmit={(e) => void handleCreateNewGame(e)}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#C6A769]/60 bg-white dark:bg-[#16161A] shadow-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C]">
              <h3 id="add-game-modal-title" className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Add New Game
              </h3>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold">Game Title *</span>
                <input
                  type="text"
                  required
                  value={newGameTitle}
                  onChange={(e) => setNewGameTitle(e.target.value)}
                  placeholder="e.g. Obsidian Vault Run"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Category</span>
                  <select
                    value={newGameCategory}
                    onChange={(e) => setNewGameCategory(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                  >
                    {GAME_LIBRARY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Status</span>
                  <select
                    value={newGameStatus}
                    onChange={(e) => setNewGameStatus(e.target.value === 'published' ? 'published' : 'draft')}
                    className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                  >
                    <option value="published">Active (Published)</option>
                    <option value="draft">Inactive (Draft)</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold">Internal Playable Engine *</span>
                <select
                  value={newGameEngineKey}
                  onChange={(e) => {
                    const nextKey = e.target.value as GameEngineKey;
                    setNewGameEngineKey(nextKey);
                    const opt = AVAILABLE_GAME_ENGINES.find((o) => o.key === nextKey);
                    if (opt) setNewGameCategory(opt.defaultCategory);
                  }}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                >
                  {AVAILABLE_GAME_ENGINES.map((eng) => (
                    <option key={eng.key} value={eng.key}>{eng.label}</option>
                  ))}
                </select>
              </label>

              {newGameEngineKey === 'mystery_world' && (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Mystery World Number (1–50) *</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={newGameEngineRef}
                    onChange={(e) => setNewGameEngineRef(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                  />
                </label>
              )}

              <div className="space-y-2">
                <span className="text-xs font-semibold block">Cover Image (Optional)</span>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] text-xs font-semibold hover:border-[#0F6B4E] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingNewCover ? 'Uploading...' : 'Upload Cover'}</span>
                    <input
                      type="file"
                      accept={ALLOWED_MEDIA_ACCEPT}
                      className="hidden"
                      disabled={uploadingNewCover}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleCoverUpload(f, 'new');
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    value={newGameCover}
                    onChange={(e) => setNewGameCover(e.target.value)}
                    placeholder="/challenge-art/... or https://..."
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                  />
                </div>
                {newCoverUploadState && <UploadStatusIndicator state={newCoverUploadState} />}
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold">Description</span>
                <textarea
                  rows={3}
                  value={newGameDesc}
                  onChange={(e) => setNewGameDesc(e.target.value)}
                  placeholder="Short internal description for Admin..."
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingGame || uploadingNewCover}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#0F6B4E] hover:bg-[#0B543D] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {creatingGame ? 'Creating...' : 'Create Game'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== DELETE GAME CONFIRMATION MODAL ==================== */}
      {deleteUsage && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-red-400/50 bg-white dark:bg-[#16161A] shadow-2xl p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Delete &ldquo;{deleteUsage.title}&rdquo;?
            </h3>
            {deleteUsage.canDelete ? (
              <p className="text-xs sm:text-sm text-[#57544F] dark:text-[#B5B0A8]">
                This removes the game from Game Management permanently. Existing customer reward history remains untouched.
              </p>
            ) : (
              <p className="text-xs sm:text-sm text-red-700 dark:text-red-300 font-medium">
                {deleteUsage.blockReason}
              </p>
            )}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteUsage(null)}
                className="px-4 py-2 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              {deleteUsage.canDelete && (
                <button
                  type="button"
                  disabled={deletingGame}
                  onClick={() => void handleConfirmDeleteGame()}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  {deletingGame ? 'Deleting...' : 'Confirm Delete'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface AssignmentBoxProps {
  gameTitle: string;
  products: Array<{
    id: number;
    name: string;
    imageUrl: string;
    sellingPrice: number;
    isPublished: boolean;
    assignedGameTitle?: string | null;
    assignedGameId?: number | null;
  }>;
  selectedObjects: Array<{ id: number; name: string }>;
  selectedIds: number[];
  search: string;
  onSearchChange: (val: string) => void;
  onToggle: (productId: number) => void;
  onSelectAllVisible: () => void;
  onClearVisible: () => void;
  onSave: () => void;
  saving: boolean;
  dirty: boolean;
}

function ProductAssignmentBox({
  gameTitle,
  products,
  selectedObjects,
  selectedIds,
  search,
  onSearchChange,
  onToggle,
  onSelectAllVisible,
  onClearVisible,
  onSave,
  saving,
  dirty,
}: AssignmentBoxProps) {
  return (
    <div
      data-testid="assign-products-section"
      className="rounded-2xl border-2 border-[#C6A769]/60 bg-white dark:bg-[#16161A] p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold uppercase tracking-wide text-[#141413] dark:text-[#F5F3EE]">
            ASSIGN PRODUCTS TO THIS GAME
          </h3>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-0.5">
            Only products checked and saved below will activate <strong>{gameTitle}</strong> automatically inside the customer&apos;s Cart. Unassigned products never show ZENZE UNLOCK.
          </p>
        </div>
        <button
          type="button"
          onClick={onSave}
          disabled={saving || !dirty}
          data-testid="save-product-assignments-btn"
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#8C1D2F] hover:bg-[#701625] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Product Assignments'}
        </button>
      </div>

      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-[#57544F] dark:text-[#B5B0A8]">
          Selected Products ({selectedObjects.length})
        </p>
        {selectedObjects.length === 0 ? (
          <p className="text-xs text-[#8E8980] italic">
            No products assigned to {gameTitle} yet.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {selectedObjects.map((prod) => (
              <span
                key={prod.id}
                className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-lg bg-[#FAF7EE] dark:bg-[#211E17] border border-[#C6A769]/60 text-xs font-medium text-[#141413] dark:text-[#F5F3EE]"
              >
                <span className="truncate max-w-[180px]">{prod.name}</span>
                <button
                  type="button"
                  onClick={() => onToggle(prod.id)}
                  aria-label={`Remove ${prod.name}`}
                  className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#8E8980] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search products by name..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
          />
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={onSelectAllVisible}
            className="px-3 py-1.5 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] hover:border-[#C6A769] font-semibold cursor-pointer"
          >
            Select All Visible
          </button>
          <button
            type="button"
            onClick={onClearVisible}
            className="px-3 py-1.5 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] hover:border-[#C6A769] font-semibold cursor-pointer"
          >
            Clear Visible
          </button>
        </div>
      </div>

      <div className="max-h-96 overflow-y-auto divide-y divide-[#F0EDE6] dark:divide-[#24242B] rounded-xl border border-[#E8E4DC] dark:border-[#2E2E36]">
        {products.length === 0 ? (
          <p className="p-6 text-center text-xs text-[#6B6862] dark:text-[#A39F97]">
            No products found matching your search.
          </p>
        ) : (
          products.map((prod) => {
            const checked = selectedIds.includes(prod.id);
            const onOtherGame =
              !checked &&
              prod.assignedGameTitle &&
              prod.assignedGameTitle.toLowerCase() !== gameTitle.toLowerCase();
            return (
              <label
                key={prod.id}
                data-testid={`assign-product-row-${prod.id}`}
                className={`flex items-center gap-3 p-3 cursor-pointer transition-colors ${
                  checked
                    ? 'bg-[#FAF7EE] dark:bg-[#1E1C16]'
                    : 'bg-white dark:bg-[#16161A] hover:bg-[#FAF9F7] dark:hover:bg-[#1C1C22]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggle(prod.id)}
                  className="accent-[#8C1D2F] w-4 h-4 shrink-0"
                />
                <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#ECE8E0] dark:bg-[#232329] shrink-0">
                  {prod.imageUrl ? (
                    <SmartImage src={prod.imageUrl} alt={prod.name} className="w-full h-full object-cover" />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                    {prod.name}
                  </p>
                  <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] font-mono-tabular">
                    {formatINR(prod.sellingPrice)} · {prod.isPublished ? 'Published' : 'Unpublished'}
                    {onOtherGame ? ` · Currently: ${prod.assignedGameTitle}` : ''}
                  </p>
                </div>
                {checked && (
                  <span className="shrink-0 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded bg-[#C6A769] text-[#0B0B0D]">
                    Assigned
                  </span>
                )}
              </label>
            );
          })
        )}
      </div>
    </div>
  );
}
