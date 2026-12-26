import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Compass, Play, Scale, Sparkles, Volume2 } from 'lucide-react';
import type { UniqueGameEngineProps } from '../types';
import { playBell, playClick, playError, playOrganNote, playPickup, playSnap } from '../audio';

/**
 * Handles:
 *  - #22 Abandoned Railway Station: Rotating track switchyard
 *  - #35 Mysterious Underground Bunker: Hydraulic blast-door pipe manifold
 *  - #45 Underground Water Facility: Aqueduct culvert flow routing
 *  - #23 Underground Metro Station: Color-coded non-crossing flow links
 *  - #36 Abandoned Circus & #43 Broken Lighthouse: Mirror/Prism beam bouncer
 *  - #37 Old Theatre: Stage fly-rope rigging & RGB spotlight cues
 *  - #12 Isolated Waterfall & #32 Ancient Cemetery Chapel: Acoustic chime / pipe organ sequence
 *  - #28 Abandoned Construction Site: Tower crane fulcrum torque balance
 *  - #33 Haunted Church: Swinging bell pendulum timing
 *  - #41 Abandoned Ship: Oak helm wheel steering vs ocean swells
 *  - #50 Mysterious Underground City: Grand Astral Sanctuary (rotates district mechanic each level!)
 */
export function TrackOpticsRhythmEngine(props: UniqueGameEngineProps) {
  const { engine } = props.blueprint;

  if (engine === 'underground_city_finale') {
    const mod = props.level;
    if (mod === 1) return <PipeTrackGame {...props} variant="pipes" />;
    if (mod === 2) return <MirrorBeamGame {...props} />;
    if (mod === 3) return <EchoMelodyGame {...props} />;
    if (mod === 4) return <MetroFlowGame {...props} />;
    return <PendulumBellGame {...props} />;
  }

  if (engine === 'railway_switches') return <PipeTrackGame {...props} variant="rail" />;
  if (engine === 'bunker_pipes') return <PipeTrackGame {...props} variant="pipes" />;
  if (engine === 'water_aqueduct') return <PipeTrackGame {...props} variant="water" />;
  if (engine === 'metro_flow') return <MetroFlowGame {...props} />;
  if (engine === 'circus_mirrors' || engine === 'lighthouse_fresnel') return <MirrorBeamGame {...props} />;
  if (engine === 'theatre_rigging') return <TheatreRiggingGame {...props} />;
  if (engine === 'waterfall_chime' || engine === 'chapel_organ') return <EchoMelodyGame {...props} />;
  if (engine === 'crane_balance') return <CraneBalanceGame {...props} />;
  if (engine === 'church_pendulum') return <PendulumBellGame {...props} />;
  return <ShipHelmGame {...props} />;
}

