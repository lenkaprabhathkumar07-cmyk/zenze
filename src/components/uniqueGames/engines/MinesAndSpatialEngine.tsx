import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Flag, Radar } from 'lucide-react';
import { createGameRng } from '../../../shared/uniqueGames/proof';
import { TouchDpad } from '../TouchDpad';
import type { UniqueGameEngineProps } from '../types';
import { playClick, playError, playPickup } from '../audio';

/**
 * Handles:
 *  - #15 Dangerous Cave System: Sonar Echo Gas Minesweep
 *  - #49 Abandoned Military Base: Tactical Radar Ordnance Minesweep
 *  - #16 Underground Mine: Minecart Shunter Sokoban
 *  - #25 Old Warehouse: Forklift Crate Sokoban
 *  - #27 Empty Parking Building: Rush-Hour Sliding Vehicle Unblock
 *  - #17 Snow-Covered Mountain: Glacier Ice-Slide Summit Climber
 */
export function MinesAndSpatialEngine(props: UniqueGameEngineProps) {
  const { engine } = props.blueprint;
  if (engine === 'cave_sonar' || engine === 'military_radar') return <MinesweepGame {...props} />;
  if (engine === 'snow_iceslide') return <IceSlideGame {...props} />;
  if (engine === 'parking_unblock') return <ParkingUnblockGame {...props} />;
  return <SokobanGame {...props} />;
}

