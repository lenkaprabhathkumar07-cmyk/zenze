import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Compass, Layers, Lightbulb, Search, ShoppingBag, Sparkles } from 'lucide-react';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatINR } from '../lib/format';
import { isGirlsParentSection, isMensParentSection } from '../shared/gender';
import { MYSTERY_GAMES_CATALOG, type MysteryMechanicFamily } from '../shared/mysteryGames';
import type { MysteryHubSessionSummary } from '../shared/types';

const SESSION_STORAGE_KEY = 'zenze_task_session_id';

const MECHANIC_LABELS: Record<MysteryMechanicFamily | 'all', string> = {
  all: 'All 50 3D Worlds',
  cipher_decode: '3D Cipher Chambers',
  code_cracker: '3D Safe & Code Vaults',
  grid_puzzle: '3D Light & Relay Rooms',
  logic_deduction: '3D Alibi Investigations',
  mines_deduction: '3D Trap Labyrinths',
  sequence_vault: '3D Mechanism Vaults',
  truth_tribunal: '3D Witness Tribunals',
  path_pattern: '3D Passage Sanctums',
};

function readStoredSessionKey(): string {
  try {
    return window.localStorage.getItem(SESSION_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function GamesTasksPage() {
  const { products, customerToken, loadingStore, navigate, route, getPageState, setPageState } = useStore();
  const [audienceFilter, setAudienceFilter] = useState<'all' | 'men' | 'girls'>(() =>
    getPageState<'all' | 'men' | 'girls'>('unlock_audience', 'all')
  );
  const [searchQuery, setSearchQuery] = useState(() => getPageState('unlock_search', ''));
  const [mechanicFilter, setMechanicFilter] = useState<MysteryMechanicFamily | 'all'>('all');
  const [gameSearch, setGameSearch] = useState('');
  const [activeSessions, setActiveSessions] = useState<MysteryHubSessionSummary[]>([]);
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
  }, [customerToken]);

  const eligibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.tasksEnabled) return false;
      const normalPrice = Math.max(
        Number(p.priceBreakdown?.unitTotal ?? 0),
        Number(p.priceBreakdown?.originalUnitPrice ?? 0)
      );
      const specialPrice = p.taskCompletionPrice != null ? Number(p.taskCompletionPrice) : 0;
      if (!Number.isFinite(specialPrice) || specialPrice <= 0 || specialPrice >= normalPrice) {
        return false;
      }
      if (audienceFilter === 'men' && !isMensParentSection(p.parentSection)) return false;
      if (audienceFilter === 'girls' && !isGirlsParentSection(p.parentSection)) return false;
      if (q) {
        const hay = `${p.name} ${p.collectionName || ''} ${p.categoryName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, audienceFilter, searchQuery]);

  const filteredCatalog = useMemo(() => {
    const q = gameSearch.trim().toLowerCase();
    return MYSTERY_GAMES_CATALOG.filter((g) => {
      if (mechanicFilter !== 'all' && g.mechanic !== mechanicFilter) return false;
      if (q) {
        const hay = `${g.title} ${g.category} ${g.tagline} ${g.rulesSummary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mechanicFilter, gameSearch]);

  return (
    <div className="min-h-screen overflow-x-clip bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE]">
      {/* Minimal Editorial Header */}
      <section className="border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] text-[#FAF9F7]">
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-10 sm:py-14 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-[#D8BA73] font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>50 Unique 3D Mystery Adventure Games · 50 Levels Each (2,500 3D Chapters)</span>
            </div>
            <h1 className="font-display text-[clamp(2rem,4vw,3.1rem)] leading-[1.06] font-semibold tracking-[0.04em]">
              ZENZE 3D MYSTERY UNLOCK
            </h1>
            <p className="text-sm text-[#D5D1C8] leading-relaxed">
              Every eligible dress randomly shuffles into 5 connected first-person 3D chapters from one immersive Mystery World — explore rooms, open drawers, uncover secret passages, disarm traps, question 3D witnesses, and crack the Sanctum Mechanism with 3 free progressive hints per chapter.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'men', label: 'Men' },
                { key: 'girls', label: 'Girls' },
              ] as const
            ).map((tab) => {
              const active = audienceFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setAudienceFilter(tab.key)}
                  className={`px-4 py-2 text-xs font-medium tracking-wide border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FAF9F7] text-[#141413] border-[#FAF9F7]'
                      : 'bg-transparent text-[#D5D1C8] border-[#3A3937] hover:border-[#FAF9F7] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12">
        {/* Games are launched exclusively inside Cart -> ZENZE UNLOCK */}
        <section
          aria-label="How to Play Assigned ZENZE UNLOCK Games"
          className="relative overflow-hidden border border-[#C6A769]/60 bg-[#0D111A] text-[#FAF9F7] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
        >
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em] text-[#D8BA73]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Integrated Inside Your Shopping Cart</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-[0.04em] text-white">
              Play Assigned 3D Games Through ZENZE UNLOCK
            </h2>
            <p className="text-xs sm:text-sm text-[#D1D5DB] leading-relaxed">
              Every eligible dress is linked to a playable 3D game — including ZENZE MYSTERY MISSION and GRAND MERIDIAN: SOLO SURVIVOR. Add an eligible dress to your cart and launch its assigned game right from the ZENZE UNLOCK section to earn verified discounts.
            </p>
          </div>
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => navigate('/cart')}
              className="inline-flex items-center justify-center gap-2 bg-[#D8BA73] hover:bg-[#E5CA88] text-[#111318] px-6 py-3.5 text-xs font-extrabold uppercase tracking-[0.18em] transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Go to View My Cart</span>
            </button>
          </div>
        </section>

        {/* Active Customer Mystery Sessions */}
        {activeSessions.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl sm:text-2xl font-semibold">
                Your Active Dress Mystery Challenges
              </h2>
              <span className="font-mono-tabular text-xs text-[#6B6862] dark:text-[#A39F97]">
                {activeSessions.length} Dress{activeSessions.length === 1 ? '' : 'es'}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeSessions.map((sess) => (
                <button
                  key={`${sess.sessionKey}-${sess.productId}`}
                  type="button"
                  onClick={() => navigate(`/product/${encodeURIComponent(sess.productSlug)}`)}
                  className="text-left p-4 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] hover:border-[#141413] dark:hover:border-[#F5F3EE] flex items-center gap-3.5 transition-colors cursor-pointer"
                >
                  {sess.productImageUrl && (
                    <div className="w-16 h-20 bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0 overflow-hidden">
                      <SmartImage
                        src={sess.productImageUrl}
                        alt={sess.productName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="font-display font-semibold text-base truncate">{sess.productName}</div>
                    <div className="font-mono-tabular text-xs flex items-center gap-2">
                      <span className="font-bold text-[#8C1D2F] dark:text-[#E06D7E]">
                        {sess.completedCount} / {sess.totalRequired} Levels
                      </span>
                      {sess.unlockedSpecialPrice && (
                        <span className="inline-flex items-center gap-1 text-[#15803D] dark:text-[#86EFAC] font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Unlocked
                        </span>
                      )}
                    </div>
                    <div className="h-1 bg-[#E8E4DC] dark:bg-[#27272C] overflow-hidden">
                      <div
                        className="h-full bg-[#8C1D2F]"
                        style={{
                          width: `${Math.round((sess.completedCount / Math.max(1, sess.totalRequired)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Eligible Dresses Grid */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold">
                Select a Dress to Unlock Special Price
              </h2>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                Open any dress below to enter its 5 connected first-person 3D Mystery chapters.
              </p>
            </div>
            <div className="relative max-w-sm w-full">
              <Search className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search eligible dresses..."
                aria-label="Search eligible dresses"
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
              />
            </div>
          </div>

          {loadingStore && products.length === 0 ? (
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={`skel-${i}`}
                  className="border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-hidden animate-pulse"
                >
                  <div className="aspect-[3/4] bg-[#EFECE6] dark:bg-[#1E1E24]" />
                  <div className="p-3 sm:p-4 space-y-3">
                    <div className="h-4 w-3/4 bg-[#EFECE6] dark:bg-[#1E1E24]" />
                    <div className="h-4 w-1/2 bg-[#EFECE6] dark:bg-[#1E1E24]" />
                    <div className="h-10 w-full bg-[#EFECE6] dark:bg-[#1E1E24]" />
                  </div>
                </div>
              ))}
            </div>
          ) : eligibleProducts.length === 0 ? (
            <div className="border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-10 text-center space-y-4">
              <h3 className="font-display text-2xl font-semibold">No Eligible Dresses Found</h3>
              <p className="text-sm text-[#6B6862] dark:text-[#A39F97] max-w-md mx-auto">
                There are currently no dresses matching your filter. Try switching filters or explore our collections.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                {(audienceFilter !== 'all' || searchQuery.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      setAudienceFilter('all');
                      setSearchQuery('');
                    }}
                    className="px-5 py-2.5 text-xs font-medium border border-[#141413] dark:border-[#F5F3EE] cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate('/explore')}
                  className="px-5 py-2.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] cursor-pointer"
                >
                  Explore Collections
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-5">
              {eligibleProducts.map((product) => {
                const imageUrl =
                  product.primaryImages?.[0] || product.variants?.[0]?.images?.[0] || '';
                const activePrice = Number(product.priceBreakdown?.unitTotal ?? 0);
                const originalPrice = Math.max(
                  activePrice,
                  Number(product.priceBreakdown?.originalUnitPrice ?? activePrice)
                );
                const isUnlocked = Boolean(
                  product.priceBreakdown?.taskSpecialPriceApplied || product.specialPriceUnlocked
                );
                const availableSizes = Array.from(
                  new Set(
                    product.variants.flatMap((v) =>
                      v.inventory
                        .filter((inv) => product.productType === 'custom_stitching' || inv.stockQty > 0)
                        .map((inv) => inv.sizeCode)
                    )
                  )
                );

                return (
                  <article
                    key={product.id}
                    className="group min-w-0 border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] flex flex-col justify-between overflow-hidden transition-colors hover:border-[#141413] dark:hover:border-[#F5F3EE]"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => navigate(`/product/${encodeURIComponent(product.slug)}`)}
                        className="block w-full aspect-[3/4] bg-[#EFECE6] dark:bg-[#1E1E24] overflow-hidden cursor-pointer"
                      >
                        <SmartImage
                          src={imageUrl}
                          alt={product.name}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                      </button>

                      <div className="p-3 sm:p-4 space-y-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => navigate(`/product/${encodeURIComponent(product.slug)}`)}
                          className="block text-left w-full cursor-pointer min-w-0"
                        >
                          <h3 className="font-display text-base sm:text-lg font-medium leading-snug text-[#141413] dark:text-[#F5F3EE] line-clamp-2 break-words group-hover:text-[#8C1D2F] dark:group-hover:text-[#E06D7E] transition-colors">
                            {product.name}
                          </h3>
                        </button>

                        {availableSizes.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97] mr-0.5">
                              Sizes
                            </span>
                            {availableSizes.map((sz) => (
                              <span
                                key={sz}
                                className="px-1.5 py-0.5 text-[10px] font-mono-tabular font-medium border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#1E1E24] text-[#141413] dark:text-[#F5F3EE]"
                              >
                                {sz}
                              </span>
                            ))}
                          </div>
                        )}

                        {(() => {
                          const unlockVal =
                            product.taskCompletionPrice != null
                              ? Math.round(Number(product.taskCompletionPrice)) + (product.variants[0]?.priceAdjustment ?? 0)
                              : null;
                          return isUnlocked ? (
                            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
                              <div className="min-w-0">
                                <span className="block text-[10px] uppercase tracking-[0.12em] text-[#6B6862] dark:text-[#A39F97]">
                                  Normal Dress Price
                                </span>
                                <span className="font-mono-tabular text-xs sm:text-sm text-[#8E8980] line-through">
                                  {formatINR(originalPrice)}
                                </span>
                              </div>
                              <div className="min-w-0 sm:text-right">
                                <span className="block text-[10px] uppercase tracking-[0.12em] font-semibold text-[#15803D] dark:text-[#86EFAC]">
                                  ZENZE UNLOCK Price
                                </span>
                                <span className="font-mono-tabular text-sm sm:text-base font-bold text-[#15803D] dark:text-[#86EFAC]">
                                  {formatINR(activePrice)} · Unlocked
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-end justify-between gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
                              <div className="min-w-0">
                                <span className="block text-[10px] uppercase tracking-[0.12em] text-[#6B6862] dark:text-[#A39F97]">
                                  Normal Dress Price
                                </span>
                                <span className="font-mono-tabular text-xs sm:text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                  {formatINR(originalPrice)}
                                </span>
                              </div>
                              <div className="min-w-0 sm:text-right">
                                <span className="block text-[10px] uppercase tracking-[0.12em] font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                                  ZENZE UNLOCK Price
                                </span>
                                <span className="font-mono-tabular text-xs sm:text-sm font-bold text-[#6B6862] dark:text-[#A39F97]">
                                  {unlockVal !== null ? `${formatINR(unlockVal)} · 5 Levels` : 'Locked'}
                                </span>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="px-3 sm:px-4 pb-3 sm:pb-4">
                      <button
                        type="button"
                        onClick={() => navigate(`/product/${encodeURIComponent(product.slug)}`)}
                        className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white dark:hover:bg-[#8C1D2F] dark:hover:text-white text-[11px] sm:text-xs font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer"
                      >
                        <span>{isUnlocked ? 'View Unlocked Price' : 'Play 5 Mystery Levels'}</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Full 50 Unique ZENZE Mystery Games Directory */}
        <section className="pt-8 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold">
                <Compass className="w-3.5 h-3.5" />
                <span>Complete Vault Collection</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold">
                50 Unique 3D Mystery Games · 50 Playable 3D Levels Each
              </h2>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97] max-w-2xl">
                Every 3D world features 50 escalating chapters — Level 1 is an accessible Easy tutorial chamber while Levels 2 through 50 advance through Hard, Very Hard, Extremely Hard, Brutal, and Level 50 Master Mystery.
              </p>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-[#8E8980] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={gameSearch}
                onChange={(e) => setGameSearch(e.target.value)}
                placeholder="Search 50 3D mystery games..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(MECHANIC_LABELS) as Array<MysteryMechanicFamily | 'all'>).map((mech) => {
              const active = mechanicFilter === mech;
              return (
                <button
                  key={mech}
                  type="button"
                  onClick={() => setMechanicFilter(mech)}
                  className={`px-3 py-1.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F5F3EE] dark:text-[#141413] dark:border-[#F5F3EE]'
                      : 'bg-white dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8] hover:border-[#141413]'
                  }`}
                >
                  {MECHANIC_LABELS[mech]}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredCatalog.map((game) => (
              <div
                key={game.id}
                className="p-4 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-2"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 min-w-0">
                  <span className="font-mono-tabular text-[11px] font-bold text-[#8C1D2F] dark:text-[#E06D7E] break-words">
                    3D GAME #{String(game.id).padStart(2, '0')} · {game.biome.toUpperCase()}
                  </span>
                  <span className="text-[10px] uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
                    {game.category}
                  </span>
                </div>
                <h3 className="font-display text-base font-semibold text-[#141413] dark:text-[#F5F3EE] break-words">
                  {game.title}
                </h3>
                <p className="text-xs text-[#57544F] dark:text-[#B5B0A8] leading-relaxed break-words">
                  {game.tagline}
                </p>
                <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[#6B6862] dark:text-[#A39F97] font-mono-tabular">
                  <span className="inline-flex items-center gap-1 min-w-0">
                    <Layers className="w-3 h-3 shrink-0" />
                    <span className="break-words">50 3D Levels (L1 Easy → L50 Master Mystery)</span>
                  </span>
                  <span className="inline-flex items-center gap-1 shrink-0">
                    <Lightbulb className="w-3 h-3 shrink-0 text-[#B45309] dark:text-[#FCD34D]" />
                    <span>3 Free Hints</span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
