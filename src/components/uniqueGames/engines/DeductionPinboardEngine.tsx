import React, { useEffect, useMemo, useState } from 'react';
import { Check, Link2, RotateCcw, Search } from 'lucide-react';
import { createGameRng } from '../../../shared/uniqueGames/proof';
import type { UniqueGameEngineProps } from '../types';
import { playClick, playError, playPickup } from '../audio';

/**
 * Handles:
 *  - #2 Haunted Hospital: Patient Chart Evidence Pinboard matching
 *  - #24 Abandoned Airport: Split-Flap Flight Gate Matcher
 *  - #18 Desert Ghost Town: Sheriff Sundown Witness Timeline ordering
 *  - #29 Old Residential Colony: Apartment Window Light Nonogram grid
 *  - #38 Abandoned Museum: Side-by-Side SVG Forgery Anomaly Spotter
 */
export function DeductionPinboardEngine(props: UniqueGameEngineProps) {
  const { engine } = props.blueprint;
  if (engine === 'ghost_timeline') return <TimelineOrderGame {...props} />;
  if (engine === 'colony_windows') return <ColonyWindowsGame {...props} />;
  if (engine === 'museum_spotter') return <MuseumSpotterGame {...props} />;
  return <EvidenceLinkGame {...props} />;
}

// ==================== #2 HOSPITAL & #24 AIRPORT ====================
function EvidenceLinkGame({ blueprint, level, muted, resetCounter, hintCounter, hintStage = 0, onStatusChange, onFeedback, onChecklistChange, onWin }: UniqueGameEngineProps) {
  const isAirport = blueprint.engine === 'airport_radar';
  const rng = useMemo(() => createGameRng(blueprint.gameId, level, 37), [blueprint.gameId, level]);

  const pairs = useMemo(() => {
    const hospitalPool = [
      { id: 'p1', left: 'Patient #104 · Fever', right: 'Ward A · Midnight Chart' },
      { id: 'p2', left: 'Patient #219 · Amnesia', right: 'Ward B · Missing ID Slip' },
      { id: 'p3', left: 'Patient #302 · Bruised Wrist', right: 'Ward C · Basement Stair Log' },
      { id: 'p4', left: 'Patient #411 · Sedated', right: 'Surgical Wing · Unlogged Vial' },
      { id: 'p5', left: 'Patient #508 · Vanished', right: 'Records Vault · Torn Transfer' },
    ];
    const airportPool = [
      { id: 'f1', left: 'Flight ZN-102 · Storm', right: 'Gate A4 · North Runway' },
      { id: 'f2', left: 'Flight CR-408 · Cargo', right: 'Gate B2 · Hangar Taxiway' },
      { id: 'f3', left: 'Flight NV-711 · Diverted', right: 'Gate C1 · West Holding' },
      { id: 'f4', left: 'Flight AX-019 · VIP', right: 'Gate D3 · Private Apron' },
      { id: 'f5', left: 'Flight MR-990 · Ghost', right: 'Gate E5 · Tower Emergency' },
    ];
    const pool = isAirport ? airportPool : hospitalPool;
    const count = Math.min(pool.length, level + 1);
    const chosen = pool.slice(0, count);
    const rightShuffled = [...chosen].sort(() => rng() - 0.5);
    return { left: chosen, right: rightShuffled };
  }, [isAirport, level, rng]);

  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [msg, setMsg] = useState(
    isAirport ? 'Select a Flight ID, then link it to its verified Boarding Gate.' : 'Select a Patient Record, then pin it to its matching Ward Note.'
  );

  useEffect(() => {
    setSelectedLeft(null);
    setMatchedIds([]);
    setMsg(isAirport ? 'Select a Flight ID on the left, then link its matching Gate on the right.' : 'Select a Patient Chart on the left, then connect its matching Clue on the right.');
  }, [resetCounter, pairs, isAirport]);

  const nextHintPair = pairs.left.find((p) => !matchedIds.includes(p.id)) || null;
  const shouldHighlightLeft = hintStage >= 1 || (level === 1 && matchedIds.length === 0);
  const shouldHighlightRight = hintStage >= 2;

  useEffect(() => {
    if (hintCounter > 0 && nextHintPair) {
      const tip =
        hintStage >= 2
          ? `Connect glowing "${nextHintPair.left}" → "${nextHintPair.right}".`
          : `Start with the highlighted card "${nextHintPair.left}" on the left.`;
      setMsg(tip);
      onFeedback?.(tip, 'info');
    }
  }, [hintCounter, nextHintPair, hintStage, onFeedback]);

  useEffect(() => {
    onStatusChange?.(`${matchedIds.length}/${pairs.left.length} Linked`);
    onChecklistChange?.(
      pairs.left.map((p) => ({
        id: p.id,
        label: p.left.split('·')[0].trim(),
        done: matchedIds.includes(p.id),
      }))
    );
  }, [matchedIds, pairs.left, onStatusChange, onChecklistChange]);

  const handleRightClick = (rightId: string) => {
    if (!selectedLeft) {
      const tip = 'Pick an unlinked card in the left column first so it glows.';
      setMsg(tip);
      onFeedback?.(tip, 'info');
      return;
    }
    if (selectedLeft === rightId) {
      playPickup(muted);
      const next = [...matchedIds, rightId];
      setMatchedIds(next);
      setSelectedLeft(null);
      if (next.length === pairs.left.length) {
        setMsg(isAirport ? 'All departures cleared! Runway unlocked.' : 'Evidence board complete! Missing archive revealed.');
        onWin({ note: `Linked all ${pairs.left.length} evidence pairs` });
      } else {
        const ok = 'Match confirmed! Great job — keep linking the remaining records.';
        setMsg(ok);
        onFeedback?.(ok, 'success');
      }
    } else {
      playError(muted);
      const err = isAirport
        ? 'That gate does not match the selected flight log. Check the flight code and try again.'
        : 'That ward note does not match the selected patient chart. Tap 💡 Hint for a glowing clue!';
      setMsg(err);
      onFeedback?.(err, 'error');
      setSelectedLeft(null);
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex items-center justify-between text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
        <span className="flex items-center gap-2">
          <Link2 className="w-4 h-4" />
          {isAirport ? 'Split-Flap Departure Board' : 'Evidence Pinboard'}
        </span>
        <span className="font-mono tabular-nums">{matchedIds.length}/{pairs.left.length} Verified</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2.5">
          {pairs.left.map((item) => {
            const done = matchedIds.includes(item.id);
            const active = selectedLeft === item.id;
            const hintGlow = shouldHighlightLeft && nextHintPair?.id === item.id && !done && !active;
            return (
              <button
                key={item.id}
                type="button"
                disabled={done}
                onClick={() => {
                  playClick(muted);
                  setSelectedLeft(active ? null : item.id);
                }}
                className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-lg border-2 flex items-center justify-between text-xs font-medium cursor-pointer transition-all text-left ${
                  hintGlow ? 'ring-2 ring-yellow-300 animate-pulse' : ''
                }`}
                style={{
                  backgroundColor: done ? 'rgba(22,163,74,0.16)' : active ? blueprint.theme.accent : hintGlow ? 'rgba(250,204,21,0.12)' : 'rgba(255,255,255,0.04)',
                  color: done ? '#4ADE80' : active ? '#0F171A' : blueprint.theme.text,
                  borderColor: done ? '#4ADE80' : active ? blueprint.theme.accent : hintGlow ? '#FACC15' : blueprint.theme.border,
                }}
              >
                <span>{item.left}</span>
                {done && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          {pairs.right.map((item) => {
            const done = matchedIds.includes(item.id);
            const hintGlow = shouldHighlightRight && nextHintPair?.id === item.id && !done;
            return (
              <button
                key={item.id}
                type="button"
                disabled={done}
                onClick={() => handleRightClick(item.id)}
                className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-lg border-2 flex items-center justify-between text-xs font-medium cursor-pointer transition-all text-left ${
                  hintGlow ? 'ring-2 ring-yellow-300 animate-pulse' : ''
                }`}
                style={{
                  backgroundColor: done ? 'rgba(22,163,74,0.16)' : hintGlow ? 'rgba(250,204,21,0.12)' : 'rgba(255,255,255,0.04)',
                  color: done ? '#4ADE80' : blueprint.theme.text,
                  borderColor: done ? '#4ADE80' : hintGlow ? '#FACC15' : selectedLeft ? blueprint.theme.accent : blueprint.theme.border,
                }}
              >
                <span>{item.right}</span>
                {done && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-xs rounded-lg border px-3 py-2" style={{ borderColor: blueprint.theme.border, backgroundColor: 'rgba(0,0,0,0.2)' }}>
        {msg}
      </p>
    </div>
  );
}

// ==================== #18 DESERT GHOST TOWN ====================
function TimelineOrderGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const rng = useMemo(() => createGameRng(blueprint.gameId, level, 59), [blueprint.gameId, level]);

  const orderedEvents = useMemo(() => {
    const all = [
      { id: 1, time: '6:15 AM', label: 'Stagecoach enters canyon road' },
      { id: 2, time: '9:30 AM', label: 'Assay clerk locks gold scales' },
      { id: 3, time: '12:00 PM', label: 'Sheriff rings noon bell' },
      { id: 4, time: '3:45 PM', label: 'Telegraph wire snapped north of bank' },
      { id: 5, time: '6:10 PM', label: 'Saloon lantern flickers out' },
      { id: 6, time: '8:00 PM', label: 'Outlaw rides past Jailhouse gate' },
    ];
    return all.slice(0, Math.min(all.length, level + 2));
  }, [level]);

  const initialCards = useMemo(() => {
    const arr = [...orderedEvents];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    if (arr.every((c, i) => c.id === orderedEvents[i].id) && arr.length >= 2) {
      [arr[0], arr[1]] = [arr[1], arr[0]];
    }
    return arr;
  }, [orderedEvents, rng]);

  const [cards, setCards] = useState(initialCards);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [msg, setMsg] = useState('Tap two event cards to swap them from earliest (top) to latest (bottom).');

  useEffect(() => {
    setCards(initialCards);
    setSelectedIdx(null);
    setMsg('Order the desert town witness cards from earliest morning event to nightfall.');
  }, [resetCounter, initialCards]);

  useEffect(() => {
    if (hintCounter > 0) {
      const badIdx = cards.findIndex((c, i) => c.id !== orderedEvents[i].id);
      if (badIdx >= 0) setMsg(`Hint: Slot ${badIdx + 1} should be "${orderedEvents[badIdx].label}" (${orderedEvents[badIdx].time}).`);
    }
  }, [hintCounter, cards, orderedEvents]);

  const rightCount = cards.filter((c, i) => c.id === orderedEvents[i].id).length;
  useEffect(() => {
    onStatusChange?.(`${rightCount}/${orderedEvents.length} In Order`);
  }, [rightCount, orderedEvents.length, onStatusChange]);

  const handleCardTap = (idx: number) => {
    playClick(muted);
    if (selectedIdx === null) {
      setSelectedIdx(idx);
      return;
    }
    if (selectedIdx === idx) {
      setSelectedIdx(null);
      return;
    }
    const next = [...cards];
    [next[selectedIdx], next[idx]] = [next[idx], next[selectedIdx]];
    setCards(next);
    setSelectedIdx(null);
    const correct = next.filter((c, i) => c.id === orderedEvents[i].id).length;
    if (correct === orderedEvents.length) {
      playPickup(muted);
      setMsg('Alibi timeline verified! Sheriff’s safe unlatches.');
      onWin({ note: `Solved ${orderedEvents.length}-card Ghost Town timeline` });
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-3" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex items-center justify-between text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
        <span>Sheriff’s Sundown Ledger — Earliest → Latest</span>
        <span className="font-mono tabular-nums">{rightCount}/{orderedEvents.length} Placed</span>
      </div>
      <div className="space-y-2">
        {cards.map((card, idx) => {
          const isOk = card.id === orderedEvents[idx].id;
          const active = selectedIdx === idx;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleCardTap(idx)}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-lg border flex items-center justify-between gap-3 cursor-pointer text-left transition-all"
              style={{
                backgroundColor: active ? blueprint.theme.accent : isOk ? 'rgba(22,163,74,0.14)' : 'rgba(255,255,255,0.04)',
                color: active ? '#1E1510' : blueprint.theme.text,
                borderColor: active ? blueprint.theme.accent : isOk ? '#4ADE80' : blueprint.theme.border,
              }}
            >
              <span className="font-mono text-xs font-bold shrink-0">#{idx + 1} · {card.time}</span>
              <span className="text-xs flex-1">{card.label}</span>
              {isOk && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
            </button>
          );
        })}
      </div>
      <p className="text-xs opacity-85 pt-1">{msg}</p>
    </div>
  );
}

// ==================== #29 OLD RESIDENTIAL COLONY ====================
function ColonyWindowsGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const size = level <= 2 ? 3 : 4;
  const target = useMemo(() => {
    const rng = createGameRng(blueprint.gameId, level, 88);
    const grid: boolean[][] = Array.from({ length: size }, () => Array.from({ length: size }, () => rng() > 0.45));
    // Ensure at least 2 lit windows
    grid[0][0] = true;
    grid[size - 1][size - 1] = true;
    return grid;
  }, [blueprint.gameId, level, size]);

  const rowCounts = target.map((row) => row.filter(Boolean).length);
  const colCounts = Array.from({ length: size }, (_, c) => target.filter((row) => row[c]).length);

  const [grid, setGrid] = useState<boolean[][]>(() => Array.from({ length: size }, () => Array(size).fill(false)));
  const [won, setWon] = useState(false);
  const [msg, setMsg] = useState('Toggle apartment windows ON/OFF so every row & column matches its lit count.');

  useEffect(() => {
    setGrid(Array.from({ length: size }, () => Array(size).fill(false)));
    setWon(false);
    setMsg('Match every row and column number beside the building facade.');
  }, [resetCounter, size]);

  useEffect(() => {
    if (hintCounter > 0) {
      outer: for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (grid[r][c] !== target[r][c]) {
            setMsg(`Hint: Row ${r + 1}, Column ${c + 1} should be ${target[r][c] ? 'LIT' : 'DARK'}.`);
            break outer;
          }
        }
      }
    }
  }, [hintCounter, grid, target, size]);

  const checkSolved = (next: boolean[][]) => {
    const rOk = next.every((row, r) => row.filter(Boolean).length === rowCounts[r]);
    const cOk = Array.from({ length: size }, (_, c) => next.filter((row) => row[c]).length === colCounts[c]).every(Boolean);
    return rOk && cOk;
  };

  const toggle = (r: number, c: number) => {
    if (won) return;
    playClick(muted);
    const next = grid.map((row, ri) => row.map((val, ci) => (ri === r && ci === c ? !val : val)));
    setGrid(next);
    if (checkSolved(next)) {
      setWon(true);
      setMsg('Intercom window pattern matched! Colony mailbox unlocks.');
      onWin({ note: `Solved ${size}x${size} Residential Colony window matrix` });
    }
  };

  const matchedRows = grid.filter((row, r) => row.filter(Boolean).length === rowCounts[r]).length;
  useEffect(() => {
    onStatusChange?.(`${matchedRows}/${size} Floors OK`);
  }, [matchedRows, size, onStatusChange]);

  return (
    <div className="rounded-xl border p-4 sm:p-5 flex flex-col items-center gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="grid gap-2" style={{ gridTemplateColumns: `40px repeat(${size}, minmax(52px, 68px))` }}>
        <div />
        {colCounts.map((need, c) => {
          const cur = grid.filter((row) => row[c]).length;
          return (
            <div key={c} className="text-center text-xs font-mono font-bold py-1" style={{ color: cur === need ? '#4ADE80' : blueprint.theme.accent }}>
              {cur}/{need}
            </div>
          );
        })}
        {grid.map((row, r) => {
          const cur = row.filter(Boolean).length;
          return (
            <React.Fragment key={r}>
              <div className="flex items-center justify-end pr-1 text-xs font-mono font-bold" style={{ color: cur === rowCounts[r] ? '#4ADE80' : blueprint.theme.accent }}>
                {cur}/{rowCounts[r]}
              </div>
              {row.map((lit, c) => (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onClick={() => toggle(r, c)}
                  className="h-14 rounded-md border-2 transition-all cursor-pointer"
                  style={{
                    backgroundColor: lit ? '#FDE047' : '#11141C',
                    borderColor: lit ? '#F59E0B' : blueprint.theme.border,
                    boxShadow: lit ? '0 0 14px rgba(253,224,71,0.45)' : 'none',
                  }}
                  aria-label={`Window floor ${r + 1} flat ${c + 1} ${lit ? 'lit' : 'dark'}`}
                />
              ))}
            </React.Fragment>
          );
        })}
      </div>
      <p className="text-xs text-center opacity-85">{msg}</p>
    </div>
  );
}

// ==================== #38 ABANDONED MUSEUM ====================
function MuseumSpotterGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const flawCount = Math.min(5, level + 1);
  const allFlaws = useMemo(
    () => [
      { id: 'f1', x: 58, y: 46, r: 16, label: 'Missing gem rivet' },
      { id: 'f2', x: 142, y: 52, r: 16, label: 'Shifted crown tip' },
      { id: 'f3', x: 98, y: 112, r: 18, label: 'Altered central seal' },
      { id: 'f4', x: 48, y: 148, r: 16, label: 'Extra ink blot' },
      { id: 'f5', x: 156, y: 142, r: 16, label: 'Rotated star emblem' },
    ],
    []
  );
  const activeFlaws = allFlaws.slice(0, flawCount);
  const [found, setFound] = useState<string[]>([]);
  const [hintId, setHintId] = useState<string | null>(null);
  const [msg, setMsg] = useState(`Find all ${flawCount} subtle forgeries on the right-hand “Suspected Copy” frame.`);

  useEffect(() => {
    setFound([]);
    setHintId(null);
    setMsg(`Tap the ${flawCount} differences on the right-hand Suspected Copy plate.`);
  }, [resetCounter, flawCount]);

  useEffect(() => {
    if (hintCounter > 0) {
      const next = activeFlaws.find((f) => !found.includes(f.id));
      if (next) {
        setHintId(next.id);
        setMsg(`Hint: Look closely near "${next.label}" highlighted softly on the right plate.`);
      }
    }
  }, [hintCounter, activeFlaws, found]);

  useEffect(() => {
    onStatusChange?.(`${found.length}/${flawCount} Flaws Spotted`);
  }, [found.length, flawCount, onStatusChange]);

  const handleSpot = (id: string, label: string) => {
    if (found.includes(id)) return;
    playPickup(muted);
    const next = [...found, id];
    setFound(next);
    setHintId(null);
    if (next.length === flawCount) {
      setMsg('Every forgery uncovered! Gallery exhibit vault unlocks.');
      onWin({ note: `Spotted all ${flawCount} Museum forgery flaws` });
    } else {
      setMsg(`Spotted: ${label}! ${flawCount - next.length} remaining.`);
    }
  };

  const renderPlate = (isCopy: boolean) => (
    <svg viewBox="0 0 200 185" className="w-full max-w-[260px] rounded-lg border" style={{ backgroundColor: '#19151E', borderColor: blueprint.theme.border }}>
      <rect x="8" y="8" width="184" height="169" fill="none" stroke="#E0B96B" strokeWidth="2" opacity="0.65" />
      {/* Base artifact frame */}
      <circle cx="100" cy="92" r="56" fill="none" stroke="#A78BFA" strokeWidth="2.5" opacity="0.7" />
      <polygon points="100,26 124,78 168,84 134,116 144,158 100,136 56,158 66,116 32,84 76,78" fill="#2B2338" stroke="#E0B96B" strokeWidth="1.8" />
      {/* Spot 1: upper-left jewel */}
      {(!isCopy || !activeFlaws.some((f) => f.id === 'f1')) && <circle cx="58" cy="46" r="6" fill="#E0B96B" />}
      {/* Spot 2: upper-right mark */}
      <circle cx={isCopy && activeFlaws.some((f) => f.id === 'f2') ? 148 : 142} cy={isCopy && activeFlaws.some((f) => f.id === 'f2') ? 45 : 52} r="7" fill="#38BDF8" />
      {/* Spot 3: center seal */}
      <rect
        x={isCopy && activeFlaws.some((f) => f.id === 'f3') ? 87 : 86}
        y="99"
        width="26"
        height="26"
        rx={isCopy && activeFlaws.some((f) => f.id === 'f3') ? '13' : '3'}
        fill={isCopy && activeFlaws.some((f) => f.id === 'f3') ? '#F43F5E' : '#E0B96B'}
      />
      {/* Spot 4: bottom-left dot */}
      {isCopy && activeFlaws.some((f) => f.id === 'f4') && <circle cx="48" cy="148" r="8" fill="#FDE047" />}
      {/* Spot 5: bottom-right emblem */}
      <polygon
        points="156,132 166,142 156,152 146,142"
        fill={isCopy && activeFlaws.some((f) => f.id === 'f5') ? '#F87171' : '#34D399'}
        transform={isCopy && activeFlaws.some((f) => f.id === 'f5') ? 'rotate(45 156 142)' : undefined}
      />

      {isCopy &&
        activeFlaws.map((f) => {
          const isFound = found.includes(f.id);
          const isHint = hintId === f.id;
          return (
            <circle
              key={f.id}
              cx={f.x}
              cy={f.y}
              r={f.r}
              fill={isHint ? 'rgba(253,224,71,0.2)' : 'transparent'}
              stroke={isFound ? '#4ADE80' : isHint ? '#FDE047' : 'transparent'}
              strokeWidth="3"
              className="cursor-pointer"
              onClick={() => handleSpot(f.id, f.label)}
            />
          );
        })}
    </svg>
  );

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex items-center justify-between text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
        <span className="flex items-center gap-2"><Search className="w-4 h-4" />Compare Exhibits</span>
        <span className="font-mono tabular-nums">{found.length}/{flawCount} Found</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 place-items-center">
        <div className="text-center space-y-2">
          <div className="text-xs font-medium opacity-75">Original Archive</div>
          {renderPlate(false)}
        </div>
        <div className="text-center space-y-2">
          <div className="text-xs font-medium" style={{ color: blueprint.theme.accent }}>Suspected Copy (Tap Flaws Here)</div>
          {renderPlate(true)}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span>{msg}</span>
        {found.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setFound([]);
              setMsg(`Reset inspection! Find all ${flawCount} differences.`);
            }}
            className="flex items-center gap-1 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Clear
          </button>
        )}
      </div>
    </div>
  );
}