// ==================== #15 CAVE & #49 MILITARY MINESWEEP ====================
function MinesweepGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const isMil = blueprint.engine === 'military_radar';
  const size = level <= 2 ? 5 : level <= 4 ? 6 : 7;
  const mineCount = level === 1 ? 3 : level === 2 ? 4 : level === 3 ? 6 : level === 4 ? 7 : 9;

  const board = useMemo(() => {
    const rng = createGameRng(blueprint.gameId, level, 331);
    const mines = new Set<string>();
    while (mines.size < mineCount) {
      const r = Math.floor(rng() * size);
      const c = Math.floor(rng() * size);
      if (r === 0 && c === 0) continue; // keep corner safe
      mines.add(`${r},${c}`);
    }
    const counts = Array.from({ length: size }, (_, r) =>
      Array.from({ length: size }, (_, c) => {
        let n = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (mines.has(`${r + dr},${c + dc}`)) n++;
        return n;
      })
    );
    return { mines, counts };
  }, [blueprint.gameId, level, size, mineCount]);

  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [flagged, setFlagged] = useState<Set<string>>(() => new Set());
  const [flagMode, setFlagMode] = useState(false);
  const [hitBoom, setHitBoom] = useState(false);
  const [msg, setMsg] = useState('Scan safe tiles (numbers count touching hazards). Start at the top-left corner!');

  useEffect(() => {
    setRevealed(new Set());
    setFlagged(new Set());
    setHitBoom(false);
    setMsg(`Clear all ${size * size - mineCount} safe tiles avoiding ${mineCount} ${isMil ? 'mines' : 'gas vents'}.`);
  }, [resetCounter, size, mineCount, isMil]);

  useEffect(() => {
    if (hintCounter > 0) {
      outer: for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const key = `${r},${c}`;
          if (!board.mines.has(key) && !revealed.has(key)) {
            setMsg(`Hint: Row ${r + 1}, Column ${c + 1} is SAFE.`);
            break outer;
          }
        }
      }
    }
  }, [hintCounter, size, board.mines, revealed]);

  const safeTotal = size * size - mineCount;
  useEffect(() => {
    onStatusChange?.(`${revealed.size}/${safeTotal} Cleared`);
  }, [revealed.size, safeTotal, onStatusChange]);

  const floodOpen = (r: number, c: number, startSet: Set<string>) => {
    const stack: Array<[number, number]> = [[r, c]];
    const next = new Set(startSet);
    while (stack.length) {
      const [cr, cc] = stack.pop()!;
      const key = `${cr},${cc}`;
      if (next.has(key) || board.mines.has(key)) continue;
      next.add(key);
      if (board.counts[cr][cc] === 0) {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = cr + dr;
            const nc = cc + dc;
            if (nr >= 0 && nc >= 0 && nr < size && nc < size && !next.has(`${nr},${nc}`)) stack.push([nr, nc]);
          }
        }
      }
    }
    return next;
  };

  const clickTile = (r: number, c: number) => {
    if (hitBoom) return;
    const key = `${r},${c}`;
    if (flagMode) {
      playClick(muted);
      setFlagged((prev) => {
        const n = new Set(prev);
        if (n.has(key)) n.delete(key);
        else n.add(key);
        return n;
      });
      return;
    }
    if (flagged.has(key) || revealed.has(key)) return;
    if (board.mines.has(key)) {
      playError(muted);
      setHitBoom(true);
      setMsg(isMil ? 'Mine triggered! Press Reset to rescan sector.' : 'Gas pocket ruptured! Press Reset to rescan cavern.');
      return;
    }
    playClick(muted);
    const next = floodOpen(r, c, revealed);
    setRevealed(next);
    if (next.size >= safeTotal) {
      playPickup(muted);
      setMsg(isMil ? 'Sector secured! Command bunker unlocked.' : 'Safe cavern trail mapped! Exit revealed.');
      onWin({ note: `Cleared ${size}x${size} ${blueprint.name} sweep` });
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex flex-wrap items-center justify-between w-full max-w-[380px] gap-2 text-xs">
        <span className="flex items-center gap-1.5 font-semibold" style={{ color: blueprint.theme.accent }}>
          <Radar className="w-4 h-4" />{mineCount} Hazards
        </span>
        <button
          type="button"
          onClick={() => setFlagMode((m) => !m)}
          className="px-3 py-1.5 rounded-lg border flex items-center gap-1.5 font-semibold cursor-pointer"
          style={{
            backgroundColor: flagMode ? blueprint.theme.accent : 'transparent',
            color: flagMode ? '#111' : blueprint.theme.text,
            borderColor: blueprint.theme.accent,
          }}
        >
          <Flag className="w-3.5 h-3.5" /> {flagMode ? 'Flag Mode ON' : 'Scan Mode'}
        </button>
      </div>
      <div className="grid gap-1 w-full max-w-[380px]" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
        {Array.from({ length: size * size }, (_, i) => {
          const r = Math.floor(i / size);
          const c = i % size;
          const key = `${r},${c}`;
          const open = revealed.has(key);
          const isMine = board.mines.has(key);
          const isFlag = flagged.has(key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => clickTile(r, c)}
              onContextMenu={(e) => {
                e.preventDefault();
                setFlagged((prev) => {
                  const n = new Set(prev);
                  if (n.has(key)) n.delete(key);
                  else n.add(key);
                  return n;
                });
              }}
              className="aspect-square rounded border flex items-center justify-center font-mono text-xs font-bold cursor-pointer"
              style={{
                backgroundColor: open ? 'rgba(0,0,0,0.35)' : hitBoom && isMine ? 'rgba(239,68,68,0.45)' : 'rgba(255,255,255,0.08)',
                borderColor: open ? blueprint.theme.border : blueprint.theme.accent + '55',
                color: open ? (board.counts[r][c] > 0 ? blueprint.theme.accent : '#4B5563') : '#F87171',
              }}
            >
              {open ? (board.counts[r][c] || '') : hitBoom && isMine ? '!' : isFlag ? '⚑' : ''}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-center opacity-85">{msg}</p>
    </div>
  );
}

// ==================== #17 SNOW-COVERED MOUNTAIN ICE SLIDE ====================
function IceSlideGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const levels = useMemo(
    () => [
      { w: 6, h: 5, start: [0, 0], goal: [4, 2], rocks: ['5,0', '5,4', '4,3', '1,4'] },
      { w: 6, h: 5, start: [0, 0], goal: [3, 3], rocks: ['5,0', '4,4', '3,4', '0,3'] },
      { w: 6, h: 6, start: [0, 0], goal: [4, 4], rocks: ['4,0', '5,2', '2,5', '4,5', '0,2'] },
      { w: 7, h: 6, start: [0, 0], goal: [5, 3], rocks: ['3,0', '3,4', '6,4', '5,2', '1,5'] },
      { w: 7, h: 6, start: [0, 0], goal: [3, 5], rocks: ['6,0', '6,3', '2,3', '2,5', '5,5', '0,4'] },
    ],
    []
  );
  const cfg = levels[level - 1];
  const rockSet = useMemo(() => new Set(cfg.rocks), [cfg.rocks]);
  const [pos, setPos] = useState<[number, number]>([cfg.start[0], cfg.start[1]]);
  const [slides, setSlides] = useState(0);
  const [msg, setMsg] = useState('Slide frictionlessly across ice—you stop only at boulders or edges!');

  useEffect(() => {
    setPos([cfg.start[0], cfg.start[1]]);
    setSlides(0);
    setMsg('Use Arrows / WASD / D-Pad to slide off boulders and land directly on the Summit Flag.');
  }, [resetCounter, cfg]);

  useEffect(() => {
    if (hintCounter > 0) setMsg('Hint: Look backward from the red flag to find which boulder stops you on it.');
  }, [hintCounter]);

  useEffect(() => {
    onStatusChange?.(`${slides} Slides`);
  }, [slides, onStatusChange]);

  const slide = useCallback(
    (dx: number, dy: number) => {
      let [nx, ny] = pos;
      let moved = false;
      while (true) {
        const tx = nx + dx;
        const ty = ny + dy;
        if (tx < 0 || ty < 0 || tx >= cfg.w || ty >= cfg.h || rockSet.has(`${tx},${ty}`)) break;
        nx = tx;
        ny = ty;
        moved = true;
        if (nx === cfg.goal[0] && ny === cfg.goal[1]) break;
      }
      if (!moved) { playError(muted); return; }
      playClick(muted);
      setPos([nx, ny]);
      setSlides((s) => s + 1);
      if (nx === cfg.goal[0] && ny === cfg.goal[1]) {
        playPickup(muted);
        setMsg('Summit flag reached!');
        onWin({ note: `Reached Snow Mountain summit in ${slides + 1} slides` });
      }
    },
    [pos, cfg, rockSet, muted, slides, onWin]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); slide(0, -1); }
      else if (e.key === 'ArrowDown' || e.key === 's') { e.preventDefault(); slide(0, 1); }
      else if (e.key === 'ArrowLeft' || e.key === 'a') { e.preventDefault(); slide(-1, 0); }
      else if (e.key === 'ArrowRight' || e.key === 'd') { e.preventDefault(); slide(1, 0); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slide]);

  return (
    <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="grid gap-1 w-full max-w-[400px]" style={{ gridTemplateColumns: `repeat(${cfg.w}, minmax(0, 1fr))` }}>
        {Array.from({ length: cfg.w * cfg.h }, (_, i) => {
          const x = i % cfg.w;
          const y = Math.floor(i / cfg.w);
          const isPlayer = pos[0] === x && pos[1] === y;
          const isGoal = cfg.goal[0] === x && cfg.goal[1] === y;
          const isRock = rockSet.has(`${x},${y}`);
          return (
            <div
              key={`${x},${y}`}
              className="aspect-square rounded border flex items-center justify-center"
              style={{
                backgroundColor: isRock ? '#334155' : isGoal ? 'rgba(244,63,94,0.28)' : 'rgba(125,211,252,0.14)',
                borderColor: isGoal ? '#F43F5E' : blueprint.theme.border,
              }}
            >
              {isPlayer ? <div className="w-5 h-5 rounded-full bg-white shadow" /> : isRock ? '▲' : isGoal ? '⚑' : null}
            </div>
          );
        })}
      </div>
      <TouchDpad onMove={slide} accent={blueprint.theme.accent} surface={blueprint.theme.bg} border={blueprint.theme.border} />
      <p className="text-xs text-center opacity-85">{msg}</p>
    </div>
  );
}