// ==================== #22 RAIL / #35 BUNKER PIPES / #45 AQUEDUCT ====================
function PipeTrackGame({ blueprint, level, muted, resetCounter, hintCounter, hintStage = 0, onStatusChange, onFeedback, onChecklistChange, onWin, variant }: UniqueGameEngineProps & { variant: 'rail' | 'pipes' | 'water' }) {
  // Simple rotatable L/I pipe grid connecting top-left (0,0) -> bottom-right (size-1, size-1)
  const size = level <= 2 ? 3 : 4;
  // Base connections [Top, Right, Bottom, Left]
  const pathCells = useMemo(() => {
    const p: Array<[number, number]> = [];
    for (let x = 0; x < size; x++) p.push([x, 0]);
    for (let y = 1; y < size; y++) p.push([size - 1, y]);
    return p;
  }, [size]);

  const targetRots = useMemo(() => {
    // Track along top row (straight horizontal = 1), corner top-right (bottom+left = 2), right column (straight vertical = 0)
    const map: Record<string, { type: 'I' | 'L'; target: number }> = {};
    pathCells.forEach(([x, y], i) => {
      if (i === size - 1) map[`${x},${y}`] = { type: 'L', target: 2 };
      else if (y === 0) map[`${x},${y}`] = { type: 'I', target: 1 };
      else map[`${x},${y}`] = { type: 'I', target: 0 };
    });
    return map;
  }, [pathCells, size]);

  const [rots, setRots] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    Object.keys(targetRots).forEach((key, idx) => { init[key] = (targetRots[key].target + (idx % 2 === 0 ? 1 : 3)) % 4; });
    return init;
  });
  const [msg, setMsg] = useState(`Click tiles to rotate ${variant === 'rail' ? 'tracks' : 'pipes'} until the line connects START to EXIT.`);

  useEffect(() => {
    const init: Record<string, number> = {};
    Object.keys(targetRots).forEach((key, idx) => { init[key] = (targetRots[key].target + (idx % 2 === 0 ? 1 : 3)) % 4; });
    setRots(init);
    setMsg(`Align all ${Object.keys(targetRots).length} main route tiles from top-left START to bottom-right EXIT.`);
  }, [resetCounter, targetRots]);

  const isTileOk = (key: string) => {
    const spec = targetRots[key];
    if (!spec) return true;
    const r = rots[key] ?? 0;
    return spec.type === 'I' ? r % 2 === spec.target % 2 : r === spec.target;
  };

  const firstBadKey = Object.keys(targetRots).find((key) => !isTileOk(key)) || null;
  const okCount = Object.keys(targetRots).filter(isTileOk).length;
  const totalCount = Object.keys(targetRots).length;
  const showHintGlow = hintStage >= 1 || (level === 1 && okCount < totalCount);

  useEffect(() => {
    if (hintCounter > 0) {
      const tip = 'Tap the glowing misaligned tile(s): top row horizontal (—), top-right corner down (┐), right column vertical (│).';
      setMsg(tip);
      onFeedback?.(tip, 'info');
    }
  }, [hintCounter, onFeedback]);

  useEffect(() => {
    onStatusChange?.(`${okCount}/${totalCount} Connected`);
    onChecklistChange?.([
      { id: 'align', label: `Align route (${okCount}/${totalCount})`, done: okCount === totalCount },
      { id: 'test', label: variant === 'rail' ? 'Test track route' : 'Test flow line', done: okCount === totalCount },
    ]);
  }, [okCount, totalCount, variant, onStatusChange, onChecklistChange]);

  const rotate = (key: string) => {
    playSnap(muted);
    setRots((prev) => ({ ...prev, [key]: ((prev[key] ?? 0) + 1) % 4 }));
  };

  const testLine = () => {
    if (okCount === totalCount) {
      playPickup(muted);
      setMsg(variant === 'rail' ? 'Track clear! Locomotive reaches platform.' : 'Full flow established! Blast door/cistern opens.');
      onWin({ note: `Connected ${size}x${size} ${variant} line` });
    } else {
      playError(muted);
      const err = `${totalCount - okCount} tile(s) are still facing the wrong way. Look for unlit borders and tap to rotate them!`;
      setMsg(err);
      onFeedback?.(err, 'error');
    }
  };

  const lineColor = variant === 'water' ? '#38BDF8' : variant === 'pipes' ? '#10B981' : '#FACC15';

  return (
    <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="grid gap-1.5 w-full max-w-[340px]" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
        {Array.from({ length: size * size }, (_, i) => {
          const x = i % size;
          const y = Math.floor(i / size);
          const key = `${x},${y}`;
          const spec = targetRots[key];
          const ok = spec ? isTileOk(key) : false;
          const isHintTile = showHintGlow && spec && !ok && (hintStage >= 2 || key === firstBadKey);
          const rotDeg = (rots[key] ?? 0) * 90;
          return (
            <button
              key={key}
              type="button"
              disabled={!spec}
              onClick={() => spec && rotate(key)}
              className={`aspect-square rounded-lg border-2 flex items-center justify-center relative cursor-pointer disabled:opacity-35 ${
                isHintTile ? 'ring-2 ring-yellow-300 animate-pulse' : ''
              }`}
              style={{ borderColor: ok ? lineColor : isHintTile ? '#FACC15' : blueprint.theme.border, backgroundColor: isHintTile ? 'rgba(250,204,21,0.12)' : 'rgba(0,0,0,0.28)' }}
            >
              {spec && (
                <svg viewBox="0 0 60 60" className="w-12 h-12 transition-transform" style={{ transform: `rotate(${rotDeg}deg)` }}>
                  {spec.type === 'I' ? (
                    <line x1="30" y1="0" x2="30" y2="60" stroke={ok ? lineColor : '#94A3B8'} strokeWidth="10" />
                  ) : (
                    <path d="M30 0 L30 30 L60 30" fill="none" stroke={ok ? lineColor : '#94A3B8'} strokeWidth="10" strokeLinecap="square" />
                  )}
                </svg>
              )}
              {x === 0 && y === 0 && <span className="absolute top-1 left-1 text-[8px] font-bold text-white">START</span>}
              {x === size - 1 && y === size - 1 && <span className="absolute bottom-1 right-1 text-[8px] font-bold text-emerald-300">EXIT</span>}
            </button>
          );
        })}
      </div>
      <button type="button" onClick={testLine} className="w-full max-w-sm min-h-[46px] rounded-lg text-sm font-semibold cursor-pointer" style={{ backgroundColor: okCount === totalCount ? '#16A34A' : blueprint.theme.accent, color: okCount === totalCount ? '#FFF' : '#111' }}>
        {variant === 'rail' ? 'Dispatch Train' : variant === 'water' ? 'Open Sluice Flow' : 'Pressurize Line'}
      </button>
      <p className="text-xs opacity-85 text-center">{msg}</p>
    </div>
  );
}

