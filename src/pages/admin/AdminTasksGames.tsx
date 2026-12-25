import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  Edit3,
  Eye,
  Gamepad2,
  Layers,
  Lightbulb,
  Loader2,
  RefreshCw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Tag,
  X,
} from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import type { AdminCartUnlockOverview } from '../../shared/cartUnlock';
import type {
  AdminMysteryAssignmentRecord,
  AdminMysteryGameRecord,
  AdminMysteryLevelPreview,
  MysteryAnalyticsSummary,
  MysteryMechanicType,
  Product,
} from '../../shared/types';

interface Props {
  token: string;
  products: Product[];
  onRefresh: () => Promise<void> | void;
}

const MECHANIC_OPTIONS: Array<{ value: MysteryMechanicType | 'all'; label: string }> = [
  { value: 'all', label: 'All Mechanics (50 Games)' },
  { value: 'cipher_decode', label: 'Ciphers & Cryptograms' },
  { value: 'code_cracker', label: 'Safe & Constraint Code Crackers' },
  { value: 'grid_puzzle', label: 'Light & Gear Matrices' },
  { value: 'logic_deduction', label: 'Alibi & Logic Grids' },
  { value: 'mines_deduction', label: 'Trap & Mine Sweeps' },
  { value: 'sequence_vault', label: 'Sequences & Equations' },
  { value: 'truth_tribunal', label: 'Truth Tribunals' },
  { value: 'path_pattern', label: 'Nonograms & Order Chains' },
];

function tierPillClass(tier: string): string {
  if (tier === 'Easy') return 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D]/40 dark:text-[#86EFAC]';
  if (tier === 'Hard') return 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#3A2D12] dark:text-[#FCD34D]';
  if (tier === 'Very Hard') return 'bg-[#FFEDD5] text-[#9A3412] dark:bg-[#3D1F0D] dark:text-[#FDBA74]';
  if (tier === 'Extremely Hard') return 'bg-[#FEE2E2] text-[#8C1D2F] dark:bg-[#3A151B] dark:text-[#FCA5A5]';
  if (tier === 'Brutal') return 'bg-[#EDE9FE] text-[#5B21B6] dark:bg-[#2E1065]/60 dark:text-[#C4B5FD]';
  return 'bg-[#141413] text-[#D8BA73] dark:bg-[#27272C] dark:text-[#D8BA73]';
}

