import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Flame,
  Gamepad2,
  Play,
  Search,
  Sparkles,
} from 'lucide-react';
import { SmartImage } from '../components/SmartImage';
import { SurvivalSprintGame } from '../components/survivalSprint/SurvivalSprintGame';
import type { SSSessionData } from '../components/survivalSprint/types';
import { UniqueGameViewport } from '../components/uniqueGames/UniqueGameViewport';
import { useStore } from '../context/StoreContext';
import { apiRequest, BACKEND_CONNECTED, BACKEND_DISCONNECTED_MESSAGE } from '../lib/api';
import { formatINR } from '../lib/format';
import { isGirlsParentSection, isMensParentSection } from '../shared/gender';
import {
  formatSprintClock,
  type SurvivalSprintDifficulty,
  type SurvivalSprintPublicCatalog,
} from '../shared/survivalSprint';
import { UNIQUE_GAMES_CATALOG } from '../shared/uniqueGames/catalog';
import type { MysteryHubSessionSummary } from '../shared/types';

const SESSION_STORAGE_KEY = 'zenze_task_session_id';

function readStoredSessionKey(): string {
  try {
    return window.localStorage.getItem(SESSION_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function GamesTasksPage() {
  const { products, customerToken, navigate, route, getPageState, setPageState } = useStore();
  const [audienceFilter, setAudienceFilter] = useState<'all' | 'men' | 'girls'>(() =>
    getPageState<'all' | 'men' | 'girls'>('unlock_audience', 'all')
  );
  const [searchQuery, setSearchQuery] = useState(() => getPageState('unlock_search', ''));
  const [worldQuery, setWorldQuery] = useState('');
  const [worldCategory, setWorldCategory] = useState('All');
  const [previewGameId, setPreviewGameId] = useState<number | null>(null);
  const [activeSessions, setActiveSessions] = useState<MysteryHubSessionSummary[]>([]);
  const [ssCatalog, setSsCatalog] = useState<SurvivalSprintPublicCatalog | null>(null);
  const [ssTier, setSsTier] = useState<'All' | SurvivalSprintDifficulty>('All');
  const [ssSession, setSsSession] = useState<SSSessionData | null>(null);
  const [ssStartingLvl, setSsStartingLvl] = useState<number | null>(null);
  const [ssError, setSsError] = useState<string | null>(null);
  const [ssOffsetMs, setSsOffsetMs] = useState(0);
  const activeRouteRef = useRef(route);

  useEffect(() => {
    if (activeRouteRef.current !== route) {
      activeRouteRef.current = route;
      setAudienceFilter(getPageState<'all' | 'men' | 'girls'>('unlock_audience', 'all'));
      setSearchQuery(getPageState('unlock_search', ''));
      return;
    }
    setPageState('unlock_audience', audienceFilter);
    setPageState('unlock_search', searchQuery);
  }, [route, audienceFilter, searchQuery, getPageState, setPageState]);

  useEffect(() => {
    const key = readStoredSessionKey();
    const qs = key ? `?sessionKey=${encodeURIComponent(key)}` : '';
    apiRequest<{ activeSessions: MysteryHubSessionSummary[] }>(`/api/mystery-games/hub${qs}`, {
      token: customerToken || undefined,
    })
      .then((res) => setActiveSessions(res.activeSessions || []))
      .catch(() => setActiveSessions([]));

    apiRequest<SurvivalSprintPublicCatalog>(`/api/survival-sprint/catalog${qs}`, {
      token: customerToken || undefined,
      headers: key ? { 'X-Zenze-Task-Session': key } : undefined,
    })
      .then((cat) => setSsCatalog(cat))
      .catch(() => setSsCatalog(null));
  }, [customerToken]);

  const launchSurvivalSprint = async (levelNumber: number) => {
    setSsError(null);
    setSsStartingLvl(levelNumber);
    try {
      const key = readStoredSessionKey() || `zk_ts_${Math.random().toString(36).slice(2, 12)}`;
      const res = await apiRequest<{ session: SSSessionData }>('/api/survival-sprint/start', {
        method: 'POST',
        token: customerToken || undefined,
        headers: { 'X-Zenze-Task-Session': key },
        body: { levelNumber },
      });
      const srv = Date.parse(res.session.serverNow);
      if (Number.isFinite(srv)) setSsOffsetMs(srv - Date.now());
      setSsSession(res.session);
    } catch (err) {
      setSsError(err instanceof Error ? err.message : 'Unable to start SURVIVAL SPRINT.');
    } finally {
      setSsStartingLvl(null);
    }
  };

  const eligibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.tasksEnabled) return false;
      if (audienceFilter === 'men' && !isMensParentSection(p.parentSection)) return false;
      if (audienceFilter === 'girls' && !isGirlsParentSection(p.parentSection)) return false;
      if (q) {
        const hay = `${p.name} ${p.collectionName || ''} ${p.categoryName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, audienceFilter, searchQuery]);

  const worldCategories = useMemo(() => {
    const set = new Set<string>();
    for (const g of UNIQUE_GAMES_CATALOG) set.add(g.category);
    return ['All', ...Array.from(set).sort()];
  }, []);

  const filteredWorlds = useMemo(() => {
    const q = worldQuery.trim().toLowerCase();
    return UNIQUE_GAMES_CATALOG.filter((g) => {
      if (worldCategory !== 'All' && g.category !== worldCategory) return false;
      if (q) {
        const hay = `${g.name} ${g.category} ${g.mechanicLabel} ${g.controlsSummary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [worldCategory, worldQuery]);

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F4FBF7] text-[#0B2E22]">
      {/* ZENZE Emerald & White Editorial Header */}
      <section className="bg-[#0F6B4E] text-white border-b-4 border-[#D4AF37]">
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-10 sm:py-14 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-[#A7F3D0] font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>50 Unique Games · 5 Levels Each</span>
            </div>
            <h1 className="font-display text-[clamp(2rem,4vw,3.1rem)] leading-[1.06] font-semibold tracking-[0.04em]">
              ZENZE UNLOCK
            </h1>
            <p className="text-sm text-[#ECFDF5] leading-relaxed">
              Every location features its own playable mechanic, controls, and 5 escalating levels. Open an eligible dress to conquer its challenge and unlock the special offer price.
            </p>
          </div>
        </div>
      </section>

      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-14">
        {/* Featured Hardcore 3D Game: SURVIVAL SPRINT (Shown when Enabled & Always Available) */}
        {ssCatalog && ssCatalog.enabled && ssCatalog.availabilityMode === 'always' && (
          <section className="rounded-2xl bg-[#0C0F15] text-stone-100 border border-amber-500/40 p-5 sm:p-7 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="space-y-2 max-w-2xl">
                <div className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-amber-300 font-semibold">
                  <Flame className="w-4 h-4 text-amber-400" />
                  <span>Hardcore 3D Survival · 50 Levels · 1 Life · No Pause</span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-stone-50">
                  {ssCatalog.title || 'SURVIVAL SPRINT'}
                </h2>
                <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
                  {ssCatalog.description}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono-tabular">
                <span className="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-amber-300 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  {formatSprintClock(ssCatalog.defaultTimeLimitSec)}
                </span>
                <span className="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-200">
                  Attempts Left: {ssCatalog.remainingToday}/{ssCatalog.dailyAttemptLimit}
                </span>
                <span className="px-3 py-1.5 rounded-lg bg-stone-900 border border-emerald-700/60 text-emerald-300">
                  {ssCatalog.totalPointsEarned} pts
                </span>
              </div>
            </div>

            {ssError && (
              <div className="px-3.5 py-2.5 rounded-lg border border-red-500/40 bg-red-950/40 text-xs text-red-200">
                {ssError}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {(['All', 'Hard', 'Very Hard', 'Expert', 'Extreme', 'Nightmare'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setSsTier(tier)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    ssTier === tier
                      ? 'bg-amber-400 text-stone-950 border-amber-300'
                      : 'bg-stone-900 text-stone-300 border-stone-700 hover:border-amber-500/60'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
              {ssCatalog.levels
                .filter((lvl) => ssTier === 'All' || lvl.difficulty === ssTier)
                .map((lvl) => {
                  const best = ssCatalog.bestByLevel[lvl.levelNumber];
                  return (
                    <button
                      key={lvl.levelNumber}
                      type="button"
                      disabled={ssStartingLvl !== null || !lvl.isActive}
                      onClick={() => void launchSurvivalSprint(lvl.levelNumber)}
                      className="text-left p-3 rounded-xl border border-stone-700/80 hover:border-amber-400 bg-stone-900/90 hover:bg-stone-800/90 transition-colors cursor-pointer disabled:opacity-45"
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-mono-tabular">
                        <span className="text-amber-300 font-bold">L{String(lvl.levelNumber).padStart(2, '0')}</span>
                        <span className="text-stone-400">{lvl.difficulty}</span>
                      </div>
                      <p className="mt-1 text-xs font-semibold text-stone-100 truncate">{lvl.title}</p>
                      <div className="mt-2 flex items-center justify-between text-[10px] font-mono-tabular text-stone-400">
                        <span>{lvl.rewardPoints} pts</span>
                        {best ? (
                          <span className="text-emerald-400">Best {formatSprintClock(best.bestSec)}</span>
                        ) : (
                          <span className="text-amber-300 inline-flex items-center gap-0.5">
                            <Play className="w-2.5 h-2.5 fill-current" />
                            {ssStartingLvl === lvl.levelNumber ? '...' : 'Play'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
            </div>
          </section>
        )}

        {/* Eligible ZENZE UNLOCK Dresses */}
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#0B2E22]">
                Unlock Special Dress Prices
              </h2>
              <p className="text-xs text-[#047857] mt-1">
                Select a dress below to play its 5 sequential mystery levels and unlock the special price.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'men', 'girls'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setAudienceFilter(tab)}
                  className={`px-3.5 py-1.5 text-xs font-semibold border cursor-pointer ${
                    audienceFilter === tab
                      ? 'bg-[#0F6B4E] text-white border-[#0F6B4E]'
                      : 'bg-white text-[#0F6B4E] border-[#0F6B4E]/30 hover:border-[#0F6B4E]'
                  }`}
                >
                  {tab === 'all' ? 'All Dresses' : tab === 'men' ? 'Boys / Men' : 'Girls / Women'}
                </button>
              ))}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#047857] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search dresses..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#0F6B4E]/30 focus:outline-none focus:border-[#0F6B4E]"
                />
              </div>
            </div>
          </div>

          {eligibleProducts.length === 0 ? (
            <div className="p-8 bg-white border border-[#0F6B4E]/20 text-center text-sm text-[#047857]">
              No ZENZE UNLOCK dresses match this filter right now.
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {eligibleProducts.map((p) => {
                const normalPrice = Math.max(
                  Number(p.priceBreakdown?.unitTotal ?? 0),
                  Number(p.priceBreakdown?.originalUnitPrice ?? 0)
                );
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => navigate(`/product/${encodeURIComponent(p.slug)}`)}
                    className="group text-left bg-white border border-[#0F6B4E]/20 hover:border-[#0F6B4E] shadow-sm hover:shadow-md transition-all flex flex-col cursor-pointer"
                  >
                    <div className="relative aspect-[3/4] bg-[#ECFDF5] overflow-hidden">
                      {p.primaryImages[0] && (
                        <SmartImage
                          src={p.primaryImages[0]}
                          alt={p.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      )}
                      <div className="absolute top-2 left-2 px-2 py-1 bg-[#0F6B4E] text-white text-[10px] font-bold uppercase tracking-wider">
                        ZENZE UNLOCK
                      </div>
                    </div>
                    <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                      <div className="font-display text-sm font-semibold text-[#0B2E22] line-clamp-1">
                        {p.name}
                      </div>
                      <div className="pt-2 border-t border-[#ECFDF5] flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-gray-500 font-mono-tabular">
                            {formatINR(normalPrice)}
                          </div>
                          {p.taskCompletionPrice != null && p.taskCompletionPrice > 0 && (
                            <div className="text-xs font-bold text-[#0F6B4E] font-mono-tabular">
                              Unlock: {formatINR(p.taskCompletionPrice)}
                            </div>
                          )}
                        </div>
                        <ArrowRight className="w-4 h-4 text-[#0F6B4E] shrink-0" />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Active Customer Sessions */}
        {activeSessions.length > 0 && (
          <section className="space-y-4">
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#0B2E22]">
              Your Active Dress Challenges
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeSessions.map((sess) => (
                <button
                  key={`${sess.sessionKey}-${sess.productId}`}
                  type="button"
                  onClick={() => navigate(`/product/${encodeURIComponent(sess.productSlug)}`)}
                  className="text-left p-4 bg-white border border-[#0F6B4E]/25 hover:border-[#0F6B4E] flex items-center gap-3.5 cursor-pointer"
                >
                  {sess.productImageUrl && (
                    <div className="w-14 h-18 bg-[#ECFDF5] shrink-0 overflow-hidden">
                      <SmartImage src={sess.productImageUrl} alt={sess.productName} className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-display font-semibold text-sm truncate">{sess.productName}</div>
                    <div className="text-xs font-mono-tabular font-bold text-[#0F6B4E] flex items-center gap-2">
                      <span>{sess.completedCount} / {sess.totalRequired} Levels</span>
                      {sess.unlockedSpecialPrice && (
                        <span className="inline-flex items-center gap-1 text-[#10B981]">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Unlocked
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* All 50 Unique Games Directory */}
        <section className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#0B2E22] flex items-center gap-2">
                <Gamepad2 className="w-6 h-6 text-[#0F6B4E]" />
                <span>All 50 Unique Mystery Worlds</span>
              </h2>
              <p className="text-xs text-[#047857] mt-1">
                Preview any location below to experience its unique gameplay mechanic across 5 escalating levels.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#047857] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={worldQuery}
                  onChange={(e) => setWorldQuery(e.target.value)}
                  placeholder="Search games or mechanics..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#0F6B4E]/30 focus:outline-none focus:border-[#0F6B4E]"
                />
              </div>
              <select
                value={worldCategory}
                onChange={(e) => setWorldCategory(e.target.value)}
                aria-label="Filter game category"
                className="px-3 py-1.5 text-xs bg-white border border-[#0F6B4E]/30 focus:outline-none focus:border-[#0F6B4E]"
              >
                {worldCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {filteredWorlds.map((game) => (
              <div
                key={game.gameId}
                className="bg-white border border-[#0F6B4E]/20 hover:border-[#0F6B4E] transition-colors flex flex-col overflow-hidden shadow-sm"
              >
                <div
                  className="h-2 w-full"
                  style={{
                    background: `linear-gradient(90deg, ${game.theme.bg}, ${game.theme.accent})`,
                  }}
                />
                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#047857]">
                      <span>#{game.gameId} · {game.category}</span>
                      <span>5 Levels</span>
                    </div>
                    <h3 className="font-display text-sm font-semibold text-[#0B2E22]">
                      {game.name}
                    </h3>
                    <div className="text-xs font-medium text-[#0F6B4E]">
                      {game.mechanicLabel}
                    </div>
                    <div className="text-[11px] text-gray-500 leading-snug">
                      {game.controlsSummary}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewGameId(game.gameId)}
                    className="w-full min-h-[38px] px-3 bg-[#0F6B4E] hover:bg-[#0B5A40] text-white text-[11px] font-semibold uppercase tracking-[0.14em] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Play Preview</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {previewGameId !== null && (
        <UniqueGameViewport
          previewOnly
          previewGameId={previewGameId}
          previewInitialLevel={1}
          onClose={() => setPreviewGameId(null)}
        />
      )}

      {ssSession && (
        <SurvivalSprintGame
          session={ssSession}
          embeddedMode="catalog"
          serverNowOffsetMs={ssOffsetMs}
          onCompleteSession={async (sess, meta) => {
            const key = readStoredSessionKey();
            const res = await apiRequest<{ rewardPointsEarned: number }>('/api/survival-sprint/complete', {
              method: 'POST',
              token: customerToken || undefined,
              headers: key ? { 'X-Zenze-Task-Session': key } : undefined,
              body: {
                sessionId: sess.sessionId,
                collectiblesFound: meta.collectiblesFound,
                puzzleSolved: meta.puzzleSolved,
                doorCodeEntered: sess.doorCode,
                stageReached: meta.stageReached,
                proofToken: sess.completionNonce,
              },
            });
            // Refresh catalogue best times & total points
            const qs = key ? `?sessionKey=${encodeURIComponent(key)}` : '';
            apiRequest<SurvivalSprintPublicCatalog>(`/api/survival-sprint/catalog${qs}`, {
              token: customerToken || undefined,
              headers: key ? { 'X-Zenze-Task-Session': key } : undefined,
            })
              .then((cat) => setSsCatalog(cat))
              .catch(() => {});
            return {
              ok: true,
              rewardPointsEarned: res.rewardPointsEarned,
              message: `Earned +${res.rewardPointsEarned} points!`,
            };
          }}
          onFailSession={async (sess, reason, meta) => {
            const key = readStoredSessionKey();
            try {
              await apiRequest('/api/survival-sprint/fail', {
                method: 'POST',
                token: customerToken || undefined,
                headers: key ? { 'X-Zenze-Task-Session': key } : undefined,
                body: {
                  sessionId: sess.sessionId,
                  failReason: reason,
                  stageReached: meta.stageReached,
                  collectiblesFound: meta.collectiblesFound,
                },
              });
            } catch {
              // ignore
            }
          }}
          onReviveSession={async (sess) => {
            const key = readStoredSessionKey();
            const headers: Record<string, string> = {
              'Content-Type': 'application/json',
            };
            if (key) headers['X-Zenze-Task-Session'] = key;
            if (customerToken) headers.Authorization = `Bearer ${customerToken}`;
            if (!BACKEND_CONNECTED) {
              return { ok: false, error: BACKEND_DISCONNECTED_MESSAGE };
            }
            try {
              const resp = await fetch('/api/survival-sprint/revive', {
                method: 'POST',
                headers,
                body: JSON.stringify({ sessionId: sess.sessionId }),
              });
              const data = (await resp.json().catch(() => ({}))) as {
                error?: string;
                expired?: boolean;
                reviveLimitReached?: boolean;
                reviveCount?: number;
                maxRevives?: number;
                revivesRemaining?: number;
              };
              if (!resp.ok) {
                return {
                  ok: false,
                  expired: Boolean(data.expired),
                  reviveLimitReached: Boolean(data.reviveLimitReached),
                  error: data.error || 'Unable to revive right now.',
                  reviveCount: data.reviveCount,
                  maxRevives: data.maxRevives,
                  revivesRemaining: data.revivesRemaining,
                };
              }
              const nextRevives = data.reviveCount ?? (sess.reviveCount ?? 0) + 1;
              const nextMax = data.maxRevives ?? sess.maxRevives ?? 5;
              const nextRem = data.revivesRemaining ?? Math.max(0, nextMax - nextRevives);
              setSsSession((prev) =>
                prev && prev.sessionId === sess.sessionId
                  ? {
                      ...prev,
                      reviveCount: nextRevives,
                      maxRevives: nextMax,
                      revivesRemaining: nextRem,
                    }
                  : prev
              );
              return {
                ok: true,
                reviveCount: nextRevives,
                maxRevives: nextMax,
                revivesRemaining: nextRem,
              };
            } catch {
              return { ok: false, error: 'Network error while attempting revive.' };
            }
          }}
          onRetry={() => void launchSurvivalSprint(ssSession.level.levelNumber)}
          onNextLevel={(nextLvl) => void launchSurvivalSprint(nextLvl)}
          onExit={() => setSsSession(null)}
        />
      )}
    </div>
  );
}
