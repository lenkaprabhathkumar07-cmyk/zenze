import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Check, Eraser, Flashlight, Play } from 'lucide-react';
import { createGameRng } from '../../../shared/uniqueGames/proof';
import type { UniqueGameEngineProps } from '../types';
import { playClick, playError, playPickup, playTone } from '../audio';

/**
 * Handles:
 *  - #4 Abandoned School: Erasable Chalkboard dust wipe + locker combo keypad
 *  - #31 Abandoned Graveyard: Charcoal moss headstone rubbing + mausoleum lock
 *  - #20 Abandoned Camping Ground: Blinking Flashlight Morse decoder
 *  - #14 Abandoned Mountain Village: Rooftop weathervane compass alignment
 */
export function ChalkAndRubEngine(props: UniqueGameEngineProps) {
  const { engine } = props.blueprint;
  if (engine === 'camp_morse') return <MorseBeaconGame {...props} />;
  if (engine === 'village_vanes') return <WeathervaneGame {...props} />;
  return <RubRevealLockGame {...props} />;
}

// ==================== #4 SCHOOL & #31 GRAVEYARD ====================
function RubRevealLockGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const isGrave = blueprint.engine === 'graveyard_rub';
  const rng = useMemo(() => createGameRng(blueprint.gameId, level, 101), [blueprint.gameId, level]);

  const challenge = useMemo(() => {
    const codeLen = level <= 2 ? 3 : 4;
    const digits = Array.from({ length: codeLen }, () => Math.floor(rng() * 10)).join('');
    const label = isGrave
      ? level === 1 ? `BURIAL ${digits}` : level === 2 ? `CRYPT • ${digits}` : `YEAR ${digits}`
      : level === 1 ? `LOCK = ${digits}` : level === 2 ? `SUM -> ${digits}` : `CODE: ${digits}`;
    return { digits, label, codeLen };
  }, [isGrave, level, rng]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [wipedPct, setWipedPct] = useState(0);
  const [input, setInput] = useState('');
  const [msg, setMsg] = useState(
    isGrave ? 'Drag across the mossy tombstone to rub charcoal and reveal the crypt code.' : 'Drag across the dusty green chalkboard to wipe chalk and read the locker code.'
  );

  const paintOverlay = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = isGrave ? '#3B4248' : '#2C4234';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = isGrave ? 'rgba(90,115,92,0.35)' : 'rgba(255,255,255,0.08)';
      ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 14, 14);
    }
    ctx.fillStyle = isGrave ? '#CBD5E1' : '#E2E8E2';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isGrave ? 'DRAG HERE TO RUB MOSS OFF' : 'DRAG HERE TO WIPE CHALK DUST', canvas.width / 2, canvas.height / 2);
  };

  useEffect(() => {
    setInput('');
    setWipedPct(0);
    setMsg(isGrave ? 'Rub off the moss to uncover the engraved mausoleum code.' : 'Erase the chalkboard dust to uncover the secret locker combination.');
    paintOverlay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetCounter, challenge.digits, isGrave]);

  useEffect(() => {
    if (hintCounter > 0) setMsg(`Hint: The hidden code starts with "${challenge.digits[0]}" and has ${challenge.codeLen} digits.`);
  }, [hintCounter, challenge]);

  useEffect(() => {
    onStatusChange?.(`${wipedPct}% Cleared`);
  }, [wipedPct, onStatusChange]);

  const eraseAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, 28, 0, Math.PI * 2);
    ctx.fill();
    setWipedPct((p) => Math.min(100, p + 4));
  };

  const clearAllOverlay = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setWipedPct(100);
    playClick(muted);
  };

  const pressDigit = (d: string) => {
    playClick(muted);
    if (input.length >= challenge.codeLen) return;
    setInput((prev) => prev + d);
  };

  const handleSubmit = () => {
    if (input === challenge.digits) {
      playPickup(muted);
      setMsg(isGrave ? 'Iron mausoleum padlock clicks open!' : 'Secret locker swings wide open!');
      onWin({ note: `Decoded ${challenge.codeLen}-digit ${isGrave ? 'epitaph' : 'chalkboard'} lock` });
    } else {
      playError(muted);
      setInput('');
      setMsg('Wrong code! Wipe the board clearer and try again.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
      <div className="rounded-xl border p-4 sm:p-5 flex flex-col gap-3" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
        <div className="flex items-center justify-between text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
          <span className="flex items-center gap-2"><Eraser className="w-4 h-4" />{isGrave ? 'Weathered Headstone' : 'Dusty Chalkboard'}</span>
          <button type="button" onClick={clearAllOverlay} className="underline opacity-80 hover:opacity-100 cursor-pointer">Clear All</button>
        </div>
        <div
          className="relative w-full h-44 rounded-lg overflow-hidden border-2 flex items-center justify-center select-none touch-none"
          style={{ backgroundColor: isGrave ? '#16191D' : '#182B20', borderColor: blueprint.theme.border }}
        >
          <span className="font-mono text-2xl sm:text-3xl font-bold tracking-[0.22em]" style={{ color: blueprint.theme.accent }}>
            {challenge.label}
          </span>
          <canvas
            ref={canvasRef}
            width={420}
            height={176}
            className="absolute inset-0 w-full h-full cursor-crosshair"
            onPointerDown={(e) => {
              drawingRef.current = true;
              eraseAt(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (drawingRef.current) eraseAt(e.clientX, e.clientY);
            }}
            onPointerUp={() => { drawingRef.current = false; }}
            onPointerLeave={() => { drawingRef.current = false; }}
          />
        </div>
        <p className="text-xs opacity-85">{msg}</p>
      </div>

      <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center justify-between gap-3" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
        <div className="text-xs font-semibold w-full text-left" style={{ color: blueprint.theme.accent }}>
          {isGrave ? 'Iron Mausoleum Keypad' : 'Secret Locker Combination Dial'}
        </div>
        <div className="w-full py-3 rounded-lg border text-center font-mono text-2xl tracking-[0.4em]" style={{ backgroundColor: 'rgba(0,0,0,0.35)', borderColor: blueprint.theme.border }}>
          {input.padEnd(challenge.codeLen, '·')}
        </div>
        <div className="grid grid-cols-5 gap-2 w-full">
          {['1','2','3','4','5','6','7','8','9','0'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => pressDigit(d)}
              className="h-11 rounded-lg border font-mono text-sm font-bold cursor-pointer active:scale-95"
              style={{ backgroundColor: 'rgba(255,255,255,0.06)', borderColor: blueprint.theme.border }}
            >
              {d}
            </button>
          ))}
        </div>
        <div className="flex gap-2 w-full">
          <button
            type="button"
            onClick={() => setInput('')}
            className="px-4 min-h-[44px] rounded-lg border text-xs font-semibold cursor-pointer"
            style={{ borderColor: blueprint.theme.border }}
          >
            Clear
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="flex-1 min-h-[44px] rounded-lg text-sm font-semibold cursor-pointer"
            style={{ backgroundColor: blueprint.theme.accent, color: '#141414' }}
          >
            Unlock
          </button>
        </div>
      </div>
    </div>
  );
}

