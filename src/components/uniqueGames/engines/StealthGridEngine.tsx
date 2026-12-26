import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Flame, KeyRound, ShieldAlert } from 'lucide-react';
import { TouchDpad } from '../TouchDpad';
import type { UniqueGameEngineProps } from '../types';
import { playClick, playError, playPickup } from '../audio';

/**
 * Handles:
 *  - #3 Underground Prison: Guard searchlight patrol dodge + door switch escape
 *  - #11 Dense Dark Forest: Foggy lantern trail + bear trap snare avoidance
 *  - #19 Swamp and Wetland: Sinking lily-pad Hamiltonian crossing
 *  - #30 Underground Tunnel Network: Flashlight fog-of-war maze + valve seals
 *  - #40 Underground Catacombs: Torch-lighting ossuary maze with mist hazards
 */
export function StealthGridEngine(props: UniqueGameEngineProps) {
  const { engine } = props.blueprint;
  if (engine === 'swamp_lily') return <SwampLilyGame {...props} />;
  return <GridNavigationGame {...props} />;
}

interface GridLevelData {
  w: number;
  h: number;
  start: [number, number];
  exit: [number, number];
  walls: Set<string>;
  hazards: Array<[number, number]>;
  collectibles: Array<[number, number]>;
  switches?: Array<{ pos: [number, number]; door: [number, number] }>;
}

const k = (x: number, y: number) => `${x},${y}`;

function buildGridLevel(engine: string, level: number): GridLevelData {
  const w = 7;
  const h = 6;
  const walls = new Set<string>();
  const hazards: Array<[number, number]> = [];
  const collectibles: Array<[number, number]> = [];
  const switches: Array<{ pos: [number, number]; door: [number, number] }> = [];

  if (engine === 'prison_stealth') {
    // Barred walls with switchable gate near exit
    [
      [2, 1], [2, 2], [2, 4],
      [4, 1], [4, 3], [4, 4],
    ].forEach(([x, y]) => walls.add(k(x, y)));
    switches.push({ pos: [1, 4], door: [4, 2] });
    if (level >= 3) switches.push({ pos: [5, 0], door: [5, 4] });
    hazards.push([1, 2], [3, 1], [3, 4], [5, 2]);
    if (level >= 2) hazards.push([2, 3]);
    if (level >= 4) hazards.push([3, 2], [5, 3]);
    return { w, h, start: [0, 0], exit: [6, 5], walls, hazards, collectibles, switches };
  }

  if (engine === 'forest_trail') {
    [
      [1, 1], [3, 0], [3, 2], [5, 1], [1, 4], [4, 4],
    ].forEach(([x, y]) => walls.add(k(x, y)));
    hazards.push([2, 2], [4, 1]);
    if (level >= 2) hazards.push([2, 4]);
    if (level >= 3) hazards.push([5, 3]);
    if (level >= 4) hazards.push([3, 5]);
    collectibles.push([0, 5]);
    if (level >= 2) collectibles.push([4, 0]);
    if (level >= 4) collectibles.push([6, 2]);
    return { w, h, start: [0, 0], exit: [6, 5], walls, hazards, collectibles };
  }

  if (engine === 'tunnel_flashlight') {
    [
      [1, 0], [1, 1], [1, 3], [1, 4],
      [3, 1], [3, 2], [3, 3], [3, 5],
      [5, 0], [5, 2], [5, 3], [5, 4],
    ].forEach(([x, y]) => walls.add(k(x, y)));
    collectibles.push([2, 0]);
    if (level >= 2) collectibles.push([4, 5]);
    if (level >= 4) collectibles.push([6, 0]);
    return { w, h, start: [0, 0], exit: [6, 5], walls, hazards, collectibles };
  }

  // catacomb_torch
  [
    [2, 0], [2, 2], [2, 4],
    [4, 1], [4, 3], [4, 5],
  ].forEach(([x, y]) => walls.add(k(x, y)));
  collectibles.push([1, 3], [3, 0]);
  if (level >= 2) collectibles.push([5, 2]);
  if (level >= 4) collectibles.push([0, 5]);
  if (level >= 5) collectibles.push([6, 0]);
  hazards.push([3, 3]);
  if (level >= 3) hazards.push([1, 1], [5, 4]);
  return { w, h, start: [0, 0], exit: [6, 5], walls, hazards, collectibles };
}