// ==================== #23 METRO FLOW CONNECT ====================
function MetroFlowGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const size = 4;
  const pairs = useMemo(() => {
    const base = [
      { id: 'R', color: '#EF4444', a: [0, 0], b: [3, 0] },
      { id: 'B', color: '#38BDF8', a: [0, 1], b: [3, 1] },
      { id: 'G', color: '#4ADE80', a: [0, 2], b: [3, 2] },
      { id: 'Y', color: '#FACC15', a: [0, 3], b: [3, 3] },
    ];
    return base.slice(0, Math.min(4, level <= 1 ? 2 : level <= 3 ? 3 : 4));
  }, [level]);

  const [activeId, setActiveId] = useState<string>(pairs[0].id);
  const [paths, setPaths] = useState<Record<string, string[]>>({});
  const [msg, setMsg] = useState('Tap cells to route each colored Metro line from its left hub to its right hub.');

  useEffect(() => {
    setPaths({});
    setActiveId(pairs[0].id);
    setMsg('Select a colored line above, then tap cells across the grid to connect both matching stations.');
  }, [resetCounter, pairs]);

  useEffect(() => {
    if (hintCounter > 0) setMsg('Hint: Route each colored line straight across its own row to avoid crossing tracks.');
  }, [hintCounter]);

  const connectedCount = pairs.filter((p) => {
    const list = paths[p.id] || [];
    return list.includes(`${p.a[0]},${p.a[1]}`) && list.includes(`${p.b[0]},${p.b[1]}`) && list.length >= 4;
  }).length;

  useEffect(() => {
    onStatusChange?.(`${connectedCount}/${pairs.length} Lines`);
  }, [connectedCount, pairs.length, onStatusChange]);

  const tapCell = (x: number, y: number) => {
    playClick(muted);
    const key = `${x},${y}`;
    setPaths((prev) => {
      const next = { ...prev };
      const cur = new Set(next[activeId] || []);
      if (cur.has(key)) cur.delete(key);
      else cur.add(key);
      next[activeId] = Array.from(cur);
      const done = pairs.filter((p) => {
        const list = next[p.id] || [];
        return list.includes(`${p.a[0]},${p.a[1]}`) && list.includes(`${p.b[0]},${p.b[1]}`) && list.length >= 4;
      }).length;
      if (done === pairs.length) {
        playPickup(muted);
        setMsg('Full Metro transit grid restored!');
        onWin({ note: `Connected all ${pairs.length} Metro subway lines` });
      }
      return next;
    });
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex flex-wrap gap-2">
        {pairs.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setActiveId(p.id)}
            className="px-3.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: activeId === p.id ? p.color : 'transparent', color: activeId === p.id ? '#111' : p.color, borderColor: p.color }}
          >
            Line {p.id}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-2 w-full max-w-[300px]">
        {Array.from({ length: size * size }, (_, i) => {
          const x = i % size;
          const y = Math.floor(i / size);
          const key = `${x},${y}`;
          const hub = pairs.find((p) => (p.a[0] === x && p.a[1] === y) || (p.b[0] === x && p.b[1] === y));
          const painted = pairs.find((p) => (paths[p.id] || []).includes(key));
          return (
            <button
              key={key}
              type="button"
              onClick={() => tapCell(x, y)}
              className="aspect-square rounded-lg border-2 flex items-center justify-center cursor-pointer"
              style={{
                borderColor: hub?.color || painted?.color || blueprint.theme.border,
                backgroundColor: painted ? `${painted.color}44` : 'rgba(0,0,0,0.28)',
              }}
            >
              {hub ? <span className="w-5 h-5 rounded-full" style={{ backgroundColor: hub.color }} /> : null}
            </button>
          );
        })}
      </div>
      <p className="text-xs opacity-85 text-center">{msg}</p>
    </div>
  );
}