// ==================== #16 MINE & #25 WAREHOUSE SOKOBAN ====================
function SokobanGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const isMine = blueprint.engine === 'mine_rail_sokoban';
  const configs = useMemo(
    () => [
      { w: 6, h: 4, player: [1, 1], boxes: [[2, 1]], goals: ['4,1'], walls: [] },
      { w: 6, h: 5, player: [1, 2], boxes: [[2, 1], [2, 3]], goals: ['4,1', '4,3'], walls: ['3,2'] },
      { w: 6, h: 5, player: [0, 2], boxes: [[2, 2], [3, 1]], goals: ['4,2', '5,1'], walls: ['3,3', '1,0'] },
      { w: 7, h: 5, player: [1, 2], boxes: [[2, 1], [2, 2], [2, 3]], goals: ['5,1', '5,2', '5,3'], walls: ['4,0', '4,4'] },
      { w: 7, h: 5, player: [0, 2], boxes: [[2, 1], [3, 2], [2, 3]], goals: ['5,1', '5,2', '5,3'], walls: ['4,1', '4,3'] },
    ],
    []
  );
  const cfg = configs[level - 1];
  const wallSet = useMemo(() => new Set(cfg.walls), [cfg.walls]);
  const goalSet = useMemo(() => new Set(cfg.goals), [cfg.goals]);

  const [player, setPlayer] = useState<[number, number]>([cfg.player[0], cfg.player[1]]);
  const [boxes, setBoxes] = useState<Array<[number, number]>>(cfg.boxes.map((b) => [b[0], b[1]]));
  const [msg, setMsg] = useState(isMine ? 'Push every ore minecart onto a glowing yellow rail stop!' : 'Push every wooden crate onto its green dock pad!');

  useEffect(() => {
    setPlayer([cfg.player[0], cfg.player[1]]);
    setBoxes(cfg.boxes.map((b) => [b[0], b[1]]));
    setMsg('Avoid pushing crates into corners unless a target pad sits there.');
  }, [resetCounter, cfg]);

  useEffect(() => {
    if (hintCounter > 0) setMsg('Hint: Reset immediately if a crate touches a dead wall corner without a goal.');
  }, [hintCounter]);

  const onGoal = boxes.filter(([x, y]) => goalSet.has(`${x},${y}`)).length;
  useEffect(() => {
    onStatusChange?.(`${onGoal}/${cfg.goals.length} Parked`);
  }, [onGoal, cfg.goals.length, onStatusChange]);

  const move = useCallback(
    (dx: number, dy: number) => {
      const nx = player[0] + dx;
      const ny = player[1] + dy;
      if (nx < 0 || ny < 0 || nx >= cfg.w || ny >= cfg.h || wallSet.has(`${nx},${ny}`)) { playError(muted); return; }
      const bIdx = boxes.findIndex(([bx, by]) => bx === nx && by === ny);
      let nextBoxes = boxes;
      if (bIdx >= 0) {
        const bx = nx + dx;
        const by = ny + dy;
        if (bx < 0 || by < 0 || bx >= cfg.w || by >= cfg.h || wallSet.has(`${bx},${by}`) || boxes.some(([x, y]) => x === bx && y === by)) {
          playError(muted);
          return;
        }
        nextBoxes = boxes.map((b, i) => (i === bIdx ? [bx, by] : b));
        setBoxes(nextBoxes);
      }
      playClick(muted);
      setPlayer([nx, ny]);
      if (nextBoxes.every(([x, y]) => goalSet.has(`${x},${y}`))) {
        playPickup(muted);
        setMsg(isMine ? 'All ore carts shunted cleanly! Escape rail cleared.' : 'All dock manifests loaded! Hidden trapdoor unlocked.');
        onWin({ note: `Cleared ${cfg.goals.length}-box ${blueprint.name} Sokoban` });
      }
    },
    [player, cfg, wallSet, boxes, muted, goalSet, isMine, onWin, blueprint.name]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); move(0, -1); }
      else if (e.key === 'ArrowDown' || e.key === 's') { e.preventDefault(); move(0, 1); }
      else if (e.key === 'ArrowLeft' || e.key === 'a') { e.preventDefault(); move(-1, 0); }
      else if (e.key === 'ArrowRight' || e.key === 'd') { e.preventDefault(); move(1, 0); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move]);

  return (
    <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="grid gap-1 w-full max-w-[400px]" style={{ gridTemplateColumns: `repeat(${cfg.w}, minmax(0, 1fr))` }}>
        {Array.from({ length: cfg.w * cfg.h }, (_, i) => {
          const x = i % cfg.w;
          const y = Math.floor(i / cfg.w);
          const isPlayer = player[0] === x && player[1] === y;
          const isBox = boxes.some(([bx, by]) => bx === x && by === y);
          const isGoal = goalSet.has(`${x},${y}`);
          const isWall = wallSet.has(`${x},${y}`);
          return (
            <div
              key={`${x},${y}`}
              className="aspect-square rounded border flex items-center justify-center"
              style={{
                backgroundColor: isWall ? '#3A322A' : isGoal ? 'rgba(34,197,94,0.22)' : 'rgba(255,255,255,0.04)',
                borderColor: isGoal ? '#4ADE80' : blueprint.theme.border,
              }}
            >
              {isPlayer ? (
                <div className="w-5 h-5 rounded-full" style={{ backgroundColor: blueprint.theme.accent }} />
              ) : isBox ? (
                <div className="w-7 h-7 rounded border-2" style={{ backgroundColor: isGoal ? '#16A34A' : '#B45309', borderColor: '#FDE68A' }} />
              ) : isGoal ? (
                <span className="text-[9px] text-emerald-300 font-bold">PAD</span>
              ) : null}
            </div>
          );
        })}
      </div>
      <TouchDpad onMove={move} accent={blueprint.theme.accent} surface={blueprint.theme.bg} border={blueprint.theme.border} />
      <p className="text-xs text-center opacity-85">{msg}</p>
    </div>
  );
}