export function AdminTasksGames({ token, products, onRefresh }: Props) {
  const [subTab, setSubTab] = useState<'games' | 'assignments' | 'products' | 'cart_unlock' | 'analytics'>('games');

  const [games, setGames] = useState<AdminMysteryGameRecord[]>([]);
  const [assignments, setAssignments] = useState<AdminMysteryAssignmentRecord[]>([]);
  const [analytics, setAnalytics] = useState<MysteryAnalyticsSummary | null>(null);
  const [cartUnlockOverview, setCartUnlockOverview] = useState<AdminCartUnlockOverview | null>(null);
  const [validityHoursDraft, setValidityHoursDraft] = useState<string>('24');
  const [applyToDeliveryDraft, setApplyToDeliveryDraft] = useState<boolean>(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [gameSearch, setGameSearch] = useState('');
  const [mechanicFilter, setMechanicFilter] = useState<MysteryMechanicType | 'all'>('all');
  const [assignSearch, setAssignSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');

  // Edit Game Metadata Modal
  const [editingGame, setEditingGame] = useState<AdminMysteryGameRecord | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTagline, setEditTagline] = useState('');
  const [editRules, setEditRules] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [savingGame, setSavingGame] = useState(false);

  // 50-Level Inspector Drawer
  const [inspectGame, setInspectGame] = useState<AdminMysteryGameRecord | null>(null);
  const [levels, setLevels] = useState<AdminMysteryLevelPreview[]>([]);
  const [loadingLevels, setLoadingLevels] = useState(false);
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [editingLevelNum, setEditingLevelNum] = useState<number | null>(null);
  const [hintDrafts, setHintDrafts] = useState<[string, string, string]>(['', '', '']);
  const [levelActiveDraft, setLevelActiveDraft] = useState(true);
  const [savingLevel, setSavingLevel] = useState(false);

  // Assignment reshuffle busy id
  const [reshufflingId, setReshufflingId] = useState<number | null>(null);

  // Product 5-band unlock discount inline drafts
  const [priceDrafts, setPriceDrafts] = useState<
    Record<
      number,
      {
        enabled: boolean;
        price: string;
        under2m: string;
        between2And5m: string;
        between5And6m: string;
        between6And7m: string;
        after7m: string;
      }
    >
  >({});
  const [savingProductId, setSavingProductId] = useState<number | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [gRes, aRes, anRes, cuRes] = await Promise.all([
        apiRequest<{ games: AdminMysteryGameRecord[] }>('/api/admin/mystery-games', { token }),
        apiRequest<{ assignments: AdminMysteryAssignmentRecord[] }>('/api/admin/mystery-assignments', { token }),
        apiRequest<MysteryAnalyticsSummary>('/api/admin/mystery-analytics', { token }),
        apiRequest<AdminCartUnlockOverview>('/api/admin/cart-unlock/overview', { token }),
      ]);
      setGames(gRes.games || []);
      setAssignments(aRes.assignments || []);
      setAnalytics(anRes || null);
      setCartUnlockOverview(cuRes || null);
      if (cuRes?.settings) {
        setValidityHoursDraft(String(cuRes.settings.offerValidityHours));
        setApplyToDeliveryDraft(Boolean(cuRes.settings.applyDiscountToDelivery));
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load Mystery Games management data.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const next: typeof priceDrafts = {};
    for (const p of products) {
      next[p.id] = {
        enabled: Boolean(p.tasksEnabled),
        price: p.taskCompletionPrice != null ? String(p.taskCompletionPrice) : '',
        under2m: String(p.unlockDiscounts?.under2m ?? 0),
        between2And5m: String(p.unlockDiscounts?.between2And5m ?? 0),
        between5And6m: String(p.unlockDiscounts?.between5And6m ?? 0),
        between6And7m: String(p.unlockDiscounts?.between6And7m ?? 0),
        after7m: String(p.unlockDiscounts?.after7m ?? 0),
      };
    }
    setPriceDrafts(next);
  }, [products]);

  const openEditGameModal = (g: AdminMysteryGameRecord) => {
    setEditingGame(g);
    setEditTitle(g.title);
    setEditTagline(g.tagline);
    setEditRules(g.rulesSummary);
    setEditActive(g.isActive);
  };

  const handleSaveGameMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGame) return;
    setSavingGame(true);
    setNotice(null);
    try {
      await apiRequest(`/api/admin/mystery-games/${editingGame.id}`, {
        method: 'PUT',
        token,
        body: {
          title: editTitle.trim(),
          tagline: editTagline.trim(),
          rulesSummary: editRules.trim(),
          isActive: editActive,
        },
      });
      setEditingGame(null);
      setNotice({ type: 'ok', text: `Updated "${editTitle.trim()}".` });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save game.' });
    } finally {
      setSavingGame(false);
    }
  };

  const handleToggleGameActive = async (g: AdminMysteryGameRecord) => {
    setNotice(null);
    try {
      await apiRequest(`/api/admin/mystery-games/${g.id}`, {
        method: 'PUT',
        token,
        body: { isActive: !g.isActive },
      });
      setGames((prev) =>
        prev.map((item) => (item.id === g.id ? { ...item, isActive: !g.isActive } : item))
      );
      setNotice({
        type: 'ok',
        text: `Game #${g.id} "${g.title}" ${!g.isActive ? 'activated' : 'paused'}.`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to toggle game.' });
    }
  };

  const openLevelInspector = async (g: AdminMysteryGameRecord) => {
    setInspectGame(g);
    setTierFilter('all');
    setEditingLevelNum(null);
    setLoadingLevels(true);
    try {
      const res = await apiRequest<{ game: AdminMysteryGameRecord | null; levels: AdminMysteryLevelPreview[] }>(
        `/api/admin/mystery-games/${g.id}/levels`,
        { token }
      );
      setLevels(res.levels || []);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to inspect levels.' });
    } finally {
      setLoadingLevels(false);
    }
  };

  const startEditingLevel = (lvl: AdminMysteryLevelPreview) => {
    setEditingLevelNum(lvl.levelNumber);
    setHintDrafts([lvl.hints[0], lvl.hints[1], lvl.hints[2]]);
    setLevelActiveDraft(lvl.isActive);
  };

  const handleSaveLevelOverride = async (lvl: AdminMysteryLevelPreview) => {
    if (!inspectGame) return;
    setSavingLevel(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ level: AdminMysteryLevelPreview }>(
        `/api/admin/mystery-games/${inspectGame.id}/levels/${lvl.levelNumber}`,
        {
          method: 'PUT',
          token,
          body: {
            isActive: levelActiveDraft,
            hints: hintDrafts,
          },
        }
      );
      setLevels((prev) =>
        prev.map((item) => (item.levelNumber === lvl.levelNumber ? res.level : item))
      );
      setEditingLevelNum(null);
      setNotice({
        type: 'ok',
        text: `Saved Game #${inspectGame.id} · Level ${lvl.levelNumber} settings & 3 hints.`,
      });
      loadAll();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save level.' });
    } finally {
      setSavingLevel(false);
    }
  };

  const handleToggleLevelActive = async (lvl: AdminMysteryLevelPreview) => {
    if (!inspectGame) return;
    try {
      const res = await apiRequest<{ level: AdminMysteryLevelPreview }>(
        `/api/admin/mystery-games/${inspectGame.id}/levels/${lvl.levelNumber}`,
        {
          method: 'PUT',
          token,
          body: { isActive: !lvl.isActive },
        }
      );
      setLevels((prev) =>
        prev.map((item) => (item.levelNumber === lvl.levelNumber ? res.level : item))
      );
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to toggle level.' });
    }
  };

  const handleReshuffleAssignment = async (assignment: AdminMysteryAssignmentRecord) => {
    setReshufflingId(assignment.id);
    setNotice(null);
    try {
      await apiRequest(`/api/admin/mystery-assignments/${assignment.id}/reshuffle`, {
        method: 'POST',
        token,
      });
      setNotice({
        type: 'ok',
        text: `Reshuffled 5 fresh Mystery Levels for "${assignment.targetName}" (${assignment.customerName}).`,
      });
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to reshuffle assignment.',
      });
    } finally {
      setReshufflingId(null);
    }
  };

  const handleSaveProductUnlock = async (product: Product) => {
    const draft = priceDrafts[product.id];
    if (!draft) return;
    setSavingProductId(product.id);
    setNotice(null);
    try {
      await apiRequest(`/api/admin/products/${product.id}/unlock-discounts`, {
        method: 'PUT',
        token,
        body: {
          tasksEnabled: draft.enabled,
          under2m: Number(draft.under2m || 0),
          between2And5m: Number(draft.between2And5m || 0),
          between5And6m: Number(draft.between5And6m || 0),
          between6And7m: Number(draft.between6And7m || 0),
          after7m: Number(draft.after7m || 0),
        },
      });
      setNotice({
        type: 'ok',
        text: `Updated ZENZE UNLOCK time-band discounts for "${product.name}".`,
      });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update product unlock discounts.',
      });
    } finally {
      setSavingProductId(null);
    }
  };

  const handleSaveCartUnlockSettings = async () => {
    setSavingSettings(true);
    setNotice(null);
    try {
      const hours = Number(validityHoursDraft);
      if (!Number.isFinite(hours) || hours < 1 || hours > 720) {
        setNotice({ type: 'err', text: 'Offer validity must be between 1 and 720 hours.' });
        return;
      }
      await apiRequest('/api/admin/cart-unlock/settings', {
        method: 'PUT',
        token,
        body: {
          offerValidityHours: Math.round(hours),
          applyDiscountToDelivery: applyToDeliveryDraft,
        },
      });
      setNotice({ type: 'ok', text: 'Saved ZENZE UNLOCK global settings.' });
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save ZENZE UNLOCK settings.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const filteredGames = useMemo(() => {
    const q = gameSearch.trim().toLowerCase();
    return games.filter((g) => {
      if (mechanicFilter !== 'all' && g.mechanic !== mechanicFilter) return false;
      if (q) {
        const hay = `${g.id} ${g.title} ${g.category} ${g.tagline}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [games, gameSearch, mechanicFilter]);

  const filteredAssignments = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    if (!q) return assignments;
    return assignments.filter((a) =>
      `${a.customerName} ${a.customerEmail} ${a.targetName} ${a.sessionKey} ${a.slots
        .map((s) => s.gameTitle)
        .join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }, [assignments, assignSearch]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      `${p.name} ${p.collectionName || ''} ${p.categoryName || ''}`.toLowerCase().includes(q)
    );
  }, [products, productSearch]);

  const filteredLevels = useMemo(() => {
    if (tierFilter === 'all') return levels;
    return levels.filter((l) => l.difficultyTier === tierFilter);
  }, [levels, tierFilter]);

  return (
    <div className="space-y-6 text-xs text-[#141413] dark:text-[#F5F3EE]">
      {/* Studio Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8C1D2F] dark:text-[#E06D7E]">
            <Gamepad2 className="w-4 h-4" />
            <span>ZENZE 3D Mystery Adventure Studio</span>
          </div>
          <h2 className="font-display text-2xl font-semibold">
            50 3D Mystery Worlds · 2,500 Playable Levels · Connected 5-Chapter Shuffle
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Manage all 50 first-person 3D Mystery Adventure Games (50 chambers each), customize 3 free progressive hints per level, inspect live connected 5-chapter dress assignments, and configure dress Special Prices.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] hover:border-[#141413] text-xs font-medium cursor-pointer self-start lg:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* Status Notice */}
      {notice && (
        <div
          className={`px-4 py-3 border flex items-center justify-between gap-3 ${
            notice.type === 'ok'
              ? 'border-[#166534]/40 bg-[#DCFCE7]/60 dark:bg-[#14532D]/30 text-[#166534] dark:text-[#86EFAC]'
              : 'border-[#8C1D2F]/40 bg-[#FEE2E2]/60 dark:bg-[#3A151B]/50 text-[#8C1D2F] dark:text-[#FCA5A5]'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
        {(
          [
            { id: 'games', label: `50 Mystery Games (${games.length || 50})`, icon: Layers },
            { id: 'assignments', label: `Shuffled Assignments (${assignments.length})`, icon: Shuffle },
            { id: 'products', label: `Dress Unlock Pricing (${products.length})`, icon: Tag },
            { id: 'cart_unlock', label: `Cart Unlock Monitor (${cartUnlockOverview?.totals.totalAttempts ?? 0})`, icon: SlidersHorizontal },
            { id: 'analytics', label: 'Analytics & Telemetry', icon: BarChart3 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 border text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F5F3EE] dark:text-[#141413] dark:border-[#F5F3EE]'
                  : 'bg-white dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8] hover:border-[#141413]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: 50 MYSTERY GAMES & 50 LEVELS */}
      {subTab === 'games' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#8E8980] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={gameSearch}
                onChange={(e) => setGameSearch(e.target.value)}
                placeholder="Search any of the 50 Mystery Games by ID, title, or category..."
                className="w-full pl-9 pr-3 py-2 bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] focus:outline-none focus:border-[#141413]"
              />
            </div>
            <select
              value={mechanicFilter}
              onChange={(e) => setMechanicFilter(e.target.value as MysteryMechanicType | 'all')}
              className="sm:w-64 px-3 py-2 bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]"
            >
              {MECHANIC_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] text-[10px] uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
                  <th className="py-3 px-3">#</th>
                  <th className="py-3 px-3">Mystery Game</th>
                  <th className="py-3 px-3">Category / Mechanic</th>
                  <th className="py-3 px-3 font-mono-tabular">Levels Active</th>
                  <th className="py-3 px-3 font-mono-tabular">Plays / Clears</th>
                  <th className="py-3 px-3 font-mono-tabular">Free Hints</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
                {filteredGames.map((g) => (
                  <tr key={g.id} className="hover:bg-[#FAF9F7]/70 dark:hover:bg-[#1B1B22]/60">
                    <td className="py-3 px-3 font-mono-tabular font-bold text-[#8E8980]">
                      {String(g.id).padStart(2, '0')}
                    </td>
                    <td className="py-3 px-3 max-w-xs">
                      <div className="font-semibold text-sm">{g.title}</div>
                      <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] line-clamp-1">
                        {g.tagline}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium">{g.category}</div>
                      <div className="text-[10px] font-mono-tabular text-[#8E8980]">
                        {g.biome} · {g.mechanic}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono-tabular font-semibold">
                      {g.activeLevelsCount} / {g.totalLevels}
                    </td>
                    <td className="py-3 px-3 font-mono-tabular">
                      {g.totalStarted} starts · {g.totalCompleted} clears ({g.completionRate}%)
                    </td>
                    <td className="py-3 px-3 font-mono-tabular">{g.totalHintsUsed}</td>
                    <td className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => handleToggleGameActive(g)}
                        className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider border cursor-pointer ${
                          g.isActive
                            ? 'border-[#166534]/40 bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D]/40 dark:text-[#86EFAC]'
                            : 'border-[#E8E4DC] bg-[#F3F2EE] text-[#6B6862] dark:bg-[#27272C] dark:text-[#A39F97]'
                        }`}
                      >
                        {g.isActive ? 'Active' : 'Paused'}
                      </button>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openEditGameModal(g)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E4DC] dark:border-[#2E2E36] hover:border-[#141413] cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openLevelInspector(g)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white font-semibold cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>50 Levels</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: LIVE CUSTOMER-DRESS SHUFFLED ASSIGNMENTS */}
      {subTab === 'assignments' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
              Each customer-dress session receives 5 connected escalating 3D chapters from one shuffled Mystery Adventure Game (Chapter 1 = Easy L1, Chapters 2–5 = Hard through Brutal / Master Mystery). Reshuffling uncompleted sessions assigns a fresh 3D world cleanly.
            </p>
            <div className="relative sm:w-72">
              <Search className="w-4 h-4 text-[#8E8980] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={assignSearch}
                onChange={(e) => setAssignSearch(e.target.value)}
                placeholder="Filter by customer, dress, or game..."
                className="w-full pl-9 pr-3 py-2 bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]"
              />
            </div>
          </div>

          {filteredAssignments.length === 0 ? (
            <div className="p-10 text-center border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-[#6B6862]">
              No customer-dress 3D Mystery assignments recorded yet. Once customers open an unlockable dress, their 5 connected 3D chapters appear here.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAssignments.map((a) => (
                <div
                  key={a.id}
                  className="p-4 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm">{a.targetName}</span>
                        <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 border border-[#E8E4DC] dark:border-[#2E2E36]">
                          {a.targetType === 'tailor_design' ? 'Stitch Design' : 'Store Dress'}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#2E2E36] text-[#8C1D2F] dark:text-[#E06D7E]">
                          {a.assignedGameTitle}
                        </span>
                        {a.unlockedSpecialPrice && (
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D]/40 dark:text-[#86EFAC]">
                            Special Price Unlocked
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] font-mono-tabular">
                        Customer: {a.customerName} {a.customerEmail ? `(${a.customerEmail})` : ''} · Session {a.sessionKey.slice(0, 14)} · {a.completedCount}/{a.totalSlots} Completed · {a.totalHintsUsed} Free Hints Used
                      </div>
                    </div>

                    {!a.unlockedSpecialPrice && (
                      <button
                        type="button"
                        disabled={reshufflingId === a.id}
                        onClick={() => handleReshuffleAssignment(a)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#141413] dark:border-[#F5F3EE] hover:bg-[#8C1D2F] hover:text-white hover:border-[#8C1D2F] text-[11px] font-semibold cursor-pointer disabled:opacity-45"
                      >
                        {reshufflingId === a.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Shuffle className="w-3.5 h-3.5" />
                        )}
                        <span>Reshuffle 5 Levels</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                    {a.slots.map((sl) => (
                      <div
                        key={sl.slotIndex}
                        className="p-2.5 border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[#8E8980]">
                          <span>Slot {sl.slotIndex}</span>
                          <span className={`px-1.5 py-0.5 font-semibold ${tierPillClass(sl.difficultyTier)}`}>
                            {sl.difficultyTier}
                          </span>
                        </div>
                        <div className="font-semibold text-[11px] line-clamp-1">{sl.gameTitle}</div>
                        <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                          <span>Lvl {sl.levelNumber}/50</span>
                          <span
                            className={
                              sl.status === 'Completed'
                                ? 'text-[#166534] dark:text-[#86EFAC] font-bold'
                                : ''
                            }
                          >
                            {sl.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DRESS SPECIAL PRICE POOL */}
      {subTab === 'products' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
              Enable ZENZE Mystery Unlock on any dress and set its unlocked Special Price. Every enabled dress automatically receives 5 randomly shuffled Mystery Levels per customer.
            </p>
            <div className="relative sm:w-72">
              <Search className="w-4 h-4 text-[#8E8980] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search dresses..."
                className="w-full pl-9 pr-3 py-2 bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] text-[10px] uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
                  <th className="py-3 px-3">Dress</th>
                  <th className="py-3 px-3 font-mono-tabular">Normal Price</th>
                  <th className="py-3 px-3">Enable Unlock</th>
                  <th className="py-3 px-2 text-left">0–&lt;2m</th>
                  <th className="py-3 px-2 text-left">2–&lt;5m</th>
                  <th className="py-3 px-2 text-left">5–&lt;6m</th>
                  <th className="py-3 px-2 text-left">6–7m</th>
                  <th className="py-3 px-2 text-left">After 7m</th>
                  <th className="py-3 px-3 text-right">Save</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
                {filteredProducts.map((p) => {
                  const draft = priceDrafts[p.id] || {
                    enabled: Boolean(p.tasksEnabled),
                    price: p.taskCompletionPrice != null ? String(p.taskCompletionPrice) : '',
                    under2m: String(p.unlockDiscounts?.under2m ?? 0),
                    between2And5m: String(p.unlockDiscounts?.between2And5m ?? 0),
                    between5And6m: String(p.unlockDiscounts?.between5And6m ?? 0),
                    between6And7m: String(p.unlockDiscounts?.between6And7m ?? 0),
                    after7m: String(p.unlockDiscounts?.after7m ?? 0),
                  };
                  const normalPrice = p.priceBreakdown?.originalUnitPrice ?? p.priceBreakdown?.unitTotal ?? 0;
                  const img = p.primaryImages?.[0] || p.variants?.[0]?.images?.[0] || '';
                  const bandInput = (field: 'under2m' | 'between2And5m' | 'between5And6m' | 'between6And7m' | 'after7m') => (
                    <input
                      type="number"
                      min={0}
                      max={normalPrice > 0 ? normalPrice : undefined}
                      value={draft[field]}
                      onChange={(e) =>
                        setPriceDrafts((prev) => ({
                          ...prev,
                          [p.id]: { ...draft, [field]: e.target.value },
                        }))
                      }
                      className="w-20 px-2 py-1.5 border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#121216] font-mono-tabular"
                    />
                  );
                  return (
                    <tr key={p.id}>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-3">
                          {img && (
                            <div className="w-10 h-12 bg-[#EFECE6] shrink-0 overflow-hidden">
                              <SmartImage src={img} alt={p.name} className="w-full h-full object-cover" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold truncate max-w-[180px]">{p.name}</div>
                            <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">{p.categoryName}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono-tabular font-semibold">{formatINR(normalPrice)}</td>
                      <td className="py-3 px-3">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.enabled}
                            onChange={(e) =>
                              setPriceDrafts((prev) => ({
                                ...prev,
                                [p.id]: { ...draft, enabled: e.target.checked },
                              }))
                            }
                            className="accent-[#8C1D2F]"
                          />
                          <span>{draft.enabled ? 'On' : 'Off'}</span>
                        </label>
                      </td>
                      <td className="py-3 px-2">{bandInput('under2m')}</td>
                      <td className="py-3 px-2">{bandInput('between2And5m')}</td>
                      <td className="py-3 px-2">{bandInput('between5And6m')}</td>
                      <td className="py-3 px-2">{bandInput('between6And7m')}</td>
                      <td className="py-3 px-2">{bandInput('after7m')}</td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          disabled={savingProductId === p.id}
                          onClick={() => handleSaveProductUnlock(p)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] font-semibold cursor-pointer disabled:opacity-45"
                        >
                          {savingProductId === p.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>Save</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: CART UNLOCK MONITOR */}
      {subTab === 'cart_unlock' && cartUnlockOverview && (
        <div className="space-y-6">
          {/* Global Settings */}
          <div className="p-4 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8C1D2F] dark:text-[#E06D7E]">
                Global ZENZE UNLOCK Settings
              </div>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                Changes only affect future unlocked offers and never rewrite historical rewards or completed orders. Daily limit is fixed at 5 attempts per account (resets 12:00 AM IST).
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1">
                <span className="text-[11px] text-[#6B6862] block">Offer Validity (Hours)</span>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={validityHoursDraft}
                  onChange={(e) => setValidityHoursDraft(e.target.value)}
                  className="w-28 px-2.5 py-1.5 border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#121216] font-mono-tabular"
                />
              </label>
              <label className="inline-flex items-center gap-2 pb-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyToDeliveryDraft}
                  onChange={(e) => setApplyToDeliveryDraft(e.target.checked)}
                  className="accent-[#8C1D2F]"
                />
                <span>Allow discount on delivery fee</span>
              </label>
              <button
                type="button"
                disabled={savingSettings}
                onClick={handleSaveCartUnlockSettings}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>Save Settings</span>
              </button>
            </div>
          </div>

          {/* KPI Grid */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'Total Attempts', value: cartUnlockOverview.totals.totalAttempts },
              { label: 'Completed Games', value: cartUnlockOverview.totals.completedGames },
              { label: 'Expired / Incomplete', value: cartUnlockOverview.totals.expiredOrFailedGames },
              { label: 'Active In-Progress', value: cartUnlockOverview.totals.activeGames },
              { label: 'Total Discounts Earned', value: formatINR(cartUnlockOverview.totals.totalDiscountsEarned) },
              { label: 'Waiting Active Offers', value: cartUnlockOverview.totals.activeWaitingOffers },
              { label: 'Expired Offers', value: cartUnlockOverview.totals.expiredOffers },
              { label: 'Redeemed Offers', value: cartUnlockOverview.totals.redeemedOffers },
              { label: 'Orders Using Unlock', value: cartUnlockOverview.totals.ordersUsingUnlock },
              { label: 'Current Day Key (IST)', value: cartUnlockOverview.dayKey },
            ].map((kpi) => (
              <div key={kpi.label} className="p-3.5 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#6B6862]">{kpi.label}</div>
                <div className="font-mono-tabular text-xl font-bold mt-1">{kpi.value}</div>
              </div>
            ))}
          </div>

          {/* Customer Daily Usage */}
          <div className="border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] overflow-x-auto">
            <div className="px-4 py-3 border-b border-[#E8E4DC] dark:border-[#27272C] font-semibold">
              Customer Daily Attempts ({cartUnlockOverview.dayKey})
            </div>
            <table className="w-full text-xs">
              <thead className="bg-[#FAF9F7] dark:bg-[#121216] text-[10px] uppercase tracking-[0.12em] text-[#6B6862]">
                <tr>
                  <th className="py-2.5 px-3 text-left">Customer</th>
                  <th className="py-2.5 px-3 text-left">Used Today</th>
                  <th className="py-2.5 px-3 text-left">Remaining</th>
                  <th className="py-2.5 px-3 text-left">Completed Today</th>
                  <th className="py-2.5 px-3 text-left">Expired Today</th>
                  <th className="py-2.5 px-3 text-left">Lifetime</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
                {cartUnlockOverview.customerDailyUsage.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[#6B6862]">
                      No ZENZE UNLOCK attempts recorded yet.
                    </td>
                  </tr>
                ) : (
                  cartUnlockOverview.customerDailyUsage.map((c, idx) => (
                    <tr key={`${c.customerEmail}-${idx}`}>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold">{c.customerName}</div>
                        <div className="text-[11px] text-[#6B6862]">{c.customerEmail}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular">{c.usedToday} / 5</td>
                      <td className="py-2.5 px-3 font-mono-tabular">{c.remainingToday}</td>
                      <td className="py-2.5 px-3 font-mono-tabular">{c.completedToday}</td>
                      <td className="py-2.5 px-3 font-mono-tabular">{c.expiredToday}</td>
                      <td className="py-2.5 px-3 font-mono-tabular">{c.totalLifetimeAttempts}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Product Discounts Summary + Orders Using Unlock */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] overflow-x-auto">
              <div className="px-4 py-3 border-b border-[#E8E4DC] dark:border-[#27272C] font-semibold">
                Products Receiving Discounts
              </div>
              <table className="w-full text-xs">
                <thead className="bg-[#FAF9F7] dark:bg-[#121216] text-[10px] uppercase tracking-[0.12em] text-[#6B6862]">
                  <tr>
                    <th className="py-2 px-3 text-left">Product</th>
                    <th className="py-2 px-3 text-left">Offers</th>
                    <th className="py-2 px-3 text-left">Active</th>
                    <th className="py-2 px-3 text-left">Redeemed</th>
                    <th className="py-2 px-3 text-right">Total ₹</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
                  {cartUnlockOverview.productDiscountsSummary.length === 0 ? (
                    <tr><td colSpan={5} className="py-5 text-center text-[#6B6862]">No offers earned yet.</td></tr>
                  ) : (
                    cartUnlockOverview.productDiscountsSummary.map((p) => (
                      <tr key={p.productId}>
                        <td className="py-2 px-3 font-medium">{p.productName}</td>
                        <td className="py-2 px-3 font-mono-tabular">{p.offerCount}</td>
                        <td className="py-2 px-3 font-mono-tabular">{p.activeCount}</td>
                        <td className="py-2 px-3 font-mono-tabular">{p.redeemedCount}</td>
                        <td className="py-2 px-3 text-right font-mono-tabular font-semibold">{formatINR(p.totalDiscountAmount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] overflow-x-auto">
              <div className="px-4 py-3 border-b border-[#E8E4DC] dark:border-[#27272C] font-semibold">
                Orders Using ZENZE UNLOCK Offers
              </div>
              <table className="w-full text-xs">
                <thead className="bg-[#FAF9F7] dark:bg-[#121216] text-[10px] uppercase tracking-[0.12em] text-[#6B6862]">
                  <tr>
                    <th className="py-2 px-3 text-left">Order</th>
                    <th className="py-2 px-3 text-left">Customer</th>
                    <th className="py-2 px-3 text-right">Discount</th>
                    <th className="py-2 px-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
                  {cartUnlockOverview.ordersWithUnlock.length === 0 ? (
                    <tr><td colSpan={4} className="py-5 text-center text-[#6B6862]">No orders with unlocked offers yet.</td></tr>
                  ) : (
                    cartUnlockOverview.ordersWithUnlock.map((o) => (
                      <tr key={o.orderId}>
                        <td className="py-2 px-3 font-mono-tabular font-semibold">{o.orderNumber}</td>
                        <td className="py-2 px-3">{o.customerName}</td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-[#15803D]">-{formatINR(o.discountTotal)}</td>
                        <td className="py-2 px-3 text-right font-mono-tabular">{formatINR(o.totalAmount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recent Runs */}
          <div className="border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] overflow-x-auto">
            <div className="px-4 py-3 border-b border-[#E8E4DC] dark:border-[#27272C] font-semibold">
              Recent ZENZE UNLOCK Game Sessions
            </div>
            <table className="w-full text-xs">
              <thead className="bg-[#FAF9F7] dark:bg-[#121216] text-[10px] uppercase tracking-[0.12em] text-[#6B6862]">
                <tr>
                  <th className="py-2 px-3 text-left">Customer</th>
                  <th className="py-2 px-3 text-left">Day</th>
                  <th className="py-2 px-3 text-left">Status</th>
                  <th className="py-2 px-3 text-left">Duration</th>
                  <th className="py-2 px-3 text-left">Time Band</th>
                  <th className="py-2 px-3 text-right">Rewards</th>
                  <th className="py-2 px-3 text-right">Total Discount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
                {cartUnlockOverview.recentRuns.length === 0 ? (
                  <tr><td colSpan={7} className="py-5 text-center text-[#6B6862]">No game sessions recorded yet.</td></tr>
                ) : (
                  cartUnlockOverview.recentRuns.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 px-3 truncate max-w-[180px]">{r.customerLabel}</td>
                      <td className="py-2 px-3 font-mono-tabular">{r.dayKey}</td>
                      <td className="py-2 px-3 uppercase font-semibold">{r.status}</td>
                      <td className="py-2 px-3 font-mono-tabular">
                        {r.completionDurationSec != null ? `${r.completionDurationSec}s` : '—'}
                      </td>
                      <td className="py-2 px-3">{r.discountTier || '—'}</td>
                      <td className="py-2 px-3 text-right font-mono-tabular">{r.rewardCount}</td>
                      <td className="py-2 px-3 text-right font-mono-tabular font-semibold">{formatINR(r.totalDiscount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: ANALYTICS & TELEMETRY */}
      {subTab === 'analytics' && analytics && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1">
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#6B6862]">
                Dress Mystery Sessions
              </div>
              <div className="font-mono-tabular text-2xl font-bold">{analytics.totalAssignments}</div>
              <div className="text-[11px] text-[#6B6862]">
                {analytics.unlockedAssignments} unlocked ({analytics.unlockRate}%)
              </div>
            </div>
            <div className="p-4 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1">
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#6B6862]">
                Total Levels Started
              </div>
              <div className="font-mono-tabular text-2xl font-bold">{analytics.totalLevelStarts}</div>
              <div className="text-[11px] text-[#6B6862]">Across 50 Mystery Games</div>
            </div>
            <div className="p-4 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1">
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#6B6862]">
                Total Levels Cleared
              </div>
              <div className="font-mono-tabular text-2xl font-bold text-[#15803D] dark:text-[#86EFAC]">
                {analytics.totalLevelCompletions}
              </div>
              <div className="text-[11px] text-[#6B6862]">Verified server-side</div>
            </div>
            <div className="p-4 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1">
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#6B6862]">
                Free Hints Revealed
              </div>
              <div className="font-mono-tabular text-2xl font-bold">{analytics.totalHintsUsed}</div>
              <div className="text-[11px] text-[#6B6862]">
                Avg {analytics.averageHintsPerLevel} per active level
              </div>
            </div>
          </div>

          <div className="overflow-x-auto border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] text-[10px] uppercase tracking-[0.14em] text-[#6B6862]">
                  <th className="py-3 px-3">#</th>
                  <th className="py-3 px-3">Game Title</th>
                  <th className="py-3 px-3">Mechanic</th>
                  <th className="py-3 px-3 font-mono-tabular">Starts</th>
                  <th className="py-3 px-3 font-mono-tabular">Clears</th>
                  <th className="py-3 px-3 font-mono-tabular">Clear Rate</th>
                  <th className="py-3 px-3 font-mono-tabular">Hints Used</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
                {analytics.games.map((g) => (
                  <tr key={g.id}>
                    <td className="py-2.5 px-3 font-mono-tabular text-[#8E8980]">{g.id}</td>
                    <td className="py-2.5 px-3 font-semibold">{g.title}</td>
                    <td className="py-2.5 px-3 font-mono-tabular text-[11px] text-[#6B6862]">{g.mechanic}</td>
                    <td className="py-2.5 px-3 font-mono-tabular">{g.totalStarted}</td>
                    <td className="py-2.5 px-3 font-mono-tabular">{g.totalCompleted}</td>
                    <td className="py-2.5 px-3 font-mono-tabular font-semibold">{g.completionRate}%</td>
                    <td className="py-2.5 px-3 font-mono-tabular">{g.totalHintsUsed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: EDIT MYSTERY GAME METADATA */}
      {editingGame && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveGameMeta}
            className="w-full max-w-lg border border-[#2E2E36] bg-white dark:bg-[#16161A] p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#8C1D2F]" />
                <h3 className="font-display text-lg font-semibold">
                  Edit Game #{editingGame.id}
                </h3>
              </div>
              <button type="button" onClick={() => setEditingGame(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Game Title</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#121216]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Tagline</label>
                <input
                  type="text"
                  value={editTagline}
                  onChange={(e) => setEditTagline(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#121216]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Rules Summary</label>
                <textarea
                  rows={3}
                  value={editRules}
                  onChange={(e) => setEditRules(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#121216]"
                />
              </div>
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                  className="accent-[#8C1D2F]"
                />
                <span>Include in random Customer-Dress shuffle pool</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <button
                type="button"
                onClick={() => setEditingGame(null)}
                className="px-4 py-2 border border-[#E8E4DC] dark:border-[#2E2E36] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingGame}
                className="px-4 py-2 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] font-semibold cursor-pointer"
              >
                {savingGame ? 'Saving...' : 'Save Mystery Game'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 2: 50-LEVEL INSPECTOR & 3-HINT EDITOR */}
      {inspectGame && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="w-full max-w-5xl border border-[#2E2E36] bg-white dark:bg-[#141418] max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#18181E] flex items-center justify-between gap-3 shrink-0">
              <div>
                <div className="text-[10px] font-mono-tabular uppercase tracking-[0.16em] text-[#8C1D2F] dark:text-[#E06D7E] font-bold">
                  Game #{inspectGame.id} · {inspectGame.category} · {inspectGame.mechanic}
                </div>
                <h3 className="font-display text-xl font-semibold">
                  {inspectGame.title} — All 50 Levels & 3 Free Hints
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectGame(null)}
                className="w-8 h-8 border border-[#E8E4DC] dark:border-[#2E2E36] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap items-center gap-1.5 shrink-0">
              {['all', 'Easy', 'Hard', 'Very Hard', 'Extremely Hard', 'Brutal', 'Master Mystery'].map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`px-2.5 py-1 text-[11px] font-semibold border cursor-pointer ${
                    tierFilter === tier
                      ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F5F3EE] dark:text-[#141413]'
                      : 'border-[#E8E4DC] dark:border-[#27272C]'
                  }`}
                >
                  {tier === 'all' ? `All Levels (${levels.length})` : tier}
                </button>
              ))}
            </div>

            <div className="p-5 overflow-y-auto space-y-3">
              {loadingLevels ? (
                <div className="py-12 flex items-center justify-center gap-2 text-[#6B6862]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading all 50 playable 3D levels...</span>
                </div>
              ) : (
                filteredLevels.map((lvl) => {
                  const isEditingThis = editingLevelNum === lvl.levelNumber;
                  return (
                    <div
                      key={lvl.levelNumber}
                      className="p-4 border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#16161B] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular font-bold text-sm">
                            Level {String(lvl.levelNumber).padStart(2, '0')} / 50
                          </span>
                          <span className={`px-2 py-0.5 text-[10px] font-bold uppercase ${tierPillClass(lvl.difficultyTier)}`}>
                            {lvl.difficultyTier}
                          </span>
                          {lvl.hasCustomHints && (
                            <span className="text-[10px] font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                              Custom Admin Hints
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleLevelActive(lvl)}
                            className={`px-2 py-0.5 text-[10px] font-bold uppercase border cursor-pointer ${
                              lvl.isActive
                                ? 'border-[#166534]/40 bg-[#DCFCE7] text-[#166534]'
                                : 'border-[#E8E4DC] text-[#6B6862]'
                            }`}
                          >
                            {lvl.isActive ? 'Enabled' : 'Disabled'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              isEditingThis ? setEditingLevelNum(null) : startEditingLevel(lvl)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E4DC] dark:border-[#2E2E36] bg-white dark:bg-[#121216] text-[11px] font-semibold cursor-pointer"
                          >
                            <Lightbulb className="w-3 h-3 text-[#B45309]" />
                            <span>{isEditingThis ? 'Close Editor' : 'Edit 3 Hints'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="text-xs font-semibold">{lvl.promptTitle}</div>
                      <div className="text-[11px] font-mono-tabular text-[#8C1D2F] dark:text-[#E06D7E]">
                        {lvl.missionSummary}
                      </div>
                      <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                        {lvl.promptText}
                      </p>

                      <div className="p-2.5 bg-white dark:bg-[#121216] border border-[#E8E4DC] dark:border-[#27272C] font-mono-tabular text-[11px]">
                        <span className="font-bold text-[#15803D] dark:text-[#86EFAC]">Admin Solution Key: </span>
                        <span className="break-all">{lvl.solutionSummary}</span>
                      </div>

                      {!isEditingThis ? (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1">
                          {lvl.hints.map((h, hIdx) => (
                            <div
                              key={hIdx}
                              className="p-2 bg-white dark:bg-[#121216] border border-[#E8E4DC] dark:border-[#27272C] text-[11px]"
                            >
                              <span className="font-mono-tabular font-bold text-[#B45309] dark:text-[#FCD34D] block mb-0.5">
                                Free Hint {hIdx + 1}
                              </span>
                              <span>{h}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-3 bg-white dark:bg-[#121216] border border-[#8C1D2F]/40 space-y-2.5">
                          {([0, 1, 2] as const).map((idx) => (
                            <div key={idx}>
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#B45309] mb-1">
                                Progressive Free Hint {idx + 1}
                              </label>
                              <input
                                type="text"
                                value={hintDrafts[idx]}
                                onChange={(e) => {
                                  const next: [string, string, string] = [...hintDrafts] as [
                                    string,
                                    string,
                                    string,
                                  ];
                                  next[idx] = e.target.value;
                                  setHintDrafts(next);
                                }}
                                className="w-full px-3 py-1.5 border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#18181D]"
                              />
                            </div>
                          ))}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={levelActiveDraft}
                                onChange={(e) => setLevelActiveDraft(e.target.checked)}
                                className="accent-[#8C1D2F]"
                              />
                              <span>Level {lvl.levelNumber} Active in Shuffle Pool</span>
                            </label>
                            <button
                              type="button"
                              disabled={savingLevel}
                              onClick={() => handleSaveLevelOverride(lvl)}
                              className="px-4 py-1.5 bg-[#8C1D2F] text-white font-semibold cursor-pointer disabled:opacity-45"
                            >
                              {savingLevel ? 'Saving...' : 'Save Level & Hints'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