// ==================== #36 CIRCUS MIRRORS & #43 LIGHTHOUSE FRESNEL ====================
function MirrorBeamGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  // Single bouncing grid where toggling / vs \ routes laser from (0,0) right -> mirror -> target
  const mirrors = useMemo(() => {
    const configs = [
      [{ id: 'm1', label: 'Mirror A', want: '\\' }],
      [{ id: 'm1', label: 'Mirror A', want: '\\' }, { id: 'm2', label: 'Mirror B', want: '/' }],
      [{ id: 'm1', label: 'Prism A', want: '\\' }, { id: 'm2', label: 'Prism B', want: '/' }, { id: 'm3', label: 'Prism C', want: '\\' }],
      [{ id: 'm1', label: 'Lens A', want: '/' }, { id: 'm2', label: 'Lens B', want: '\\' }, { id: 'm3', label: 'Lens C', want: '\\' }],
      [{ id: 'm1', label: 'Fresnel 1', want: '\\' }, { id: 'm2', label: 'Fresnel 2', want: '/' }, { id: 'm3', label: 'Fresnel 3', want: '\\' }, { id: 'm4', label: 'Fresnel 4', want: '/' }],
    ];
    return configs[level - 1];
  }, [level]);

  const [angles, setAngles] = useState<string[]>(() => mirrors.map((m) => (m.want === '/' ? '\\' : '/')));
  const [msg, setMsg] = useState('Tap each angled mirror/prism to flip between / and \\ until the golden beam strikes the Star Buoy!');

  useEffect(() => {
    setAngles(mirrors.map((m) => (m.want === '/' ? '\\' : '/')));
    setMsg(`Align all ${mirrors.length} mirror angle(s) so the beam hits the target!`);
  }, [resetCounter, mirrors]);

  useEffect(() => {
    if (hintCounter > 0) {
      const idx = mirrors.findIndex((m, i) => angles[i] !== m.want);
      if (idx >= 0) setMsg(`Hint: Flip "${mirrors[idx].label}" to "${mirrors[idx].want}".`);
    }
  }, [hintCounter, mirrors, angles]);

  const okCount = mirrors.filter((m, i) => angles[i] === m.want).length;
  useEffect(() => {
    onStatusChange?.(`${okCount}/${mirrors.length} Angled`);
  }, [okCount, mirrors.length, onStatusChange]);

  const flip = (idx: number) => {
    playSnap(muted);
    setAngles((prev) => {
      const next = [...prev];
      next[idx] = next[idx] === '/' ? '\\' : '/';
      if (mirrors.every((m, i) => next[i] === m.want)) {
        playPickup(muted);
        setMsg('Beam locks onto the target buoy!');
        onWin({ note: `Aligned ${mirrors.length} optical mirrors in ${blueprint.name}` });
      }
      return next;
    });
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex flex-wrap items-center justify-center gap-3 py-4">
        <span className="px-3 py-2 rounded-lg bg-amber-400 text-black text-xs font-bold">LAMP →</span>
        {mirrors.map((m, i) => {
          const ok = angles[i] === m.want;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => flip(i)}
              className="w-20 h-20 rounded-xl border-2 flex flex-col items-center justify-center cursor-pointer transition-all"
              style={{
                borderColor: ok ? '#4ADE80' : blueprint.theme.accent,
                backgroundColor: ok ? 'rgba(22,163,74,0.2)' : 'rgba(255,255,255,0.06)',
              }}
            >
              <span className="text-3xl font-mono font-bold" style={{ color: ok ? '#4ADE80' : blueprint.theme.accent }}>
                {angles[i]}
              </span>
              <span className="text-[10px] opacity-75">{m.label}</span>
            </button>
          );
        })}
        <span className={`px-3 py-2 rounded-lg text-xs font-bold ${okCount === mirrors.length ? 'bg-emerald-500 text-white' : 'bg-white/10 text-white/60'}`}>
          ★ TARGET
        </span>
      </div>
      <p className="text-xs text-center opacity-85">{msg}</p>
    </div>
  );
}

