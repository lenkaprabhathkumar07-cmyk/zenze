import React, { useEffect, useMemo, useState } from 'react';
import { Check, Cog, RotateCcw, RotateCw, Sun, Zap } from 'lucide-react';
import { createGameRng } from '../../../shared/uniqueGames/proof';
import type { UniqueGameEngineProps } from '../types';
import { playClick, playError, playPickup, playSnap } from '../audio';

/**
 * Handles:
 *  - #9 Huge Industrial Factory: Interlocking gear-size mesh assembly
 *  - #10 Massive Vehicle Garage: Fuse swapper + spinning flywheel spark timing
 *  - #44 Ancient Temple: Linked concentric rotating stone sun-dial rings
 *  - #13 Deep Jungle: Canopy totem shadow disc alignment
 */
export function GearAndRingEngine(props: UniqueGameEngineProps) {
  const { engine } = props.blueprint;
  if (engine === 'factory_gears') return <FactoryGearsGame {...props} />;
  if (engine === 'garage_engine') return <GarageEngineGame {...props} />;
  return <LinkedRingsGame {...props} />;
}

// ==================== #9 HUGE INDUSTRIAL FACTORY ====================
function FactoryGearsGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const spec = useMemo(() => {
    const configs = [
      { target: [16], tray: [12, 16, 20, 24] },
      { target: [12, 20], tray: [12, 16, 20, 24] },
      { target: [20, 12, 16], tray: [12, 16, 20, 24] },
      { target: [16, 24, 12], tray: [12, 16, 20, 24] },
      { target: [12, 24, 16, 20], tray: [12, 16, 20, 24] },
    ];
    return configs[level - 1];
  }, [level]);

  const [slots, setSlots] = useState<Array<number | null>>(() => spec.target.map(() => null));
  const [selectedGear, setSelectedGear] = useState<number>(spec.tray[0]);
  const [msg, setMsg] = useState('Pick a tooth size from the brass tray and click each axle peg to mesh the train.');

  useEffect(() => {
    setSlots(spec.target.map(() => null));
    setMsg(`Install ${spec.target.length} matching gear(s) — target tooth pattern: ${spec.target.map((t) => `${t}T`).join(' → ')}`);
  }, [resetCounter, spec]);

  useEffect(() => {
    if (hintCounter > 0) {
      const idx = spec.target.findIndex((t, i) => slots[i] !== t);
      if (idx >= 0) setMsg(`Hint: Axle #${idx + 1} needs the ${spec.target[idx]}T brass gear.`);
    }
  }, [hintCounter, spec, slots]);

  const ok = spec.target.filter((t, i) => slots[i] === t).length;
  useEffect(() => {
    onStatusChange?.(`${ok}/${spec.target.length} Meshed`);
  }, [ok, spec.target.length, onStatusChange]);

  const mount = (idx: number) => {
    playSnap(muted);
    setSlots((prev) => {
      const next = [...prev];
      next[idx] = selectedGear;
      return next;
    });
  };

  const startMotor = () => {
    if (ok === spec.target.length) {
      playPickup(muted);
      setMsg('Gear train spinning smoothly! Overhead factory crane engaged.');
      onWin({ note: `Assembled ${spec.target.length}-gear factory train` });
    } else {
      playError(muted);
      setMsg('Teeth grind! Check the required tooth count for each shaft.');
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-5" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex flex-wrap items-center justify-center gap-3 py-4">
        <div className="w-14 h-14 rounded-full border-4 border-orange-500 flex items-center justify-center text-[10px] font-mono font-bold">DRIVE</div>
        {slots.map((g, i) => {
          const isRight = g === spec.target[i];
          return (
            <button
              key={i}
              type="button"
              onClick={() => mount(i)}
              className="w-20 h-20 rounded-full border-4 border-dashed flex flex-col items-center justify-center cursor-pointer transition-all"
              style={{
                borderColor: isRight ? '#4ADE80' : g ? '#F97316' : blueprint.theme.border,
                borderStyle: g ? 'solid' : 'dashed',
                backgroundColor: isRight ? 'rgba(22,163,74,0.16)' : 'rgba(255,255,255,0.04)',
              }}
            >
              <Cog className={`w-6 h-6 ${ok === spec.target.length ? 'animate-spin' : ''}`} style={{ color: isRight ? '#4ADE80' : blueprint.theme.accent }} />
              <span className="text-[11px] font-mono font-bold">{g ? `${g}T` : `Axle ${i + 1}`}</span>
            </button>
          );
        })}
        <div className="w-14 h-14 rounded-full border-4 border-yellow-400 flex items-center justify-center text-[10px] font-mono font-bold">CRANE</div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        {spec.tray.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => { playClick(muted); setSelectedGear(t); }}
            className="min-h-[44px] px-4 rounded-lg border font-mono text-xs font-bold cursor-pointer"
            style={{
              backgroundColor: selectedGear === t ? blueprint.theme.accent : 'rgba(255,255,255,0.05)',
              color: selectedGear === t ? '#171412' : blueprint.theme.text,
              borderColor: selectedGear === t ? blueprint.theme.accent : blueprint.theme.border,
            }}
          >
            {t}-Tooth Gear
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={startMotor}
        className="w-full min-h-[46px] rounded-lg text-sm font-semibold cursor-pointer"
        style={{ backgroundColor: ok === spec.target.length ? '#16A34A' : blueprint.theme.accent, color: ok === spec.target.length ? '#FFF' : '#171412' }}
      >
        Start Drive Motor
      </button>
      <p className="text-xs opacity-85 text-center">{msg}</p>
    </div>
  );
}