// ==================== #27 EMPTY PARKING BUILDING UNBLOCK ====================
interface CarBlock {
  id: string;
  x: number;
  y: number;
  len: number;
  horiz: boolean;
  color: string;
  isGoal?: boolean;
}

function ParkingUnblockGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const size = 5;
  const initCars: CarBlock[] = useMemo(() => {
    const sets: CarBlock[][] = [
      [{ id: 'RED', x: 0, y: 2, len: 2, horiz: true, color: '#EF4444', isGoal: true }, { id: 'V1', x: 3, y: 1, len: 2, horiz: false, color: '#60A5FA' }],
      [{ id: 'RED', x: 0, y: 2, len: 2, horiz: true, color: '#EF4444', isGoal: true }, { id: 'V1', x: 2, y: 1, len: 2, horiz: false, color: '#38BDF8' }, { id: 'H1', x: 2, y: 0, len: 2, horiz: true, color: '#FBBF24' }],
      [{ id: 'RED', x: 0, y: 2, len: 2, horiz: true, color: '#EF4444', isGoal: true }, { id: 'V1', x: 2, y: 1, len: 2, horiz: false, color: '#38BDF8' }, { id: 'V2', x: 4, y: 1, len: 3, horiz: false, color: '#A78BFA' }],
      [{ id: 'RED', x: 0, y: 2, len: 2, horiz: true, color: '#EF4444', isGoal: true }, { id: 'V1', x: 2, y: 1, len: 2, horiz: false, color: '#38BDF8' }, { id: 'V2', x: 3, y: 2, len: 2, horiz: false, color: '#F59E0B' }, { id: 'H1', x: 0, y: 0, len: 2, horiz: true, color: '#34D399' }],
      [{ id: 'RED', x: 0, y: 2, len: 2, horiz: true, color: '#EF4444', isGoal: true }, { id: 'V1', x: 2, y: 1, len: 2, horiz: false, color: '#38BDF8' }, { id: 'V2', x: 3, y: 0, len: 3, horiz: false, color: '#A78BFA' }, { id: 'H1', x: 0, y: 4, len: 3, horiz: true, color: '#F59E0B' }],
    ];
    return sets[level - 1];
  }, [level]);

  const [cars, setCars] = useState<CarBlock[]>(initCars);
  const [selectedId, setSelectedId] = useState<string>('RED');
  const [msg, setMsg] = useState('Select any car, then slide it along its lane to let the RED sedan exit right!');

  useEffect(() => {
    setCars(initCars);
    setSelectedId('RED');
    setMsg('Clear the middle lane and drive the RED getaway car to the right EXIT!');
  }, [resetCounter, initCars]);

  useEffect(() => {
    if (hintCounter > 0) setMsg('Hint: Slide vertical blocking vans UP or DOWN off row 3 so the red sedan drives straight out.');
  }, [hintCounter]);

  const sel = cars.find((c) => c.id === selectedId) || cars[0];
  useEffect(() => {
    onStatusChange?.(`Selected: ${sel.id}`);
  }, [sel.id, onStatusChange]);

  const occupied = (list: CarBlock[], x: number, y: number, ignoreId: string) =>
    list.some((c) => c.id !== ignoreId && (c.horiz ? y === c.y && x >= c.x && x < c.x + c.len : x === c.x && y >= c.y && y < c.y + c.len));

  const shift = (dir: 1 | -1) => {
    const c = cars.find((x) => x.id === selectedId);
    if (!c) return;
    const nx = c.horiz ? c.x + dir : c.x;
    const ny = c.horiz ? c.y : c.y + dir;
    if (nx < 0 || ny < 0 || (c.horiz ? nx + c.len > size : ny + c.len > size)) { playError(muted); return; }
    const checkX = c.horiz ? (dir > 0 ? nx + c.len - 1 : nx) : nx;
    const checkY = c.horiz ? ny : (dir > 0 ? ny + c.len - 1 : ny);
    if (occupied(cars, checkX, checkY, c.id)) { playError(muted); return; }
    playClick(muted);
    const next = cars.map((x) => (x.id === c.id ? { ...x, x: nx, y: ny } : x));
    setCars(next);
    const red = next.find((x) => x.isGoal);
    if (red && red.x + red.len === size) {
      playPickup(muted);
      setMsg('Exit ramp cleared! Red sedan escapes the garage.');
      onWin({ note: `Cleared Parking Building jam level ${level}` });
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="relative w-full max-w-[340px] aspect-square rounded-lg border-2 p-1" style={{ borderColor: blueprint.theme.border, backgroundColor: '#121418' }}>
        <div className="absolute -right-2 top-[40%] h-[20%] w-2 bg-emerald-400 rounded-r" title="EXIT" />
        <div className="grid grid-cols-5 grid-rows-5 w-full h-full gap-1">
          {Array.from({ length: 25 }, (_, i) => <div key={i} className="rounded bg-white/[0.03]" />)}
        </div>
        {cars.map((car) => (
          <button
            key={car.id}
            type="button"
            onClick={() => { playClick(muted); setSelectedId(car.id); }}
            className="absolute rounded-lg border-2 font-mono text-xs font-bold text-white cursor-pointer transition-all"
            style={{
              left: `${(car.x / size) * 100 + 1}%`,
              top: `${(car.y / size) * 100 + 1}%`,
              width: `${((car.horiz ? car.len : 1) / size) * 100 - 2}%`,
              height: `${((car.horiz ? 1 : car.len) / size) * 100 - 2}%`,
              backgroundColor: car.color,
              borderColor: selectedId === car.id ? '#FFFFFF' : 'rgba(0,0,0,0.4)',
            }}
          >
            {car.isGoal ? 'EXIT →' : car.id}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => shift(-1)} className="min-h-[44px] px-5 rounded-lg border font-semibold text-xs cursor-pointer" style={{ borderColor: blueprint.theme.border }}>
          {sel.horiz ? '← Slide Left' : '↑ Slide Up'}
        </button>
        <button type="button" onClick={() => shift(1)} className="min-h-[44px] px-5 rounded-lg border font-semibold text-xs cursor-pointer" style={{ borderColor: blueprint.theme.accent, color: blueprint.theme.accent }}>
          {sel.horiz ? 'Slide Right →' : 'Slide Down ↓'}
        </button>
      </div>
      <p className="text-xs text-center opacity-85">{msg}</p>
    </div>
  );
}