// ==================== #37 OLD THEATRE RIGGING ====================
function TheatreRiggingGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const ropes = useMemo(() => {
    const base = [
      { label: 'Velvet Curtain', target: 80 },
      { label: 'Sky Backdrop', target: 45 },
      { label: 'Forest Flat', target: 65 },
      { label: 'Palace Arch', target: 30 },
    ];
    return base.slice(0, Math.min(4, level === 1 ? 2 : level <= 3 ? 3 : 4));
  }, [level]);
  const [vals, setVals] = useState<number[]>(() => ropes.map(() => 10));
  const [msg, setMsg] = useState('Slide each backstage fly-rope pulley to match the marked stage sheet height.');

  useEffect(() => {
    setVals(ropes.map(() => 10));
    setMsg('Match all painted backdrop heights within ±5% to raise the opening curtain.');
  }, [resetCounter, ropes]);

  useEffect(() => {
    if (hintCounter > 0) setMsg(`Hint: Set "${ropes[0].label}" near ${ropes[0].target}%.`);
  }, [hintCounter, ropes]);

  const ok = ropes.filter((r, i) => Math.abs(vals[i] - r.target) <= 5).length;
  useEffect(() => {
    onStatusChange?.(`${ok}/${ropes.length} Cued`);
  }, [ok, ropes.length, onStatusChange]);

  const raise = () => {
    if (ok === ropes.length) {
      playPickup(muted);
      setMsg('Spotlights flare! Curtain rises to reveal the hidden box seat.');
      onWin({ note: `Aligned ${ropes.length} theatre rigging pulleys` });
    } else {
      playError(muted);
      setMsg('Backdrop heights mismatched! Check the gold cue marks.');
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {ropes.map((r, i) => {
          const good = Math.abs(vals[i] - r.target) <= 5;
          return (
            <div key={r.label} className="rounded-lg border p-3 flex flex-col items-center gap-2" style={{ borderColor: good ? '#4ADE80' : blueprint.theme.border }}>
              <span className="text-xs font-semibold text-center">{r.label}</span>
              <span className="font-mono text-xs" style={{ color: good ? '#4ADE80' : blueprint.theme.accent }}>
                {vals[i]}% / {r.target}%
              </span>
              <input type="range" min={0} max={100} value={vals[i]} onChange={(e) => { playClick(muted); setVals((p) => p.map((x, j) => (j === i ? Number(e.target.value) : x))); }} className="w-full accent-rose-500" />
            </div>
          );
        })}
      </div>
      <button type="button" onClick={raise} className="w-full min-h-[46px] rounded-lg text-sm font-semibold cursor-pointer" style={{ backgroundColor: ok === ropes.length ? '#16A34A' : blueprint.theme.accent, color: '#FFF' }}>
        Raise Curtain
      </button>
      <p className="text-xs opacity-85 text-center">{msg}</p>
    </div>
  );
}

