import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Beaker, Check, Gauge, Waves } from 'lucide-react';
import { createGameRng } from '../../../shared/uniqueGames/proof';
import type { UniqueGameEngineProps } from '../types';
import { playClick, playError, playPickup } from '../audio';

/**
 * Handles:
 *  - #7 Underground Laboratory: Chemical Reagent pH & Centrifuge Valve Sliders
 *  - #42 Deep-Sea Research Station: Ballast Tank PSI Pressure Equalizer
 *  - #47 Massive Dam Facility: Spillway Hydro-Balance Gate Throttle
 *  - #46 Abandoned Power Plant: Live 3-Phase Oscilloscope Sine Wave Sync
 */
export function ConsoleLabEngine(props: UniqueGameEngineProps) {
  if (props.blueprint.engine === 'power_oscilloscope') {
    return <OscilloscopeSyncGame {...props} />;
  }
  return <ValveConsoleGame {...props} />;
}

// ==================== #7 LAB, #42 DEEP-SEA, #47 DAM ====================
function ValveConsoleGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const { engine } = blueprint;
  const rng = useMemo(() => createGameRng(blueprint.gameId, level, 197), [blueprint.gameId, level]);

  const channels = useMemo(() => {
    const names =
      engine === 'deepsea_ballast'
        ? ['Fore Ballast', 'Aft Ballast', 'Trim Tank', 'Airlock Core']
        : engine === 'dam_hydro'
          ? ['Gate Alpha', 'Gate Center', 'Gate East', 'Turbine Bypass']
          : ['Catalyst', 'Coolant', 'Reagent pH', 'Centrifuge'];
    const unit = engine === 'deepsea_ballast' ? 'PSI' : engine === 'dam_hydro' ? 'm³/s' : '%';
    const count = engine === 'deepsea_ballast' && level === 1 ? 1 : Math.min(4, level === 1 ? 2 : level <= 3 ? 3 : 4);
    return Array.from({ length: count }, (_, i) => ({
      name: names[i],
      unit,
      target: 20 + Math.floor(rng() * 65),
      start: 10 + Math.floor(rng() * 75),
    }));
  }, [engine, level, rng]);

  const tol = level <= 2 ? 6 : level <= 4 ? 4 : 3;
  const [vals, setVals] = useState<number[]>(() => channels.map((c) => c.start));
  const [msg, setMsg] = useState('Slide each valve smoothly until every gauge hits its glowing target bracket.');

  useEffect(() => {
    setVals(channels.map((c) => c.start));
    setMsg(`Align all ${channels.length} gauge(s) within ±${tol} ${channels[0].unit} of their targets.`);
  }, [resetCounter, channels, tol]);

  useEffect(() => {
    if (hintCounter > 0) {
      const bad = channels.findIndex((c, i) => Math.abs(vals[i] - c.target) > tol);
      if (bad >= 0) setMsg(`Hint: Set "${channels[bad].name}" very close to ${channels[bad].target} ${channels[bad].unit}.`);
    }
  }, [hintCounter, channels, vals, tol]);

  const lockedCount = channels.filter((c, i) => Math.abs(vals[i] - c.target) <= tol).length;
  useEffect(() => {
    onStatusChange?.(`${lockedCount}/${channels.length} Calibrated`);
  }, [lockedCount, channels.length, onStatusChange]);

  const handleSlide = (idx: number, raw: number) => {
    setVals((prev) => {
      const next = [...prev];
      const delta = raw - next[idx];
      next[idx] = raw;
      // Subtle cross-channel coupling on levels 3+
      if (level >= 3 && idx + 1 < next.length && Math.abs(delta) >= 2) {
        next[idx + 1] = Math.max(0, Math.min(100, Math.round(next[idx + 1] + delta * 0.22)));
      }
      return next;
    });
  };

  const lockReading = () => {
    if (lockedCount === channels.length) {
      playPickup(muted);
      setMsg(
        engine === 'deepsea_ballast'
          ? 'Hull pressure equalized! Airlock hatch opens.'
          : engine === 'dam_hydro'
            ? 'Spillway flow stabilized! Control room unlocked.'
            : 'Reagent equilibrium achieved! Vault override synthesized.'
      );
      onWin({ note: `Calibrated ${channels.length} ${blueprint.name} gauges` });
    } else {
      playError(muted);
      setMsg(`${channels.length - lockedCount} gauge(s) still outside the ±${tol} target bracket.`);
    }
  };

  const Icon = engine === 'deepsea_ballast' ? Gauge : engine === 'dam_hydro' ? Waves : Beaker;

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-5" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex items-center justify-between text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
        <span className="flex items-center gap-2"><Icon className="w-4 h-4" />{blueprint.mechanicLabel}</span>
        <span className="font-mono tabular-nums">{lockedCount}/{channels.length} Stable</span>
      </div>

      <div className="space-y-4">
        {channels.map((ch, idx) => {
          const v = vals[idx];
          const ok = Math.abs(v - ch.target) <= tol;
          return (
            <div key={ch.name} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  {ch.name}
                  {ok && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                </span>
                <span className="font-mono tabular-nums">
                  <strong style={{ color: ok ? '#4ADE80' : blueprint.theme.accent }}>{v}</strong>
                  <span className="opacity-65"> / Target {ch.target} {ch.unit} (±{tol})</span>
                </span>
              </div>
              <div className="relative h-6 flex items-center">
                <div className="w-full h-2.5 rounded-full bg-black/40 relative overflow-hidden">
                  <div
                    className="absolute top-0 bottom-0 bg-emerald-400/35 border-x border-emerald-400"
                    style={{
                      left: `${Math.max(0, ch.target - tol)}%`,
                      width: `${Math.min(100, tol * 2)}%`,
                    }}
                  />
                  <div
                    className="h-full transition-all duration-75"
                    style={{ width: `${v}%`, backgroundColor: ok ? '#4ADE80' : blueprint.theme.accent }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={v}
                  onChange={(e) => {
                    playClick(muted);
                    handleSlide(idx, Number(e.target.value));
                  }}
                  className="absolute inset-0 w-full opacity-0 cursor-pointer"
                  aria-label={ch.name}
                />
              </div>
            </div>
          );
        })}
      </div>

      {level >= 3 && (
        <p className="text-[11px] opacity-75">Note: Linked system active — adjusting one valve slightly nudges its neighbor.</p>
      )}

      <button
        type="button"
        onClick={lockReading}
        className="w-full min-h-[46px] rounded-lg text-sm font-semibold cursor-pointer"
        style={{ backgroundColor: lockedCount === channels.length ? '#16A34A' : blueprint.theme.accent, color: lockedCount === channels.length ? '#FFF' : '#0C161D' }}
      >
        {engine === 'deepsea_ballast' ? 'Equalize Airlock' : engine === 'dam_hydro' ? 'Engage Turbines' : 'Lock Equilibrium'}
      </button>
      <p className="text-xs opacity-85">{msg}</p>
    </div>
  );
}