// ==================== #20 CAMPING GROUND MORSE ====================
const MORSE_MAP: Record<string, string> = {
  A: '·—', B: '—···', C: '—·—·', D: '—··', E: '·', F: '··—·', G: '——·',
  H: '····', I: '··', L: '·—··', M: '——', N: '—·', O: '———', R: '·—·', S: '···', T: '—',
};

function MorseBeaconGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const words = ['SOS', 'MAP', 'PINE', 'FIRE', 'TRAIL'];
  const target = words[level - 1];
  const [answer, setAnswer] = useState('');
  const [lampOn, setLampOn] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [msg, setMsg] = useState('Press Play Flashlight or decode the visual Morse tape directly below.');

  useEffect(() => {
    setAnswer('');
    setPlaying(false);
    setLampOn(false);
    setMsg(`Decode the ${target.length}-letter ranger flashlight beacon.`);
  }, [resetCounter, target]);

  useEffect(() => {
    if (hintCounter > 0) setMsg(`Hint: The first letter is "${target[0]}" (${MORSE_MAP[target[0]]}).`);
  }, [hintCounter, target]);

  useEffect(() => {
    onStatusChange?.(`${answer.length}/${target.length} Letters`);
  }, [answer.length, target.length, onStatusChange]);

  const playSignal = () => {
    if (playing) return;
    setPlaying(true);
    let t = 0;
    for (const ch of target) {
      const code = MORSE_MAP[ch] || '';
      for (const sym of code) {
        const dur = sym === '·' ? 180 : 420;
        setTimeout(() => {
          setLampOn(true);
          playTone(sym === '·' ? 740 : 580, dur / 1000, 'sine', 0.09, muted);
        }, t);
        setTimeout(() => setLampOn(false), t + dur);
        t += dur + 160;
      }
      t += 360;
    }
    setTimeout(() => setPlaying(false), t);
  };

  const checkWord = () => {
    if (answer.trim().toUpperCase() === target) {
      playPickup(muted);
      setMsg('Beacon matched! Ranger supply lockbox opens.');
      onWin({ note: `Decoded Morse beacon "${target}"` });
    } else {
      playError(muted);
      setMsg('Mismatch! Check each dot and dash carefully against the key.');
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="w-12 h-12 rounded-full border-2 flex items-center justify-center transition-all"
            style={{
              backgroundColor: lampOn ? '#FACC15' : '#1E2119',
              borderColor: blueprint.theme.accent,
              boxShadow: lampOn ? '0 0 28px rgba(250,204,21,0.85)' : 'none',
            }}
          >
            <Flashlight className="w-5 h-5" style={{ color: lampOn ? '#111' : blueprint.theme.accent }} />
          </div>
          <div>
            <div className="text-xs opacity-70">Signal Tape</div>
            <div className="font-mono text-lg font-bold tracking-widest" style={{ color: blueprint.theme.accent }}>
              {target.split('').map((ch) => MORSE_MAP[ch]).join('   ')}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={playSignal}
          disabled={playing}
          className="px-4 min-h-[42px] rounded-lg flex items-center gap-2 text-xs font-semibold cursor-pointer"
          style={{ backgroundColor: blueprint.theme.accent, color: '#141410' }}
        >
          <Play className="w-3.5 h-3.5" /> {playing ? 'Flashing...' : 'Flash Signal'}
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
        {Object.entries(MORSE_MAP).map(([ltr, code]) => (
          <button
            key={ltr}
            type="button"
            onClick={() => {
              playClick(muted);
              if (answer.length < target.length) setAnswer((a) => a + ltr);
            }}
            className="px-2.5 py-1.5 rounded border cursor-pointer hover:opacity-100"
            style={{ borderColor: blueprint.theme.border, backgroundColor: 'rgba(255,255,255,0.04)' }}
          >
            <strong>{ltr}</strong> {code}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={answer}
          maxLength={target.length}
          onChange={(e) => setAnswer(e.target.value.toUpperCase())}
          placeholder={`Type ${target.length} letters`}
          className="flex-1 px-3 py-2.5 rounded-lg border font-mono text-base tracking-[0.25em] uppercase bg-black/30"
          style={{ borderColor: blueprint.theme.border }}
        />
        <button type="button" onClick={() => setAnswer('')} className="px-3 rounded-lg border text-xs cursor-pointer" style={{ borderColor: blueprint.theme.border }}>
          Clear
        </button>
        <button type="button" onClick={checkWord} className="px-5 rounded-lg text-xs font-semibold cursor-pointer" style={{ backgroundColor: '#16A34A', color: '#FFF' }}>
          Verify
        </button>
      </div>
      <p className="text-xs opacity-85">{msg}</p>
    </div>
  );
}

// ==================== #14 MOUNTAIN VILLAGE WEATHERVANES ====================
const DIRS = ['N', 'E', 'S', 'W'] as const;

function WeathervaneGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const configs = useMemo(
    () => [
      [{ name: 'Baker Roof', clue: 'Faces North ridge', target: 0 }, { name: 'Mill Roof', clue: 'Faces East sunrise', target: 1 }],
      [{ name: 'North Cabin', clue: 'Opposite South', target: 0 }, { name: 'Chapel Vane', clue: 'Faces West', target: 3 }, { name: 'Inn Roof', clue: 'Same as East', target: 1 }],
      [{ name: 'Cottage 1', clue: 'East', target: 1 }, { name: 'Cottage 2', clue: 'South', target: 2 }, { name: 'Cottage 3', clue: 'West', target: 3 }, { name: 'Tower', clue: 'North', target: 0 }],
      [{ name: 'East Ridge', clue: '90° CW from North', target: 1 }, { name: 'West Ridge', clue: '90° CCW from North', target: 3 }, { name: 'Gatehouse', clue: 'South', target: 2 }, { name: 'Barn', clue: 'Opposite South', target: 0 }],
      [{ name: 'Pine Loft', clue: 'North', target: 0 }, { name: 'Store', clue: 'East', target: 1 }, { name: 'Lodge', clue: 'West', target: 3 }, { name: 'Smithy', clue: 'South', target: 2 }, { name: 'Belltower', clue: 'Opposite West', target: 1 }],
    ],
    []
  );
  const vanes = configs[level - 1];
  const [angles, setAngles] = useState<number[]>(() => vanes.map((v) => (v.target + 2) % 4));
  const [won, setWon] = useState(false);
  const [msg, setMsg] = useState('Tap each rooftop weathervane to rotate it clockwise until it matches its storm note.');

  useEffect(() => {
    setAngles(vanes.map((v) => (v.target + 2) % 4));
    setWon(false);
    setMsg('Align every rooftop weathervane to the wind ledger clue.');
  }, [resetCounter, vanes]);

  useEffect(() => {
    if (hintCounter > 0) {
      const idx = vanes.findIndex((v, i) => angles[i] !== v.target);
      if (idx >= 0) setMsg(`Hint: ${vanes[idx].name} must point ${DIRS[vanes[idx].target]}.`);
    }
  }, [hintCounter, vanes, angles]);

  const okCount = vanes.filter((v, i) => angles[i] === v.target).length;
  useEffect(() => {
    onStatusChange?.(`${okCount}/${vanes.length} Aligned`);
  }, [okCount, vanes.length, onStatusChange]);

  const rotate = (idx: number) => {
    if (won) return;
    playClick(muted);
    setAngles((prev) => {
      const next = [...prev];
      next[idx] = (next[idx] + 1) % 4;
      return next;
    });
  };

  const ringBell = () => {
    if (okCount < vanes.length) {
      playError(muted);
      setMsg('Some weathervanes are still facing the wrong bearing!');
      return;
    }
    setWon(true);
    playPickup(muted);
    setMsg('Curfew bell rings clear across the valley!');
    onWin({ note: `Aligned all ${vanes.length} Mountain Village weathervanes` });
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {vanes.map((v, i) => {
          const ok = angles[i] === v.target;
          return (
            <button
              key={v.name}
              type="button"
              onClick={() => rotate(i)}
              className="p-3.5 rounded-xl border flex flex-col items-center gap-2 cursor-pointer transition-all"
              style={{
                backgroundColor: ok ? 'rgba(56,189,248,0.16)' : 'rgba(255,255,255,0.04)',
                borderColor: ok ? '#7DD3FC' : blueprint.theme.border,
              }}
            >
              <span className="text-xs font-semibold">{v.name}</span>
              <span
                className="text-2xl font-bold transition-transform inline-block"
                style={{ transform: `rotate(${angles[i] * 90}deg)`, color: ok ? '#4ADE80' : blueprint.theme.accent }}
              >
                ↑
              </span>
              <span className="text-xs font-mono font-bold">{DIRS[angles[i]]}</span>
              <span className="text-[10px] opacity-75 text-center">{v.clue}</span>
              {ok && <Check className="w-3.5 h-3.5 text-emerald-400" />}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={ringBell}
        disabled={won}
        className="w-full min-h-[46px] rounded-lg flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer"
        style={{ backgroundColor: okCount === vanes.length ? '#16A34A' : blueprint.theme.accent, color: okCount === vanes.length ? '#FFF' : '#161A20' }}
      >
        <Bell className="w-4 h-4" /> Ring Curfew Bell
      </button>
      <p className="text-xs opacity-85">{msg}</p>
    </div>
  );
}
