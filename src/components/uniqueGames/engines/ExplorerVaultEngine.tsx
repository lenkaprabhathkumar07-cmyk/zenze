import React, { useEffect, useMemo, useState } from 'react';
import { Check, Compass, KeyRound, Lock, RotateCcw, RotateCw, Search, ShieldCheck, Sparkles, Unlock } from 'lucide-react';
import { createGameRng } from '../../../shared/uniqueGames/proof';
import type { UniqueGameEngineProps } from '../types';
import { playClick, playError, playPickup, playSnap } from '../audio';

/**
 * Handles:
 *  - #1 Abandoned Mansion: Interactive multi-room key hunt + linked rotating vault tumbler rings
 *  - #6 Old Hotel: Concierge key rack pegboard matching + Room 314 secret safe dial
 *  - #48 Remote Island: Coastal landmark foraging + castaway recipe crafting + signal beacon launch
 */
export function ExplorerVaultEngine(props: UniqueGameEngineProps) {
  const { engine } = props.blueprint;
  if (engine === 'hotel_keys') return <HotelKeyRackGame {...props} />;
  if (engine === 'island_craft') return <IslandCraftGame {...props} />;
  return <MansionVaultGame {...props} />;
}

// ==================== #1 ABANDONED MANSION ====================
function MansionVaultGame({ blueprint, level, muted, resetCounter, hintCounter, hintStage = 0, onStatusChange, onFeedback, onChecklistChange, onWin }: UniqueGameEngineProps) {
  const rng = useMemo(() => createGameRng(blueprint.gameId, level, 11), [blueprint.gameId, level]);

  const rooms = useMemo(() => {
    const base = [
      { id: 'foyer', name: 'Grand Foyer', furniture: ['Coat Cabinet', 'Marble Console', 'Lantern Stand'] },
      { id: 'study', name: 'Mahogany Study', furniture: ['Writing Desk', 'Rolltop Drawer', 'Wall Portrait'] },
      { id: 'dining', name: 'Banquet Hall', furniture: ['Silver Sideboard', 'Candelabra Base', 'Fireplace Mantel'] },
      { id: 'gallery', name: 'West Gallery', furniture: ['Bust Pedestal', 'Gilded Frame', 'Velvet Chest'] },
    ];
    return base.slice(0, Math.min(4, 1 + Math.ceil(level * 0.75)));
  }, [level]);

  const keyPlan = useMemo(() => {
    const neededKeys = Math.min(rooms.length, level === 1 ? 1 : level <= 3 ? 2 : 3);
    const items: Array<{ id: string; label: string; roomId: string; furniture: string }> = [];
    const labels = ['Brass Foyer Key', 'Study Skeleton Key', 'Crest Vault Seal'];
    for (let i = 0; i < neededKeys; i++) {
      const rm = rooms[i % rooms.length];
      const furn = rm.furniture[Math.floor(rng() * rm.furniture.length)];
      items.push({ id: `k_${i}`, label: labels[i], roomId: rm.id, furniture: furn });
    }
    return items;
  }, [rooms, level, rng]);

  const ringCount = level === 1 ? 1 : level <= 3 ? 2 : level === 4 ? 3 : 4;
  const linked = level >= 3;
  const initialRings = useMemo(() => {
    const arr: number[] = [];
    for (let i = 0; i < ringCount; i++) {
      arr.push(1 + Math.floor(rng() * 6)); // non-zero out of 8 stops
    }
    return arr;
  }, [ringCount, rng]);

  const [activeRoom, setActiveRoom] = useState(rooms[0].id);
  const [searched, setSearched] = useState<Record<string, boolean>>({});
  const [foundKeys, setFoundKeys] = useState<string[]>([]);
  const [rings, setRings] = useState<number[]>(initialRings);
  const [message, setMessage] = useState<string>('Search room furniture to recover hidden brass keys.');
  const [won, setWon] = useState(false);

  useEffect(() => {
    setActiveRoom(rooms[0].id);
    setSearched({});
    setFoundKeys([]);
    setRings(initialRings);
    setWon(false);
    setMessage(`Find ${keyPlan.length} key${keyPlan.length > 1 ? 's' : ''}, then align all ${ringCount} vault rings to North (0°).`);
  }, [resetCounter, rooms, initialRings, keyPlan.length, ringCount]);

  useEffect(() => {
    if (hintCounter > 0) {
      const missing = keyPlan.find((k) => !foundKeys.includes(k.id));
      if (missing) {
        const targetRoomName = rooms.find((r) => r.id === missing.roomId)?.name;
        setActiveRoom(missing.roomId);
        const clue = `Glowing target! Search "${missing.furniture}" inside ${targetRoomName}.`;
        setMessage(clue);
        onFeedback?.(clue, 'info');
      } else {
        const clue = 'Rotate each brass ring until its gold rivet points straight UP toward ▼ 0°.';
        setMessage(clue);
        onFeedback?.(clue, 'info');
      }
    }
  }, [hintCounter, keyPlan, foundKeys, rooms, onFeedback]);

  const allKeysFound = foundKeys.length >= keyPlan.length;
  const allAligned = rings.every((r) => r === 0);
  const nextMissingKey = keyPlan.find((k) => !foundKeys.includes(k.id)) || null;
  const highlightTarget = hintStage >= 1 || (level === 1 && foundKeys.length === 0);

  useEffect(() => {
    onStatusChange?.(allKeysFound ? `${rings.filter((r) => r === 0).length}/${ringCount} Rings Aligned` : `${foundKeys.length}/${keyPlan.length} Keys Found`);
    onChecklistChange?.([
      { id: 'keys', label: `Find keys (${foundKeys.length}/${keyPlan.length})`, done: allKeysFound },
      { id: 'rings', label: `Align rings to 0° (${rings.filter((r) => r === 0).length}/${ringCount})`, done: allAligned },
      { id: 'vault', label: 'Open Secret Vault', done: won },
    ]);
  }, [allKeysFound, foundKeys.length, keyPlan.length, rings, ringCount, allAligned, won, onStatusChange, onChecklistChange]);

  const inspectFurniture = (roomId: string, furniture: string) => {
    if (won) return;
    const spotKey = `${roomId}:${furniture}`;
    if (searched[spotKey]) {
      playClick(muted);
      setMessage(`You already checked the ${furniture}.`);
      return;
    }
    setSearched((prev) => ({ ...prev, [spotKey]: true }));
    const hit = keyPlan.find((k) => k.roomId === roomId && k.furniture === furniture && !foundKeys.includes(k.id));
    if (hit) {
      playPickup(muted);
      const next = [...foundKeys, hit.id];
      setFoundKeys(next);
      const doneMsg =
        next.length >= keyPlan.length
          ? `Found ${hit.label}! Secret Vault unlocked — now spin the brass ring(s) to 0°!`
          : `Found ${hit.label}! Keep searching the remaining starred room(s).`;
      setMessage(doneMsg);
      onFeedback?.(doneMsg, 'success');
    } else {
      playClick(muted);
      const miss = `Nothing hidden inside ${furniture}. Try another spot in a room marked with *.`;
      setMessage(miss);
      onFeedback?.(miss, 'info');
    }
  };

  const rotateRing = (idx: number, dir: 1 | -1) => {
    if (!allKeysFound || won) return;
    playSnap(muted);
    setRings((prev) => {
      const next = [...prev];
      next[idx] = (next[idx] + dir + 8) % 8;
      if (linked && idx + 1 < next.length && level >= 4 && idx === 0) {
        next[idx + 1] = (next[idx + 1] - dir + 8) % 8;
      } else if (linked && level === 3 && idx === 1) {
        next[0] = (next[0] + dir + 8) % 8;
      }
      return next;
    });
  };

  const handleOpenVault = () => {
    if (!allKeysFound) {
      playError(muted);
      const err = 'Vault bolts are still locked — find every hidden brass key in Step 1 first.';
      setMessage(err);
      onFeedback?.(err, 'error');
      return;
    }
    if (!allAligned) {
      playError(muted);
      const err = 'Not yet! Every brass ring’s gold rivet must point straight UP to ▼ 0° before opening.';
      setMessage(err);
      onFeedback?.(err, 'error');
      return;
    }
    setWon(true);
    setMessage('Vault door unlatched! Secret passage open.');
    onWin({ note: `Cracked ${ringCount}-ring mansion vault after finding ${foundKeys.length} keys` });
  };

  const currentRoom = rooms.find((r) => r.id === activeRoom) || rooms[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
      {/* Left: Interactive Room Floorplan & Furniture Search */}
      <div
        className="rounded-xl border p-4 sm:p-5 flex flex-col gap-4"
        style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: blueprint.theme.accent }}>
            <Search className="w-4 h-4" />
            <span>Step 1: Search Mansion Rooms</span>
          </div>
          <span className="text-xs font-mono tabular-nums" style={{ color: blueprint.theme.muted }}>
            Keys: {foundKeys.length}/{keyPlan.length}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {rooms.map((rm) => {
            const roomHasUnfound = keyPlan.some((k) => k.roomId === rm.id && !foundKeys.includes(k.id));
            const active = rm.id === activeRoom;
            const isHintRoom = highlightTarget && nextMissingKey?.roomId === rm.id;
            return (
              <button
                key={rm.id}
                type="button"
                onClick={() => {
                  playClick(muted);
                  setActiveRoom(rm.id);
                }}
                className={`px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer transition-all ${
                  isHintRoom && !active ? 'ring-2 ring-yellow-300 animate-pulse' : ''
                }`}
                style={{
                  backgroundColor: active ? blueprint.theme.accent : 'rgba(255,255,255,0.03)',
                  color: active ? '#14110E' : blueprint.theme.text,
                  borderColor: active ? blueprint.theme.accent : isHintRoom ? '#FACC15' : blueprint.theme.border,
                }}
              >
                {rm.name}
                {roomHasUnfound ? ' *' : ''}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {currentRoom.furniture.map((furn) => {
            const spotKey = `${currentRoom.id}:${furn}`;
            const done = searched[spotKey];
            const foundHere = keyPlan.some((k) => k.roomId === currentRoom.id && k.furniture === furn && foundKeys.includes(k.id));
            const isHintSpot =
              highlightTarget &&
              nextMissingKey?.roomId === currentRoom.id &&
              nextMissingKey?.furniture === furn &&
              !foundHere;
            return (
              <button
                key={furn}
                type="button"
                onClick={() => inspectFurniture(currentRoom.id, furn)}
                className={`min-h-[82px] p-3 rounded-lg border-2 flex flex-col items-center justify-center gap-2 text-center transition-all cursor-pointer active:scale-95 ${
                  isHintSpot ? 'ring-2 ring-yellow-300 animate-pulse' : ''
                }`}
                style={{
                  backgroundColor: foundHere
                    ? 'rgba(224,185,107,0.16)'
                    : isHintSpot
                      ? 'rgba(250,204,21,0.16)'
                      : done
                        ? 'rgba(255,255,255,0.02)'
                        : 'rgba(255,255,255,0.06)',
                  borderColor: foundHere ? blueprint.theme.accent : isHintSpot ? '#FACC15' : blueprint.theme.border,
                  color: done && !foundHere ? blueprint.theme.muted : blueprint.theme.text,
                }}
              >
                {foundHere ? (
                  <KeyRound className="w-5 h-5" style={{ color: blueprint.theme.accent }} />
                ) : (
                  <Search className={`w-4 h-4 ${isHintSpot ? 'text-yellow-300' : 'opacity-70'}`} />
                )}
                <span className="text-xs font-medium">{furn}</span>
                <span className="text-[10px] uppercase tracking-wider opacity-85">
                  {foundHere ? 'Key Recovered' : isHintSpot ? 'Check Here!' : done ? 'Empty' : 'Inspect'}
                </span>
              </button>
            );
          })}
        </div>

        <div
          className="mt-auto rounded-lg border px-3.5 py-2.5 text-xs"
          style={{ borderColor: blueprint.theme.border, backgroundColor: 'rgba(0,0,0,0.22)', color: blueprint.theme.text }}
        >
          {message}
        </div>
      </div>

      {/* Right: Concentric Mechanical Vault Tumbler */}
      <div
        className="rounded-xl border p-4 sm:p-5 flex flex-col items-center justify-between gap-4"
        style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}
      >
        <div className="w-full flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: blueprint.theme.accent }}>
            {allKeysFound ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            <span>Step 2: Crack Vault Tumblers</span>
          </div>
          {linked && <span className="text-[11px] font-medium" style={{ color: blueprint.theme.accentAlt }}>Linked Rings Active</span>}
        </div>

        <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
          <div
            className="absolute -top-2 left-1/2 -translate-x-1/2 text-xs font-bold tracking-widest"
            style={{ color: allAligned && allKeysFound ? '#4ADE80' : blueprint.theme.accent }}
          >
            ▼ 0°
          </div>
          <svg viewBox="0 0 240 240" className="w-full h-full">
            {rings.map((step, idx) => {
              const radius = 102 - idx * 21;
              const angle = step * 45;
              const isOk = step === 0;
              return (
                <g key={idx} transform={`rotate(${angle} 120 120)`}>
                  <circle
                    cx="120"
                    cy="120"
                    r={radius}
                    fill="none"
                    stroke={isOk && allKeysFound ? '#4ADE80' : idx % 2 === 0 ? '#785A32' : '#574331'}
                    strokeWidth="15"
                    opacity={allKeysFound ? 1 : 0.4}
                  />
                  <circle
                    cx="120"
                    cy={120 - radius}
                    r="6"
                    fill={isOk && allKeysFound ? '#4ADE80' : blueprint.theme.accent}
                  />
                </g>
              );
            })}
            <circle cx="120" cy="120" r="18" fill={allKeysFound && allAligned ? '#166534' : '#2C221A'} stroke={blueprint.theme.accent} strokeWidth="2" />
          </svg>
        </div>

        <div className="w-full space-y-2">
          {rings.map((step, idx) => (
            <div key={idx} className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border" style={{ borderColor: blueprint.theme.border }}>
              <span className="text-xs font-medium">
                Ring {idx + 1} {linked && ((level === 3 && idx === 1) || (level >= 4 && idx === 0)) ? '(Linked)' : ''}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono tabular-nums w-10 text-center" style={{ color: step === 0 ? '#4ADE80' : blueprint.theme.muted }}>
                  {step * 45}°
                </span>
                <button
                  type="button"
                  disabled={!allKeysFound || won}
                  onClick={() => rotateRing(idx, -1)}
                  className="p-2 rounded-md border cursor-pointer disabled:opacity-40"
                  style={{ borderColor: blueprint.theme.border }}
                  aria-label={`Rotate ring ${idx + 1} left`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!allKeysFound || won}
                  onClick={() => rotateRing(idx, 1)}
                  className="p-2 rounded-md border cursor-pointer disabled:opacity-40"
                  style={{ borderColor: blueprint.theme.border }}
                  aria-label={`Rotate ring ${idx + 1} right`}
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={handleOpenVault}
          disabled={won}
          className="w-full min-h-[46px] rounded-lg font-semibold text-sm tracking-wide cursor-pointer transition-opacity disabled:opacity-60"
          style={{
            backgroundColor: allKeysFound && allAligned ? '#16A34A' : blueprint.theme.accent,
            color: allKeysFound && allAligned ? '#FFFFFF' : '#14110E',
          }}
        >
          {won ? 'Vault Opened!' : 'Open Secret Vault'}
        </button>
      </div>
    </div>
  );
}

// ==================== #6 OLD HOTEL ====================
function HotelKeyRackGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const rng = useMemo(() => createGameRng(blueprint.gameId, level, 23), [blueprint.gameId, level]);

  const rooms = useMemo(() => {
    const pool = [
      { room: '104', tag: 'Diamond Fob', clue: 'Lowest floor, worn diamond brass tag' },
      { room: '208', tag: 'Crescent Tag', clue: 'Second floor, crescent moon engraving' },
      { room: '215', tag: 'Clover Stamp', clue: 'Second floor, odd number with clover' },
      { room: '302', tag: 'Lantern Key', clue: 'Third floor, even room beside stairs' },
      { room: '314', tag: 'Crimson Ribbon', clue: 'The mystery suite tied with red silk' },
      { room: '409', tag: 'Bell Tower', clue: 'Top floor suite overlooking courtyard' },
    ];
    const count = Math.min(pool.length, level + 2);
    const chosen = pool.slice(0, count);
    if (!chosen.some((c) => c.room === '314') && level >= 2) chosen[chosen.length - 1] = pool[4];
    const shuffledKeys = [...chosen].sort(() => rng() - 0.5);
    return { pegs: chosen, keys: shuffledKeys };
  }, [level, rng]);

  const [selectedKeyRoom, setSelectedKeyRoom] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Record<string, string>>({}); // pegRoom -> keyRoom
  const [feedback, setFeedback] = useState('Select a tarnished key below, then hang it on its matching room hook.');

  useEffect(() => {
    setSelectedKeyRoom(null);
    setPlaced({});
    setFeedback('Read the bellhop clue under each peg and hang every key on its true room hook.');
  }, [resetCounter, rooms]);

  useEffect(() => {
    if (hintCounter > 0) {
      const nextPeg = rooms.pegs.find((p) => placed[p.room] !== p.room);
      if (nextPeg) {
        setFeedback(`Hint: "${nextPeg.tag}" belongs on hook Room ${nextPeg.room}.`);
      }
    }
  }, [hintCounter, rooms, placed]);

  const correctCount = rooms.pegs.filter((p) => placed[p.room] === p.room).length;
  useEffect(() => {
    onStatusChange?.(`${correctCount}/${rooms.pegs.length} Keys Matched`);
  }, [correctCount, rooms.pegs.length, onStatusChange]);

  const hangOnPeg = (pegRoom: string) => {
    if (!selectedKeyRoom) {
      setFeedback('Select a brass key from the concierge tray first.');
      return;
    }
    if (pegRoom === selectedKeyRoom) {
      playPickup(muted);
      const next = { ...placed, [pegRoom]: selectedKeyRoom };
      setPlaced(next);
      setSelectedKeyRoom(null);
      const done = rooms.pegs.filter((p) => next[p.room] === p.room).length;
      if (done === rooms.pegs.length) {
        setFeedback('Every suite key is racked! Room 314 clicks unlocked.');
        onWin({ note: `Matched all ${rooms.pegs.length} hotel room keys` });
      } else {
        setFeedback(`Room ${pegRoom} latched neatly! ${rooms.pegs.length - done} key(s) remaining.`);
      }
    } else {
      playError(muted);
      setFeedback(`That key rattles in hook ${pegRoom}. Check the bellhop clue again!`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
        <div className="flex items-center justify-between text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
          <span>Front Desk Brass Pegboard</span>
          <span className="font-mono tabular-nums">{correctCount}/{rooms.pegs.length} Hung</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {rooms.pegs.map((peg) => {
            const matched = placed[peg.room] === peg.room;
            return (
              <button
                key={peg.room}
                type="button"
                onClick={() => hangOnPeg(peg.room)}
                disabled={matched}
                className="p-3.5 rounded-lg border text-left transition-all cursor-pointer disabled:cursor-default space-y-1.5"
                style={{
                  backgroundColor: matched ? 'rgba(22,163,74,0.18)' : 'rgba(255,255,255,0.04)',
                  borderColor: matched ? '#4ADE80' : blueprint.theme.border,
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-base font-bold" style={{ color: peg.room === '314' ? blueprint.theme.accentAlt : blueprint.theme.accent }}>
                    Room {peg.room}
                  </span>
                  {matched ? <Check className="w-4 h-4 text-emerald-400" /> : <Lock className="w-3.5 h-3.5 opacity-60" />}
                </div>
                <p className="text-xs opacity-80">{peg.clue}</p>
                <p className="text-[11px] font-medium" style={{ color: matched ? '#4ADE80' : blueprint.theme.muted }}>
                  {matched ? `Hanging: ${peg.tag}` : selectedKeyRoom ? 'Tap to hang selected key' : 'Empty brass hook'}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border p-4 space-y-3" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
        <div className="text-xs font-semibold" style={{ color: blueprint.theme.muted }}>
          Concierge Key Tray — Tap a key to pick it up
        </div>
        <div className="flex flex-wrap gap-2.5">
          {rooms.keys.map((k) => {
            const used = placed[k.room] === k.room;
            const active = selectedKeyRoom === k.room;
            if (used) return null;
            return (
              <button
                key={k.room}
                type="button"
                onClick={() => {
                  playClick(muted);
                  setSelectedKeyRoom(active ? null : k.room);
                }}
                className="min-h-[44px] px-4 py-2 rounded-lg border flex items-center gap-2 text-xs font-semibold cursor-pointer transition-all"
                style={{
                  backgroundColor: active ? blueprint.theme.accent : 'rgba(255,255,255,0.05)',
                  color: active ? '#1A1412' : blueprint.theme.text,
                  borderColor: active ? blueprint.theme.accent : blueprint.theme.border,
                }}
              >
                <KeyRound className="w-4 h-4" />
                <span>{k.tag}</span>
              </button>
            );
          })}
        </div>
        <div className="text-xs pt-1" style={{ color: blueprint.theme.text }}>{feedback}</div>
      </div>
    </div>
  );
}

// ==================== #48 REMOTE ISLAND ====================
function IslandCraftGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const recipes = useMemo(
    () => [
      { name: 'Signal Campfire', needs: ['Dry Timber', 'Spark Flint'] },
      { name: 'Driftwood Raft', needs: ['Dry Timber', 'Hemp Rope', 'Sail Cloth'] },
      { name: 'Cliff Signal Mirror', needs: ['Bamboo Pole', 'Hemp Rope', 'Signal Mirror'] },
      { name: 'Rescue Compass Kit', needs: ['Magnet Needle', 'Glass Lens', 'Brass Case', 'Sea Chart'] },
      { name: 'Grand Rescue Beacon', needs: ['Dry Timber', 'Spark Flint', 'Signal Mirror', 'Flare Oil', 'Brass Case'] },
    ],
    []
  );
  const recipe = recipes[level - 1];
  const zones = useMemo(
    () => [
      { id: 'beach', label: 'South Beach', items: ['Dry Timber', 'Glass Lens'] },
      { id: 'wreck', label: 'Shipwreck Cove', items: ['Hemp Rope', 'Sail Cloth', 'Brass Case'] },
      { id: 'jungle', label: 'Palm Ridge', items: ['Bamboo Pole', 'Spark Flint'] },
      { id: 'cliff', label: 'Signal Cliff', items: ['Signal Mirror', 'Magnet Needle', 'Sea Chart', 'Flare Oil'] },
    ],
    []
  );

  const [inventory, setInventory] = useState<string[]>([]);
  const [message, setMessage] = useState(`Explore the 4 island landmarks to forage supplies for ${recipe.name}.`);
  const [won, setWon] = useState(false);

  useEffect(() => {
    setInventory([]);
    setWon(false);
    setMessage(`Explore the island zones to collect ${recipe.needs.length} supplies for the ${recipe.name}.`);
  }, [resetCounter, recipe]);

  useEffect(() => {
    if (hintCounter > 0) {
      const missing = recipe.needs.find((n) => !inventory.includes(n));
      const zone = missing ? zones.find((z) => z.items.includes(missing)) : null;
      if (zone && missing) setMessage(`Hint: Search ${zone.label} for ${missing}.`);
    }
  }, [hintCounter, recipe, inventory, zones]);

  const collectedCount = recipe.needs.filter((n) => inventory.includes(n)).length;
  useEffect(() => {
    onStatusChange?.(`${collectedCount}/${recipe.needs.length} Supplies`);
  }, [collectedCount, recipe.needs.length, onStatusChange]);

  const forageZone = (zoneId: string) => {
    if (won) return;
    const z = zones.find((x) => x.id === zoneId);
    if (!z) return;
    const useful = z.items.find((it) => recipe.needs.includes(it) && !inventory.includes(it));
    if (useful) {
      playPickup(muted);
      setInventory((prev) => [...prev, useful]);
      setMessage(`Foraged ${useful} at ${z.label}!`);
    } else {
      playClick(muted);
      setMessage(`No remaining needed items at ${z.label}. Check another cove.`);
    }
  };

  const handleCraft = () => {
    if (collectedCount < recipe.needs.length) {
      playError(muted);
      setMessage('Missing ingredients! Gather every checked supply first.');
      return;
    }
    setWon(true);
    setMessage(`${recipe.name} assembled! Rescue signal visible on the horizon.`);
    onWin({ note: `Crafted ${recipe.name} on Remote Island` });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
        <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: blueprint.theme.accent }}>
          <Compass className="w-4 h-4" />
          <span>Island Map — Tap Landmarks to Forage</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {zones.map((z) => {
            const leftHere = z.items.filter((it) => recipe.needs.includes(it) && !inventory.includes(it)).length;
            return (
              <button
                key={z.id}
                type="button"
                onClick={() => forageZone(z.id)}
                className="min-h-[96px] p-4 rounded-xl border flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95"
                style={{
                  backgroundColor: leftHere > 0 ? 'rgba(45,212,191,0.12)' : 'rgba(255,255,255,0.03)',
                  borderColor: leftHere > 0 ? blueprint.theme.accent : blueprint.theme.border,
                }}
              >
                <Sparkles className="w-4 h-4" style={{ color: leftHere > 0 ? blueprint.theme.accent : blueprint.theme.muted }} />
                <span className="text-sm font-semibold">{z.label}</span>
                <span className="text-[11px]" style={{ color: leftHere > 0 ? blueprint.theme.accent : blueprint.theme.muted }}>
                  {leftHere > 0 ? 'Tap to search' : 'Searched'}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-xs rounded-lg border px-3 py-2" style={{ borderColor: blueprint.theme.border, backgroundColor: 'rgba(0,0,0,0.2)' }}>
          {message}
        </p>
      </div>

      <div className="rounded-xl border p-4 sm:p-5 flex flex-col justify-between gap-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: blueprint.theme.accentAlt }}>
            <ShieldCheck className="w-4 h-4" />
            <span>Craft Blueprint: {recipe.name}</span>
          </div>
          <div className="space-y-2">
            {recipe.needs.map((need) => {
              const has = inventory.includes(need);
              return (
                <div
                  key={need}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border text-xs"
                  style={{
                    borderColor: has ? '#4ADE80' : blueprint.theme.border,
                    backgroundColor: has ? 'rgba(22,163,74,0.14)' : 'rgba(255,255,255,0.03)',
                  }}
                >
                  <span className="font-medium">{need}</span>
                  <span className={has ? 'text-emerald-400 font-semibold' : 'opacity-60'}>{has ? 'Collected' : 'Missing'}</span>
                </div>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={handleCraft}
          disabled={won}
          className="w-full min-h-[46px] rounded-lg text-sm font-semibold cursor-pointer"
          style={{
            backgroundColor: collectedCount === recipe.needs.length ? '#16A34A' : blueprint.theme.accent,
            color: collectedCount === recipe.needs.length ? '#FFFFFF' : '#0E1A18',
          }}
        >
          {won ? `${recipe.name} Ready!` : `Craft ${recipe.name}`}
        </button>
      </div>
    </div>
  );
}
