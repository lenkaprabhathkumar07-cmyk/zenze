import React, { useEffect, useMemo, useState } from 'react';
import { Lightbulb, Scissors, Zap } from 'lucide-react';
import { createGameRng } from '../../../shared/uniqueGames/proof';
import type { UniqueGameEngineProps } from '../types';
import { playClick, playError, playPickup } from '../audio';

/**
 * Handles:
 *  - #8 Abandoned Shopping Mall: Breaker Load Matching Grid
 *  - #21 Empty City Street: Lights-Out Streetlamp Blackout Matrix
 *  - #26 Destroyed Shopping Complex: Voltage-Rule Security Wire Cutter
 */
export function PowerCircuitEngine(props: UniqueGameEngineProps) {
  const { engine } = props.blueprint;
  if (engine === 'city_lightsout') return <LightsOutStreetGame {...props} />;
  if (engine === 'complex_wires') return <WireCutDefusalGame {...props} />;
  return <MallBreakerGame {...props} />;
}

// ==================== #8 ABANDONED SHOPPING MALL ====================
function MallBreakerGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const rng = useMemo(() => createGameRng(blueprint.gameId, level, 241), [blueprint.gameId, level]);

  const spec = useMemo(() => {
    const shopNames = ['Food Court', 'Cinema Hall', 'Arcade Wing', 'Escalators', 'Atrium Lights', 'Security Gate'];
    const count = Math.min(shopNames.length, level + 2);
    const values = [15, 20, 25, 30, 35, 40].slice(0, count);
    const breakers = values.map((kw, i) => ({ id: i, name: shopNames[i], kw }));
    // Choose a deterministic subset sum guaranteed reachable
    const chosenIndices = new Set<number>();
    while (chosenIndices.size < Math.max(2, Math.floor(count * 0.6))) {
      chosenIndices.add(Math.floor(rng() * count));
    }
    const target = breakers.filter((b) => chosenIndices.has(b.id)).reduce((s, b) => s + b.kw, 0);
    return { breakers, target, solutionIds: Array.from(chosenIndices) };
  }, [level, rng]);

  const [onIds, setOnIds] = useState<number[]>([]);
  const [msg, setMsg] = useState(`Flip shop breakers ON until total draw equals EXACTLY ${spec.target} kW.`);

  useEffect(() => {
    setOnIds([]);
    setMsg(`Target load: ${spec.target} kW. Exceeding trips the safety alert!`);
  }, [resetCounter, spec.target]);

  useEffect(() => {
    if (hintCounter > 0) {
      const pick = spec.solutionIds[0];
      setMsg(`Hint: Keep "${spec.breakers[pick]?.name} (${spec.breakers[pick]?.kw} kW)" turned ON.`);
    }
  }, [hintCounter, spec]);

  const totalKw = spec.breakers.filter((b) => onIds.includes(b.id)).reduce((s, b) => s + b.kw, 0);
  useEffect(() => {
    onStatusChange?.(`${totalKw}/${spec.target} kW`);
  }, [totalKw, spec.target, onStatusChange]);

  const toggle = (id: number) => {
    playClick(muted);
    setOnIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const engage = () => {
    if (totalKw === spec.target) {
      playPickup(muted);
      setMsg('Exact mall power restored! Main security shutters rise.');
      onWin({ note: `Balanced mall breaker grid at ${spec.target} kW` });
    } else {
      playError(muted);
      setMsg(totalKw > spec.target ? `OVERLOAD! (${totalKw} kW > ${spec.target} kW). Turn a breaker OFF.` : `Underpowered (${totalKw} kW < ${spec.target} kW).`);
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex items-center justify-between text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
        <span className="flex items-center gap-2"><Zap className="w-4 h-4" />Breaker Load Panel</span>
        <span className="font-mono tabular-nums" style={{ color: totalKw > spec.target ? '#F87171' : totalKw === spec.target ? '#4ADE80' : blueprint.theme.accent }}>
          {totalKw} kW / Target {spec.target} kW
        </span>
      </div>
      <div className="h-3 rounded-full bg-black/40 overflow-hidden">
        <div
          className="h-full transition-all"
          style={{
            width: `${Math.min(100, (totalKw / Math.max(1, spec.target)) * 100)}%`,
            backgroundColor: totalKw > spec.target ? '#EF4444' : totalKw === spec.target ? '#4ADE80' : blueprint.theme.accent,
          }}
        />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {spec.breakers.map((b) => {
          const active = onIds.includes(b.id);
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => toggle(b.id)}
              className="min-h-[68px] p-3 rounded-lg border flex flex-col items-center justify-center gap-1 cursor-pointer transition-all"
              style={{
                backgroundColor: active ? 'rgba(167,139,250,0.22)' : 'rgba(255,255,255,0.04)',
                borderColor: active ? blueprint.theme.accent : blueprint.theme.border,
              }}
            >
              <span className="text-xs font-semibold">{b.name}</span>
              <span className="font-mono text-sm font-bold" style={{ color: active ? blueprint.theme.accentAlt : blueprint.theme.muted }}>
                {b.kw} kW · {active ? 'ON' : 'OFF'}
              </span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={engage}
        className="w-full min-h-[46px] rounded-lg text-sm font-semibold cursor-pointer"
        style={{ backgroundColor: totalKw === spec.target ? '#16A34A' : blueprint.theme.accent, color: totalKw === spec.target ? '#FFF' : '#13151B' }}
      >
        Engage Main Shutter
      </button>
      <p className="text-xs opacity-85">{msg}</p>
    </div>
  );
}

// ==================== #21 EMPTY CITY STREET LIGHTS-OUT ====================
function LightsOutStreetGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const size = level <= 2 ? 3 : 4;
  const rng = useMemo(() => createGameRng(blueprint.gameId, level, 263), [blueprint.gameId, level]);

  const applyFlip = (board: boolean[][], r: number, c: number) => {
    const next = board.map((row) => [...row]);
    [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nc >= 0 && nr < next.length && nc < next.length) next[nr][nc] = !next[nr][nc];
    });
    return next;
  };

  // Generate guaranteed solvable puzzle by scrambling from all-OFF using random clicks
  const initData = useMemo(() => {
    let b: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
    const taps = Math.min(5, level);
    const seedClicks: Array<[number, number]> = [];
    for (let i = 0; i < taps; i++) {
      const r = Math.floor(rng() * size);
      const c = Math.floor(rng() * size);
      seedClicks.push([r, c]);
      b = applyFlip(b, r, c);
    }
    if (!b.flat().some(Boolean)) {
      b = applyFlip(b, 0, 0);
      seedClicks.push([0, 0]);
    }
    return { board: b, seedClicks };
  }, [size, level, rng]);

  const [grid, setGrid] = useState<boolean[][]>(initData.board);
  const [msg, setMsg] = useState('Click any streetlamp to toggle it and its 4 neighbors until ALL go dark.');

  useEffect(() => {
    setGrid(initData.board);
    setMsg('Black out every amber streetlamp on the block to reveal the hidden manhole.');
  }, [resetCounter, initData]);

  useEffect(() => {
    if (hintCounter > 0 && initData.seedClicks[0]) {
      const [r, c] = initData.seedClicks[0];
      setMsg(`Hint: Try toggling row ${r + 1}, column ${c + 1} on the initial layout.`);
    }
  }, [hintCounter, initData]);

  const litCount = grid.flat().filter(Boolean).length;
  useEffect(() => {
    onStatusChange?.(`${litCount} Lamps Lit`);
  }, [litCount, onStatusChange]);

  const press = (r: number, c: number) => {
    playClick(muted);
    const next = applyFlip(grid, r, c);
    setGrid(next);
    if (next.flat().every((v) => !v)) {
      playPickup(muted);
      setMsg('Total blackout achieved! Underground manhole slides open.');
      onWin({ note: `Cleared ${size}x${size} City Street blackout` });
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="grid gap-2 w-full max-w-[340px]" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
        {grid.map((row, r) =>
          row.map((on, c) => (
            <button
              key={`${r}-${c}`}
              type="button"
              onClick={() => press(r, c)}
              className="aspect-square rounded-xl border-2 flex items-center justify-center cursor-pointer transition-all"
              style={{
                backgroundColor: on ? '#FBBF24' : '#0E1016',
                borderColor: on ? '#FDE68A' : blueprint.theme.border,
                color: on ? '#111' : '#4B5563',
                boxShadow: on ? '0 0 18px rgba(251,191,36,0.45)' : 'none',
              }}
            >
              <Lightbulb className="w-6 h-6" />
            </button>
          ))
        )}
      </div>
      <p className="text-xs text-center opacity-85">{msg}</p>
    </div>
  );
}

// ==================== #26 DESTROYED SHOPPING COMPLEX WIRE CUTTER ====================
function WireCutDefusalGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const rng = useMemo(() => createGameRng(blueprint.gameId, level, 281), [blueprint.gameId, level]);

  const spec = useMemo(() => {
    const palette = [
      { name: 'Crimson', color: '#EF4444' },
      { name: 'Cobalt', color: '#3B82F6' },
      { name: 'Amber', color: '#F59E0B' },
      { name: 'Emerald', color: '#10B981' },
      { name: 'Violet', color: '#A855F7' },
      { name: 'Silver', color: '#CBD5E1' },
    ];
    const count = Math.min(6, level + 2);
    const wires = palette.slice(0, count);
    const order = [...wires].sort(() => rng() - 0.5);
    return { wires, order };
  }, [level, rng]);

  const [cutNames, setCutNames] = useState<string[]>([]);
  const [msg, setMsg] = useState('Snip the live cables in the exact sequence listed in the Safety Rule.');

  useEffect(() => {
    setCutNames([]);
    setMsg(`Follow the cut order strictly: ${spec.order.map((w) => w.name).join(' → ')}`);
  }, [resetCounter, spec]);

  useEffect(() => {
    if (hintCounter > 0) {
      const next = spec.order[cutNames.length];
      if (next) setMsg(`Hint: Cut the ${next.name} wire next.`);
    }
  }, [hintCounter, spec, cutNames.length]);

  useEffect(() => {
    onStatusChange?.(`${cutNames.length}/${spec.wires.length} Snipped`);
  }, [cutNames.length, spec.wires.length, onStatusChange]);

  const snip = (name: string) => {
    if (cutNames.includes(name)) return;
    const expected = spec.order[cutNames.length]?.name;
    if (name === expected) {
      playClick(muted);
      const next = [...cutNames, name];
      setCutNames(next);
      if (next.length === spec.order.length) {
        playPickup(muted);
        setMsg('All security tripwires safely neutralized!');
        onWin({ note: `Defused ${spec.wires.length}-wire complex relay` });
      } else {
        setMsg(`Clean snip (${name})! Next wire: ${spec.order[next.length].name}.`);
      }
    } else {
      playError(muted);
      setCutNames([]);
      setMsg(`Wrong wire (${name})! Panel sparked and reset — follow the order carefully.`);
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="rounded-lg border p-3 text-xs font-mono" style={{ borderColor: blueprint.theme.border, backgroundColor: 'rgba(0,0,0,0.3)' }}>
        <span className="opacity-70 mr-2">Cut Order:</span>
        {spec.order.map((w, i) => (
          <span key={w.name} className={i < cutNames.length ? 'line-through opacity-40 mr-2' : 'font-bold mr-2'} style={{ color: w.color }}>
            {i + 1}. {w.name}
          </span>
        ))}
      </div>
      <div className="space-y-3">
        {spec.wires.map((w) => {
          const isCut = cutNames.includes(w.name);
          return (
            <button
              key={w.name}
              type="button"
              onClick={() => snip(w.name)}
              disabled={isCut}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-lg border cursor-pointer disabled:opacity-50"
              style={{ borderColor: blueprint.theme.border, backgroundColor: 'rgba(0,0,0,0.22)' }}
            >
              <span className="w-16 text-left text-xs font-semibold" style={{ color: w.color }}>{w.name}</span>
              <div className="flex-1 flex items-center">
                {isCut ? (
                  <div className="w-full flex items-center justify-center gap-2 text-xs text-emerald-400 font-mono">
                    <span className="flex-1 h-1.5 rounded-full" style={{ backgroundColor: w.color, opacity: 0.35 }} />
                    <span>SAFE</span>
                    <span className="flex-1 h-1.5 rounded-full" style={{ backgroundColor: w.color, opacity: 0.35 }} />
                  </div>
                ) : (
                  <div className="w-full h-3 rounded-full" style={{ backgroundColor: w.color }} />
                )}
              </div>
              <Scissors className="w-4 h-4 opacity-70" />
            </button>
          );
        })}
      </div>
      <p className="text-xs opacity-85">{msg}</p>
    </div>
  );
}