// ==================== #12 WATERFALL CHIME & #32 CHAPEL ORGAN ====================
function EchoMelodyGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const isOrgan = blueprint.engine === 'chapel_organ';
  const keys = isOrgan ? ['C', 'D', 'E', 'F', 'G', 'A'] : ['I', 'II', 'III', 'IV', 'V'];
  const colors = ['#38BDF8', '#A78BFA', '#4ADE80', '#FACC15', '#FB7185', '#F97316'];
  const seqLen = Math.min(7, level + 2);
  const target = useMemo(() => Array.from({ length: seqLen }, (_, i) => (i * 2 + level) % keys.length), [seqLen, level, keys.length]);

  const [entered, setEntered] = useState<number[]>([]);
  const [flashIdx, setFlashIdx] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [msg, setMsg] = useState('Press Play Sequence, then tap the matching keys in exact order.');

  useEffect(() => {
    setEntered([]);
    setPlaying(false);
    setFlashIdx(null);
    setMsg(`Repeat the ${seqLen}-note echoing sequence.`);
  }, [resetCounter, seqLen]);

  useEffect(() => {
    if (hintCounter > 0) setMsg(`Hint: Key order starts with ${target.slice(0, 3).map((idx) => keys[idx]).join(' → ')}.`);
  }, [hintCounter, target, keys]);

  useEffect(() => {
    onStatusChange?.(`${entered.length}/${seqLen} Notes`);
  }, [entered.length, seqLen, onStatusChange]);

  const playDemo = () => {
    if (playing) return;
    setPlaying(true);
    target.forEach((keyIdx, step) => {
      setTimeout(() => { setFlashIdx(keyIdx); playOrganNote(keyIdx, muted); }, step * 480);
      setTimeout(() => setFlashIdx(null), step * 480 + 300);
    });
    setTimeout(() => setPlaying(false), target.length * 480 + 100);
  };

  const pressKey = (idx: number) => {
    if (playing) return;
    playOrganNote(idx, muted);
    const expected = target[entered.length];
    if (idx === expected) {
      const next = [...entered, idx];
      setEntered(next);
      if (next.length === target.length) {
        playPickup(muted);
        setMsg('Harmonic lock unlocked!');
        onWin({ note: `Completed ${seqLen}-note ${blueprint.name} sequence` });
      }
    } else {
      playError(muted);
      setEntered([]);
      setMsg('Wrong tone! Press Play Sequence to listen again.');
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold flex items-center gap-2" style={{ color: blueprint.theme.accent }}>
          <Volume2 className="w-4 h-4" />{isOrgan ? 'Cathedral Pipe Organ' : 'Waterfall Stone Chimes'}
        </span>
        <button type="button" onClick={playDemo} disabled={playing} className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer" style={{ backgroundColor: blueprint.theme.accent, color: '#111' }}>
          <Play className="w-3.5 h-3.5" /> {playing ? 'Playing...' : 'Play Sequence'}
        </button>
      </div>
      <div className="text-xs font-mono opacity-75">
        Target: {target.map((t) => keys[t]).join(' · ')}
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${keys.length}, minmax(0, 1fr))` }}>
        {keys.map((lbl, idx) => (
          <button
            key={lbl}
            type="button"
            onClick={() => pressKey(idx)}
            className="h-24 rounded-xl border-2 font-mono font-bold text-base cursor-pointer transition-transform active:scale-95"
            style={{
              backgroundColor: flashIdx === idx ? colors[idx] : `${colors[idx]}28`,
              borderColor: flashIdx === idx ? '#FFFFFF' : colors[idx],
              color: flashIdx === idx ? '#111' : '#FFF',
            }}
          >
            {lbl}
          </button>
        ))}
      </div>
      <p className="text-xs opacity-85">{msg}</p>
    </div>
  );
}

// ==================== #28 CONSTRUCTION CRANE TORQUE BALANCE ====================
function CraneBalanceGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const leftLoad = level === 1 ? 6 : level === 2 ? 10 : level === 3 ? 12 : level === 4 ? 15 : 18;
  const leftArm = level <= 2 ? 2 : 3;
  const targetTorque = leftLoad * leftArm;

  const [rightLoad, setRightLoad] = useState(2);
  const [rightArm, setRightArm] = useState(2);
  const [msg, setMsg] = useState('Adjust Counterweight & Distance so Left Torque equals Right Torque!');

  useEffect(() => {
    setRightLoad(2);
    setRightArm(2);
    setMsg(`Balance ${leftLoad}T × ${leftArm}m = ${targetTorque} T·m on the right arm!`);
  }, [resetCounter, leftLoad, leftArm, targetTorque]);

  useEffect(() => {
    if (hintCounter > 0) setMsg(`Hint: Try multiplying Weight × Distance to hit exactly ${targetTorque}.`);
  }, [hintCounter, targetTorque]);

  const rightTorque = rightLoad * rightArm;
  const diff = rightTorque - targetTorque;
  const tilt = Math.max(-18, Math.min(18, diff * 0.8));

  useEffect(() => {
    onStatusChange?.(`${rightTorque}/${targetTorque} T·m`);
  }, [rightTorque, targetTorque, onStatusChange]);

  const lockBeam = () => {
    if (diff === 0) {
      playPickup(muted);
      setMsg('Fulcrum perfectly level! Steel beam locked across the chasm.');
      onWin({ note: `Balanced crane beam at ${targetTorque} T·m` });
    } else {
      playError(muted);
      setMsg(diff > 0 ? 'Right side too heavy! Reduce weight or distance.' : 'Left side dipping! Add more counterweight or slide outward.');
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-5" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex items-center justify-between text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
        <span className="flex items-center gap-2"><Scale className="w-4 h-4" />Fulcrum Torque Balance</span>
        <span className="font-mono tabular-nums">L: {targetTorque} | R: {rightTorque}</span>
      </div>
      <div className="h-32 flex flex-col items-center justify-end pb-4">
        <div className="w-full max-w-md h-3 rounded bg-amber-400 relative transition-transform duration-200" style={{ transform: `rotate(${tilt}deg)` }}>
          <div className="absolute -top-9 left-6 px-2 py-1 rounded bg-slate-700 text-xs font-mono font-bold">{leftLoad}T @ {leftArm}m</div>
          <div className="absolute -top-9 right-6 px-2 py-1 rounded bg-orange-500 text-xs font-mono font-bold">{rightLoad}T @ {rightArm}m</div>
        </div>
        <div className="w-0 h-0 border-l-[16px] border-r-[16px] border-b-[26px] border-l-transparent border-r-transparent border-b-yellow-600" />
      </div>
      <div className="grid grid-cols-2 gap-4 text-xs">
        <label className="space-y-1">
          <div className="flex justify-between"><span>Counterweight</span><span className="font-mono">{rightLoad} T</span></div>
          <input type="range" min={1} max={18} value={rightLoad} onChange={(e) => setRightLoad(Number(e.target.value))} className="w-full accent-amber-400" />
        </label>
        <label className="space-y-1">
          <div className="flex justify-between"><span>Hook Distance</span><span className="font-mono">{rightArm} m</span></div>
          <input type="range" min={1} max={6} value={rightArm} onChange={(e) => setRightArm(Number(e.target.value))} className="w-full accent-amber-400" />
        </label>
      </div>
      <button type="button" onClick={lockBeam} className="w-full min-h-[46px] rounded-lg text-sm font-semibold cursor-pointer" style={{ backgroundColor: diff === 0 ? '#16A34A' : blueprint.theme.accent, color: diff === 0 ? '#FFF' : '#181510' }}>
        Lock Steel Girder
      </button>
      <p className="text-xs opacity-85 text-center">{msg}</p>
    </div>
  );
}

// ==================== #33 HAUNTED CHURCH BELL PENDULUM ====================
function PendulumBellGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const goal = Math.min(6, level + 1);
  const [swing, setSwing] = useState(0); // -1..1
  const [hits, setHits] = useState(0);
  const [msg, setMsg] = useState('Tap RING BELL as the brass pendulum sweeps straight through the gold center!');

  useEffect(() => {
    setHits(0);
    setMsg(`Land ${goal} bell strikes inside the golden crest arc!`);
  }, [resetCounter, goal]);

  useEffect(() => {
    let t = 0;
    const speed = 0.045 + level * 0.012;
    const id = window.setInterval(() => { t += speed; setSwing(Math.sin(t)); }, 20);
    return () => window.clearInterval(id);
  }, [level]);

  useEffect(() => {
    if (hintCounter > 0) setMsg('Hint: Press Ring Bell slightly before the pendulum bob reaches the exact center line.');
  }, [hintCounter]);

  useEffect(() => {
    onStatusChange?.(`${hits}/${goal} Tolls`);
  }, [hits, goal, onStatusChange]);

  const strike = () => {
    const windowSize = Math.max(0.18, 0.36 - level * 0.03);
    if (Math.abs(swing) <= windowSize) {
      playBell(muted);
      const next = hits + 1;
      setHits(next);
      if (next >= goal) {
        setMsg('All midnight tolls echoed! Sanctum seal broken.');
        onWin({ note: `Rang ${goal} timed bell tolls` });
      } else {
        setMsg(`Clean toll! ${goal - next} remaining.`);
      }
    } else {
      playError(muted);
      setHits(0);
      setMsg('Missed the crest! Counter reset — time the center pass.');
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-5" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex gap-2">
        {Array.from({ length: goal }, (_, i) => (
          <div key={i} className="w-6 h-6 rounded-full border-2" style={{ backgroundColor: i < hits ? '#FACC15' : 'transparent', borderColor: blueprint.theme.accent }} />
        ))}
      </div>
      <div className="relative w-full max-w-xs h-44 flex justify-center">
        <div className="w-16 h-6 rounded-full bg-amber-400/30 border border-amber-400 absolute bottom-2" />
        <div className="origin-top absolute top-0 flex flex-col items-center" style={{ transform: `rotate(${swing * 48}deg)` }}>
          <div className="w-1.5 h-32 bg-amber-700" />
          <div className="w-9 h-9 rounded-full bg-amber-400 border-2 border-yellow-100 shadow-lg" />
        </div>
      </div>
      <button type="button" onClick={strike} className="w-full max-w-xs min-h-[48px] rounded-lg flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer" style={{ backgroundColor: blueprint.theme.accent, color: '#141118' }}>
        <Bell className="w-4 h-4" /> Ring Bell
      </button>
      <p className="text-xs opacity-85 text-center">{msg}</p>
    </div>
  );
}

// ==================== #41 ABANDONED SHIP HELM WHEEL ====================
function ShipHelmGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const holdNeed = level + 2; // seconds
  const [heading, setHeading] = useState(0); // -50..50 (target = 0 ± 14)
  const [progress, setProgress] = useState(0);
  const [won, setWon] = useState(false);
  const [msg, setMsg] = useState('Steer Left/Right to keep the compass needle inside the green heading arc!');

  useEffect(() => {
    setHeading(16);
    setProgress(0);
    setWon(false);
    setMsg(`Hold course steady for ${holdNeed} seconds against drifting waves.`);
  }, [resetCounter, holdNeed]);

  useEffect(() => {
    if (won) return;
    let tick = 0;
    const id = window.setInterval(() => {
      tick++;
      const swell = Math.sin(tick * 0.14) * (1.2 + level * 0.3);
      setHeading((h) => {
        const nh = Math.max(-50, Math.min(50, h + swell));
        const inBand = Math.abs(nh) <= Math.max(10, 18 - level);
        setProgress((p) => {
          const np = Math.max(0, Math.min(100, p + (inBand ? 100 / (holdNeed * 10) : -3.2)));
          if (np >= 100 && !won) {
            setWon(true);
            playPickup(muted);
            setMsg('Course locked! Captain’s brass cabin unlatches.');
            onWin({ note: `Held Ship helm steady for ${holdNeed}s` });
          }
          return np;
        });
        return nh;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [level, holdNeed, won, muted, onWin]);

  useEffect(() => {
    if (hintCounter > 0) setMsg('Hint: Apply gentle short Left/Right taps whenever the needle drifts past the green arc.');
  }, [hintCounter]);

  useEffect(() => {
    onStatusChange?.(`${Math.round(progress)}% Course Lock`);
  }, [progress, onStatusChange]);

  const turn = (delta: number) => {
    playClick(muted);
    setHeading((h) => Math.max(-50, Math.min(50, h + delta)));
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
        <Compass className="w-4 h-4" /><span>Ship’s Compass Hold</span>
      </div>
      <div className="w-full max-w-md h-8 rounded-full bg-black/40 border relative overflow-hidden" style={{ borderColor: blueprint.theme.border }}>
        <div className="absolute top-0 bottom-0 left-[38%] right-[38%] bg-emerald-400/30 border-x border-emerald-400" />
        <div className="w-2.5 h-full bg-amber-300 absolute transition-all duration-75" style={{ left: `calc(${50 + heading}% - 5px)` }} />
      </div>
      <div className="w-full max-w-md h-3 rounded-full bg-black/40 overflow-hidden">
        <div className="h-full bg-emerald-400 transition-all" style={{ width: `${progress}%` }} />
      </div>
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => turn(-8)} className="min-h-[48px] px-6 rounded-xl border font-bold text-sm cursor-pointer active:scale-95" style={{ borderColor: blueprint.theme.accent, color: blueprint.theme.accent }}>
          ↶ Port (Left)
        </button>
        <Sparkles className="w-6 h-6 opacity-60" />
        <button type="button" onClick={() => turn(8)} className="min-h-[48px] px-6 rounded-xl border font-bold text-sm cursor-pointer active:scale-95" style={{ borderColor: blueprint.theme.accent, color: blueprint.theme.accent }}>
          Starboard (Right) ↷
        </button>
      </div>
      <p className="text-xs opacity-85 text-center">{msg}</p>
    </div>
  );
}