// ==================== #10 MASSIVE VEHICLE GARAGE ====================
function GarageEngineGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const fuseNeeds = useMemo(() => ['10A', '15A', '20A', '30A'].slice(0, Math.min(4, level + 1)), [level]);
  const targetSparks = level <= 2 ? 1 : level <= 4 ? 2 : 3;

  const [installed, setInstalled] = useState<string[]>([]);
  const [angle, setAngle] = useState(0);
  const [sparksHit, setSparksHit] = useState(0);
  const [msg, setMsg] = useState('Install matching AMP fuses first, then tap FIRE SPARK inside the green arc.');

  useEffect(() => {
    setInstalled([]);
    setSparksHit(0);
    setMsg(`Swap ${fuseNeeds.length} blown fuses (${fuseNeeds.join(', ')}), then time ${targetSparks} ignition spark(s).`);
  }, [resetCounter, fuseNeeds, targetSparks]);

  useEffect(() => {
    const id = window.setInterval(() => setAngle((a) => (a + 6 + level * 2) % 360), 35);
    return () => window.clearInterval(id);
  }, [level]);

  useEffect(() => {
    if (hintCounter > 0) {
      if (installed.length < fuseNeeds.length) setMsg(`Hint: Tap the "${fuseNeeds[installed.length]}" fuse button to replace the blown slot.`);
      else setMsg('Hint: Fire Spark when the red needle enters the top green arc (330°–30°).');
    }
  }, [hintCounter, installed.length, fuseNeeds]);

  useEffect(() => {
    onStatusChange?.(installed.length < fuseNeeds.length ? `${installed.length}/${fuseNeeds.length} Fuses` : `${sparksHit}/${targetSparks} Sparks`);
  }, [installed.length, fuseNeeds.length, sparksHit, targetSparks, onStatusChange]);

  const installFuse = (amp: string) => {
    if (installed.includes(amp)) return;
    playSnap(muted);
    setInstalled((prev) => [...prev, amp]);
  };

  const fireSpark = () => {
    if (installed.length < fuseNeeds.length) {
      playError(muted);
      setMsg('Replace all blown fuses first!');
      return;
    }
    const inArc = angle >= 325 || angle <= 35;
    if (inArc) {
      playPickup(muted);
      const next = sparksHit + 1;
      setSparksHit(next);
      if (next >= targetSparks) {
        setMsg('Engine roars to life! Garage roll-up door rises.');
        onWin({ note: `Started V8 garage engine (${targetSparks} sparks timed)` });
      } else {
        setMsg(`Crisp spark! ${targetSparks - next} more to ignite.`);
      }
    } else {
      playError(muted);
      setMsg('Off-timing misfire! Tap right as the needle passes the top green arc.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-center">
      <div className="rounded-xl border p-4 sm:p-5 space-y-3" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
        <div className="text-xs font-semibold" style={{ color: blueprint.theme.accent }}>Fuse Relay Box</div>
        <div className="grid grid-cols-2 gap-2.5">
          {fuseNeeds.map((amp) => {
            const ok = installed.includes(amp);
            return (
              <button
                key={amp}
                type="button"
                onClick={() => installFuse(amp)}
                className="min-h-[56px] rounded-lg border flex items-center justify-between px-4 font-mono text-sm font-bold cursor-pointer"
                style={{
                  backgroundColor: ok ? 'rgba(22,163,74,0.18)' : 'rgba(239,68,68,0.14)',
                  borderColor: ok ? '#4ADE80' : '#EF4444',
                }}
              >
                <span>{amp}</span>
                <span className="text-[10px]">{ok ? 'GOOD' : 'BLOWN'}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs opacity-85">{msg}</p>
      </div>

      <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
        <div className="text-xs font-semibold" style={{ color: blueprint.theme.accentAlt }}>
          Ignition Flywheel ({sparksHit}/{targetSparks})
        </div>
        <div className="relative w-40 h-40 rounded-full border-4 flex items-center justify-center" style={{ borderColor: blueprint.theme.border }}>
          <div className="absolute -top-2 w-12 h-3 rounded-full bg-emerald-400" />
          <div
            className="w-1 h-16 bg-red-500 origin-bottom rounded-full absolute bottom-1/2"
            style={{ transform: `rotate(${angle}deg)` }}
          />
          <div className="w-5 h-5 rounded-full bg-slate-200 z-10" />
        </div>
        <button
          type="button"
          onClick={fireSpark}
          className="w-full min-h-[46px] rounded-lg flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer"
          style={{ backgroundColor: installed.length >= fuseNeeds.length ? '#16A34A' : '#334155', color: '#FFF' }}
        >
          <Zap className="w-4 h-4" /> Fire Spark
        </button>
      </div>
    </div>
  );
}

// ==================== #44 ANCIENT TEMPLE & #13 DEEP JUNGLE ====================
function LinkedRingsGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const isJungle = blueprint.engine === 'jungle_totem';
  const rng = useMemo(() => createGameRng(blueprint.gameId, level, 307), [blueprint.gameId, level]);
  const ringCount = level <= 2 ? 2 : level <= 4 ? 3 : 4;
  const coupled = level >= 2;

  const init = useMemo(() => Array.from({ length: ringCount }, () => 1 + Math.floor(rng() * 3)), [ringCount, rng]);
  const [rings, setRings] = useState<number[]>(init);
  const [won, setWon] = useState(false);
  const [msg, setMsg] = useState('Rotate every carved stone ring until all sun marks align straight North (↑).');

  useEffect(() => {
    setRings(init);
    setWon(false);
    setMsg(coupled ? 'Careful: some rings subtly rotate a neighbor!' : 'Align every glowing sun notch straight up (0°).');
  }, [resetCounter, init, coupled]);

  useEffect(() => {
    if (hintCounter > 0) {
      setMsg('Hint: Align the linked/outer rings first, then twist the unlinked ring straight up.');
    }
  }, [hintCounter]);

  const aligned = rings.filter((r) => r === 0).length;
  useEffect(() => {
    onStatusChange?.(`${aligned}/${ringCount} Rings North`);
  }, [aligned, ringCount, onStatusChange]);

  const rotate = (idx: number, dir: 1 | -1) => {
    if (won) return;
    playSnap(muted);
    setRings((prev) => {
      const next = [...prev];
      next[idx] = (next[idx] + dir + 4) % 4;
      if (coupled && idx === 0 && next.length >= 2) {
        next[1] = (next[1] + (level >= 4 ? -dir : dir) + 4) % 4;
      }
      if (next.every((r) => r === 0)) {
        setWon(true);
        playPickup(muted);
        setMsg(isJungle ? 'Sunbeam strikes the golden totem! Vine gate opens.' : 'Sun beam pierces the sanctuary! Secret chamber opens.');
        onWin({ note: `Aligned ${ringCount}-ring ${blueprint.name} dial` });
      }
      return next;
    });
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
        <Sun className="w-4 h-4" />
        <span>{isJungle ? 'Canopy Sunbeam Totem' : 'Ancient Stone Sun-Dial'} — Align All Notches North ↑</span>
      </div>
      <div className="relative w-56 h-56 flex items-center justify-center">
        <div className="absolute -top-2 w-1 h-28 opacity-40 pointer-events-none" style={{ backgroundColor: blueprint.theme.accent }} />
        <svg viewBox="0 0 240 240" className="w-full h-full">
          {rings.map((step, i) => {
            const rad = 100 - i * 21;
            const ok = step === 0;
            return (
              <g key={i} transform={`rotate(${step * 90} 120 120)`}>
                <circle cx="120" cy="120" r={rad} fill="none" stroke={ok ? '#4ADE80' : isJungle ? '#3F6212' : '#785A28'} strokeWidth="14" />
                <polygon points={`120,${120 - rad - 9} 128,${120 - rad + 5} 112,${120 - rad + 5}`} fill={ok ? '#4ADE80' : blueprint.theme.accent} />
              </g>
            );
          })}
        </svg>
      </div>
      <div className="w-full max-w-sm space-y-2">
        {rings.map((step, i) => (
          <div key={i} className="flex items-center justify-between px-3 py-1.5 rounded-lg border" style={{ borderColor: blueprint.theme.border }}>
            <span className="text-xs font-medium flex items-center gap-1.5">
              {isJungle ? `Totem ${i + 1}` : `Stone Ring ${i + 1}`} {coupled && i === 0 ? '(Linked)' : ''}
              {step === 0 && <Check className="w-3.5 h-3.5 text-emerald-400" />}
            </span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => rotate(i, -1)} className="p-2 rounded border cursor-pointer" style={{ borderColor: blueprint.theme.border }}>
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => rotate(i, 1)} className="p-2 rounded border cursor-pointer" style={{ borderColor: blueprint.theme.border }}>
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs opacity-85">{msg}</p>
    </div>
  );
}