// ==================== #46 ABANDONED POWER PLANT OSCILLOSCOPE ====================
function OscilloscopeSyncGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const rng = useMemo(() => createGameRng(blueprint.gameId, level, 223), [blueprint.gameId, level]);
  const target = useMemo(
    () => ({
      freq: 1.5 + Math.round(rng() * 6) * 0.5,
      amp: level === 1 ? 0.75 : 0.4 + Math.round(rng() * 6) * 0.08,
      phase: level <= 2 ? 0 : Math.round(rng() * 12) * 0.5,
    }),
    [level, rng]
  );

  const [freq, setFreq] = useState(2.0);
  const [amp, setAmp] = useState(0.5);
  const [phase, setPhase] = useState(0);
  const [msg, setMsg] = useState('Tune the green wave sliders to match the gold reference sine wave.');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setFreq(level === 1 ? 1.0 : 2.0);
    setAmp(0.5);
    setPhase(0);
    setMsg('Match the live green waveform cleanly onto the gold grid target.');
  }, [resetCounter, level]);

  useEffect(() => {
    if (hintCounter > 0) setMsg(`Hint: Target is roughly Freq ${target.freq}, Amp ${Math.round(target.amp * 100)}%, Phase ${target.phase.toFixed(1)}.`);
  }, [hintCounter, target]);

  const accuracy = useMemo(() => {
    const df = Math.abs(freq - target.freq) / 3.5;
    const da = Math.abs(amp - target.amp) / 0.8;
    const dp = level <= 2 ? 0 : Math.min(Math.abs(phase - target.phase), Math.abs(Math.abs(phase - target.phase) - Math.PI * 2)) / 3.14;
    return Math.max(0, Math.min(100, Math.round((1 - (df * 0.45 + da * 0.35 + dp * 0.25)) * 100)));
  }, [freq, amp, phase, target, level]);

  useEffect(() => {
    onStatusChange?.(`${accuracy}% Sync`);
  }, [accuracy, onStatusChange]);

  useEffect(() => {
    let raf = 0;
    let t = 0;
    const draw = () => {
      const c = canvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#081014';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.strokeStyle = 'rgba(74,222,128,0.1)';
          ctx.lineWidth = 1;
          for (let x = 0; x < c.width; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, c.height); ctx.stroke(); }
          for (let y = 0; y < c.height; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width, y); ctx.stroke(); }
          const mid = c.height / 2;
          const plot = (f: number, a: number, p: number, color: string, width: number) => {
            ctx.beginPath();
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            for (let x = 0; x <= c.width; x += 3) {
              const norm = (x / c.width) * Math.PI * 2;
              const y = mid - Math.sin(norm * f + p + t) * (a * (c.height * 0.4));
              if (x === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
          };
          plot(target.freq, target.amp, target.phase, '#FACC15', 3);
          plot(freq, amp, phase, accuracy >= 93 ? '#4ADE80' : '#38BDF8', 2.5);
        }
      }
      t += 0.04;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [freq, amp, phase, target, accuracy]);

  const engage = () => {
    if (accuracy >= 92) {
      playPickup(muted);
      setMsg('Turbine synchronized with the national grid!');
      onWin({ note: `Synced power plant oscilloscope to ${accuracy}%` });
    } else {
      playError(muted);
      setMsg(`Current match is ${accuracy}%. Align above 92% to lock the turbine!`);
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex items-center justify-between text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
        <span className="flex items-center gap-2"><Activity className="w-4 h-4" />Live Oscilloscope</span>
        <span className="font-mono tabular-nums">Match: {accuracy}%</span>
      </div>
      <canvas ref={canvasRef} width={560} height={170} className="w-full h-40 rounded-lg border" style={{ borderColor: blueprint.theme.border }} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <label className="space-y-1">
          <div className="flex justify-between"><span>Frequency</span><span className="font-mono">{freq.toFixed(1)} Hz</span></div>
          <input type="range" min={1} max={5} step={0.5} value={freq} onChange={(e) => setFreq(Number(e.target.value))} className="w-full accent-emerald-400" />
        </label>
        <label className="space-y-1">
          <div className="flex justify-between"><span>Amplitude</span><span className="font-mono">{Math.round(amp * 100)}%</span></div>
          <input type="range" min={0.2} max={1} step={0.04} value={amp} onChange={(e) => setAmp(Number(e.target.value))} className="w-full accent-emerald-400" />
        </label>
        <label className="space-y-1">
          <div className="flex justify-between"><span>Phase</span><span className="font-mono">{phase.toFixed(1)}</span></div>
          <input type="range" min={0} max={6} step={0.5} value={phase} disabled={level <= 2} onChange={(e) => setPhase(Number(e.target.value))} className="w-full accent-emerald-400 disabled:opacity-40" />
        </label>
      </div>
      <button
        type="button"
        onClick={engage}
        className="w-full min-h-[46px] rounded-lg text-sm font-semibold cursor-pointer"
        style={{ backgroundColor: accuracy >= 92 ? '#16A34A' : blueprint.theme.accent, color: accuracy >= 92 ? '#FFF' : '#0B1114' }}
      >
        Synchronize Generator
      </button>
      <p className="text-xs opacity-85">{msg}</p>
    </div>
  );
}