function GridNavigationGame({ blueprint, level, muted, resetCounter, hintCounter, hintStage = 0, paused = false, onStatusChange, onFeedback, onChecklistChange, onWin }: UniqueGameEngineProps) {
  const { engine } = blueprint;
  const data = useMemo(() => buildGridLevel(engine, level), [engine, level]);
  const isPrison = engine === 'prison_stealth';
  const isFoggy = engine === 'tunnel_flashlight' || engine === 'forest_trail';
  const isCatacomb = engine === 'catacomb_torch';

  const [pos, setPos] = useState<[number, number]>(data.start);
  const [collected, setCollected] = useState<string[]>([]);
  const [visited, setVisited] = useState<Set<string>>(() => new Set([k(data.start[0], data.start[1])]));
  const [flippedSwitches, setFlippedSwitches] = useState<string[]>([]);
  const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState('Use WASD / Arrow Keys / D-Pad to move.');
  const [won, setWon] = useState(false);

  useEffect(() => {
    setPos(data.start);
    setCollected([]);
    setVisited(new Set([k(data.start[0], data.start[1])]));
    setFlippedSwitches([]);
    setWon(false);
    setMsg(
      isPrison
        ? 'Dodge sweeping guard lights, hit the amber gate switch, and reach EXIT.'
        : isCatacomb
          ? 'Walk over every brazier flame to light the catacomb and unlock the arch.'
          : isFoggy
            ? 'Navigate the darkness collecting glowing beacons to reach the exit.'
            : 'Plot a safe route to the exit.'
    );
  }, [resetCounter, data, isPrison, isCatacomb, isFoggy]);

  // Live guard sweep for Prison (beginner-friendly slower pace on Level 1 & pauses cleanly)
  useEffect(() => {
    if (!isPrison || won || paused) return;
    const ms = level === 1 ? 1800 : level === 2 ? 1450 : Math.max(700, 1300 - level * 110);
    const id = window.setInterval(() => setTick((t) => t + 1), ms);
    return () => window.clearInterval(id);
  }, [isPrison, level, won, paused]);

  const nextSwitch = data.switches?.find((s) => !flippedSwitches.includes(k(s.pos[0], s.pos[1])));
  const nextColl = data.collectibles.find((pt) => !collected.includes(k(pt[0], pt[1])));
  const hintGoalKey = nextSwitch
    ? k(nextSwitch.pos[0], nextSwitch.pos[1])
    : nextColl
      ? k(nextColl[0], nextColl[1])
      : k(data.exit[0], data.exit[1]);
  const showHintGlow = hintStage >= 1 || level === 1;

  useEffect(() => {
    if (hintCounter > 0) {
      let tip = 'Head straight to the glowing green EXIT tile in the bottom-right corner!';
      if (nextSwitch) {
        tip = `Aim for the glowing amber switch at column ${nextSwitch.pos[0] + 1}, row ${nextSwitch.pos[1] + 1}.`;
      } else if (nextColl) {
        tip = `Walk to the glowing item at column ${nextColl[0] + 1}, row ${nextColl[1] + 1}.`;
      }
      setMsg(tip);
      onFeedback?.(tip, 'info');
    }
  }, [hintCounter, nextSwitch, nextColl, onFeedback]);

  const activeDoors = useMemo(() => {
    const locked = new Set<string>();
    (data.switches || []).forEach((s) => {
      if (!flippedSwitches.includes(k(s.pos[0], s.pos[1]))) locked.add(k(s.door[0], s.door[1]));
    });
    return locked;
  }, [data.switches, flippedSwitches]);

  const litHazards = useMemo(() => {
    if (!isPrison) return new Set(data.hazards.map((h) => k(h[0], h[1])));
    const active = new Set<string>();
    data.hazards.forEach((h, i) => {
      if ((tick + i) % 2 === 0) active.add(k(h[0], h[1]));
    });
    return active;
  }, [isPrison, data.hazards, tick]);

  const neededDone =
    collected.length >= data.collectibles.length &&
    (!data.switches || flippedSwitches.length >= data.switches.length);

  useEffect(() => {
    if (isPrison) onStatusChange?.(`${flippedSwitches.length}/${data.switches?.length || 0} Switches`);
    else onStatusChange?.(`${collected.length}/${data.collectibles.length} ${isCatacomb ? 'Braziers' : 'Seals'}`);

    const items = [];
    if (data.switches && data.switches.length > 0) {
      items.push({
        id: 'sw',
        label: `Switches (${flippedSwitches.length}/${data.switches.length})`,
        done: flippedSwitches.length >= data.switches.length,
      });
    }
    if (data.collectibles.length > 0) {
      items.push({
        id: 'coll',
        label: `${isCatacomb ? 'Braziers' : 'Beacons'} (${collected.length}/${data.collectibles.length})`,
        done: collected.length >= data.collectibles.length,
      });
    }
    items.push({ id: 'exit', label: 'Reach EXIT tile', done: won });
    onChecklistChange?.(items);
  }, [isPrison, isCatacomb, flippedSwitches.length, collected.length, data.switches, data.collectibles.length, won, onStatusChange, onChecklistChange]);

  const tryMove = useCallback(
    (dx: number, dy: number) => {
      if (won || paused) return;
      const nx = pos[0] + dx;
      const ny = pos[1] + dy;
      if (nx < 0 || ny < 0 || nx >= data.w || ny >= data.h) return;
      const key = k(nx, ny);
      if (data.walls.has(key) || activeDoors.has(key)) {
        playError(muted);
        const err = activeDoors.has(key)
          ? 'That barred door is locked! Step on the amber switch first to unlock it.'
          : 'A solid wall blocks that step — try going around the corridor.';
        setMsg(err);
        onFeedback?.(err, 'error');
        return;
      }
      if (litHazards.has(key)) {
        playError(muted);
        setPos(data.start);
        const err = isPrison
          ? 'Caught in a guard light! Wait one beat until the red tile turns dark, then step across.'
          : 'Stepped onto a hazard tile! Returned safely to start — avoid the red warning icon.';
        setMsg(err);
        onFeedback?.(err, 'error');
        return;
      }

      playClick(muted);
      setPos([nx, ny]);
      setVisited((prev) => new Set([...prev, key]));

      // Switch
      const sw = data.switches?.find((s) => s.pos[0] === nx && s.pos[1] === ny);
      if (sw && !flippedSwitches.includes(key)) {
        playPickup(muted);
        setFlippedSwitches((prev) => [...prev, key]);
        const ok = 'Gate switch flipped! The barred door is now open.';
        setMsg(ok);
        onFeedback?.(ok, 'success');
      }

      // Collectible
      if (data.collectibles.some((c) => c[0] === nx && c[1] === ny) && !collected.includes(key)) {
        playPickup(muted);
        const nextC = [...collected, key];
        setCollected(nextC);
        const ok = isCatacomb
          ? `Brazier lit! (${nextC.length}/${data.collectibles.length})`
          : `Collected beacon! (${nextC.length}/${data.collectibles.length})`;
        setMsg(ok);
        onFeedback?.(ok, 'success');
      }

      // Exit
      if (nx === data.exit[0] && ny === data.exit[1]) {
        const switchesOk = !data.switches || flippedSwitches.length + (sw && !flippedSwitches.includes(key) ? 1 : 0) >= data.switches.length;
        const collOk = collected.length + (data.collectibles.some((c) => c[0] === nx && c[1] === ny) && !collected.includes(key) ? 1 : 0) >= data.collectibles.length;
        if (switchesOk && collOk) {
          setWon(true);
          setMsg('Stage cleared! Escape route secured.');
          onWin({ note: `Completed ${blueprint.name} level ${level}` });
        } else {
          const warn = 'Almost there! Collect every required switch/beacon before escaping.';
          setMsg(warn);
          onFeedback?.(warn, 'info');
        }
      }
    },
    [won, paused, pos, data, activeDoors, litHazards, muted, isPrison, isCatacomb, flippedSwitches, collected, onFeedback, onWin, blueprint.name, level]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused) return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); tryMove(0, -1); }
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); tryMove(0, 1); }
      else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); tryMove(-1, 0); }
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); tryMove(1, 0); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tryMove, paused]);

  return (
    <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div
        className="grid gap-1.5 w-full max-w-[420px]"
        style={{ gridTemplateColumns: `repeat(${data.w}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: data.h * data.w }, (_, i) => {
          const x = i % data.w;
          const y = Math.floor(i / data.w);
          const key = k(x, y);
          const isPlayer = pos[0] === x && pos[1] === y;
          const isExit = data.exit[0] === x && data.exit[1] === y;
          const isWall = data.walls.has(key);
          const isDoor = activeDoors.has(key);
          const isSwitch = data.switches?.some((s) => s.pos[0] === x && s.pos[1] === y && !flippedSwitches.includes(key));
          const isColl = data.collectibles.some((c) => c[0] === x && c[1] === y && !collected.includes(key));
          const isHazard = litHazards.has(key);
          const isHintGoal = showHintGlow && key === hintGoalKey;
          const dist = Math.abs(pos[0] - x) + Math.abs(pos[1] - y);
          const dark = isFoggy && dist > 2 && !visited.has(key) && !isExit && !isHintGoal;

          return (
            <div
              key={key}
              className={`aspect-square rounded-md border flex items-center justify-center text-xs font-bold transition-colors ${
                isHintGoal ? 'ring-2 ring-yellow-300 animate-pulse' : ''
              }`}
              style={{
                backgroundColor: dark
                  ? '#090A0D'
                  : isWall
                    ? '#2F333B'
                    : isDoor
                      ? '#7C2D12'
                      : isHazard
                        ? isPrison ? 'rgba(239,68,68,0.35)' : 'rgba(249,115,22,0.28)'
                        : isExit
                          ? neededDone ? 'rgba(22,163,74,0.45)' : 'rgba(22,163,74,0.18)'
                          : isHintGoal
                            ? 'rgba(250,204,21,0.18)'
                            : 'rgba(255,255,255,0.04)',
                borderColor: isPlayer ? blueprint.theme.accent : isHintGoal ? '#FACC15' : isExit ? '#4ADE80' : blueprint.theme.border,
              }}
            >
              {isPlayer ? (
                <div className="w-5 h-5 rounded-full" style={{ backgroundColor: blueprint.theme.accent }} />
              ) : dark ? null : isDoor ? (
                '#'
              ) : isSwitch ? (
                <KeyRound className="w-4 h-4 text-amber-400" />
              ) : isColl ? (
                isCatacomb ? <Flame className="w-4 h-4 text-orange-400" /> : <KeyRound className="w-4 h-4 text-cyan-300" />
              ) : isHazard ? (
                <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
              ) : isExit ? (
                <span className="text-[9px] text-emerald-300">EXIT</span>
              ) : null}
            </div>
          );
        })}
      </div>

      <TouchDpad onMove={tryMove} accent={blueprint.theme.accent} surface={blueprint.theme.bg} border={blueprint.theme.border} />
      <p className="text-xs text-center opacity-85">{msg}</p>
    </div>
  );
}

// ==================== #19 SWAMP AND WETLAND ====================
function SwampLilyGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const layouts = useMemo(
    () => [
      { w: 4, h: 3, pads: ['0,0','1,0','2,0','3,0','3,1','2,1','1,1','0,1','0,2','1,2','2,2','3,2'], start: [0,0], end: [3,2] },
      { w: 4, h: 4, pads: ['0,0','1,0','2,0','2,1','1,1','0,1','0,2','1,2','2,2','3,2','3,3','2,3'], start: [0,0], end: [2,3] },
      { w: 4, h: 4, pads: ['0,0','0,1','1,1','1,0','2,0','3,0','3,1','2,1','2,2','3,2','3,3','2,3','1,3','1,2'], start: [0,0], end: [1,2] },
      { w: 5, h: 4, pads: ['0,0','1,0','2,0','3,0','4,0','4,1','3,1','2,1','1,1','0,1','0,2','1,2','2,2','3,2','4,2'], start: [0,0], end: [4,2] },
      { w: 5, h: 4, pads: ['0,0','1,0','1,1','0,1','0,2','0,3','1,3','2,3','2,2','1,2','2,1','2,0','3,0','4,0','4,1','3,1','3,2','4,2','4,3','3,3'], start: [0,0], end: [3,3] },
    ],
    []
  );
  const cfg = layouts[level - 1];
  const padSet = useMemo(() => new Set(cfg.pads), [cfg.pads]);
  const [pos, setPos] = useState<[number, number]>([cfg.start[0], cfg.start[1]]);
  const [sunk, setSunk] = useState<Set<string>>(() => new Set([k(cfg.start[0], cfg.start[1])]));
  const [msg, setMsg] = useState('Hop across EVERY green lily pad once and finish on the golden dock!');
  const [won, setWon] = useState(false);

  useEffect(() => {
    setPos([cfg.start[0], cfg.start[1]]);
    setSunk(new Set([k(cfg.start[0], cfg.start[1])]));
    setWon(false);
    setMsg('Visited lily pads sink behind you—cross every pad once to reach the dock.');
  }, [resetCounter, cfg]);

  useEffect(() => {
    if (hintCounter > 0) setMsg(`Hint: ${cfg.pads.length - sunk.size} dry lily pad(s) still remain before docking at the exit.`);
  }, [hintCounter, cfg.pads.length, sunk.size]);

  useEffect(() => {
    onStatusChange?.(`${sunk.size}/${cfg.pads.length} Pads Crossed`);
  }, [sunk.size, cfg.pads.length, onStatusChange]);

  const hop = useCallback(
    (dx: number, dy: number) => {
      if (won) return;
      const nx = pos[0] + dx;
      const ny = pos[1] + dy;
      const nk = k(nx, ny);
      if (!padSet.has(nk) || sunk.has(nk)) {
        playError(muted);
        setMsg(sunk.has(nk) ? 'That lily pad already sank!' : 'Deep bog water—choose a green pad.');
        return;
      }
      playClick(muted);
      const nextSunk = new Set([...sunk, nk]);
      setPos([nx, ny]);
      setSunk(nextSunk);
      if (nx === cfg.end[0] && ny === cfg.end[1]) {
        if (nextSunk.size === cfg.pads.length) {
          setWon(true);
          playPickup(muted);
          setMsg('Dry causeway reached! All marsh pads crossed cleanly.');
          onWin({ note: `Cleared ${cfg.pads.length} sinking lily pads` });
        } else {
          setMsg(`Reached dock early with ${cfg.pads.length - nextSunk.size} pad(s) skipped—press Reset to retry!`);
        }
      }
    },
    [won, pos, padSet, sunk, muted, cfg, onWin]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); hop(0, -1); }
      else if (e.key === 'ArrowDown' || e.key === 's') { e.preventDefault(); hop(0, 1); }
      else if (e.key === 'ArrowLeft' || e.key === 'a') { e.preventDefault(); hop(-1, 0); }
      else if (e.key === 'ArrowRight' || e.key === 'd') { e.preventDefault(); hop(1, 0); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hop]);

  return (
    <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="grid gap-2 w-full max-w-[380px]" style={{ gridTemplateColumns: `repeat(${cfg.w}, minmax(0, 1fr))` }}>
        {Array.from({ length: cfg.w * cfg.h }, (_, i) => {
          const x = i % cfg.w;
          const y = Math.floor(i / cfg.w);
          const nk = k(x, y);
          const exists = padSet.has(nk);
          const isPlayer = pos[0] === x && pos[1] === y;
          const isEnd = cfg.end[0] === x && cfg.end[1] === y;
          const isSunk = sunk.has(nk) && !isPlayer;
          return (
            <button
              key={nk}
              type="button"
              onClick={() => {
                if (Math.abs(pos[0] - x) + Math.abs(pos[1] - y) === 1) hop(x - pos[0], y - pos[1]);
              }}
              className="aspect-square rounded-full border-2 flex items-center justify-center transition-all cursor-pointer"
              style={{
                opacity: exists ? 1 : 0.12,
                backgroundColor: isPlayer ? blueprint.theme.accentAlt : isSunk ? 'rgba(15,23,20,0.4)' : isEnd ? 'rgba(250,204,21,0.35)' : exists ? 'rgba(132,204,22,0.35)' : 'transparent',
                borderColor: isPlayer ? '#FFF' : isEnd ? '#FACC15' : isSunk ? '#334155' : exists ? '#84CC16' : 'transparent',
              }}
            >
              {isPlayer ? <span className="text-xs font-bold text-black">●</span> : isEnd ? <span className="text-[9px] font-bold">DOCK</span> : null}
            </button>
          );
        })}
      </div>
      <TouchDpad onMove={hop} accent={blueprint.theme.accent} surface={blueprint.theme.bg} border={blueprint.theme.border} />
      <p className="text-xs text-center opacity-85">{msg}</p>
    </div>
  );
}
