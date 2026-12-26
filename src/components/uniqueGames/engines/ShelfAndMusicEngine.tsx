import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, Dna, Music, Play } from 'lucide-react';
import { createGameRng } from '../../../shared/uniqueGames/proof';
import type { UniqueGameEngineProps } from '../types';
import { playClick, playError, playOrganNote, playPickup } from '../audio';

/**
 * Handles:
 *  - #5 Dark Library: Antique book spine sorter (chronological / Roman / catalog)
 *  - #34 Abandoned Orphanage: Music box brass peg cylinder & lullaby score matcher
 *  - #39 Secret Research Facility: DNA helix complementary base-pair splicer (A↔T, C↔G)
 */
export function ShelfAndMusicEngine(props: UniqueGameEngineProps) {
  const { engine } = props.blueprint;
  if (engine === 'orphanage_musicbox') return <MusicBoxGame {...props} />;
  if (engine === 'facility_dna') return <DnaSpliceGame {...props} />;
  return <LibrarySortGame {...props} />;
}

// ==================== #5 DARK LIBRARY ====================
function LibrarySortGame({ blueprint, level, muted, resetCounter, hintCounter, hintStage = 0, onStatusChange, onFeedback, onChecklistChange, onWin }: UniqueGameEngineProps) {
  const rng = useMemo(() => createGameRng(blueprint.gameId, level, 131), [blueprint.gameId, level]);

  const spec = useMemo(() => {
    const sets = [
      { rule: 'Sort ascending by YEAR (oldest left → newest right)', items: [{ id: 1, label: '1842', sub: 'Ashes' }, { id: 2, label: '1889', sub: 'Cipher' }, { id: 3, label: '1914', sub: 'Clock' }, { id: 4, label: '1957', sub: 'Key' }] },
      { rule: 'Sort by ROMAN NUMERAL (I → V)', items: [{ id: 1, label: 'I', sub: 'Dawn' }, { id: 2, label: 'II', sub: 'Fog' }, { id: 3, label: 'III', sub: 'Bell' }, { id: 4, label: 'IV', sub: 'Crypt' }, { id: 5, label: 'V', sub: 'Vault' }] },
      { rule: 'Sort alphabetically by CATALOG CODE (A → F)', items: [{ id: 1, label: 'ARC-1', sub: 'Atlas' }, { id: 2, label: 'BLD-2', sub: 'Chrono' }, { id: 3, label: 'CYN-4', sub: 'Dusk' }, { id: 4, label: 'DKN-5', sub: 'Echo' }, { id: 5, label: 'ELX-7', sub: 'Flame' }, { id: 6, label: 'FGL-9', sub: 'Gloom' }] },
      { rule: 'Sort ascending by VOLUME # (1 → 6)', items: [{ id: 1, label: 'VOL 2', sub: 'Maps' }, { id: 2, label: 'VOL 4', sub: 'Notes' }, { id: 3, label: 'VOL 6', sub: 'Runes' }, { id: 4, label: 'VOL 8', sub: 'Seals' }, { id: 5, label: 'VOL 10', sub: 'Tomes' }, { id: 6, label: 'VOL 12', sub: 'Wards' }] },
      { rule: 'Sort DESCENDING by YEAR (newest left → oldest right)', items: [{ id: 1, label: '1999', sub: 'VII' }, { id: 2, label: '1972', sub: 'VI' }, { id: 3, label: '1941', sub: 'V' }, { id: 4, label: '1918', sub: 'IV' }, { id: 5, label: '1895', sub: 'III' }, { id: 6, label: '1860', sub: 'II' }, { id: 7, label: '1812', sub: 'I' }] },
    ];
    const chosen = sets[level - 1];
    const colors = ['#581C87', '#7F1D1D', '#1E3A8A', '#065F46', '#78350F', '#3F3F46', '#4C1D95'];
    const decorated = chosen.items.map((it, idx) => ({ ...it, color: colors[idx % colors.length] }));
    const shuffled = [...decorated];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    if (shuffled.every((b, i) => b.id === i + 1)) [shuffled[0], shuffled[1]] = [shuffled[1], shuffled[0]];
    return { rule: chosen.rule, target: decorated, shuffled };
  }, [level, rng]);

  const [books, setBooks] = useState(spec.shuffled);
  const [picked, setPicked] = useState<number | null>(null);
  const [msg, setMsg] = useState('Click two book spines to swap them into exact order.');

  useEffect(() => {
    setBooks(spec.shuffled);
    setPicked(null);
    setMsg(spec.rule);
  }, [resetCounter, spec]);

  const badIdx = books.findIndex((b, i) => b.id !== i + 1);
  const desiredBookIdx = badIdx >= 0 ? books.findIndex((b) => b.id === badIdx + 1) : -1;
  const shouldGlow = hintStage >= 1 || (level === 1 && badIdx >= 0);

  useEffect(() => {
    if (hintCounter > 0 && badIdx >= 0) {
      const tip = `Swap the glowing book "${spec.target[badIdx].label}" into Slot ${badIdx + 1}!`;
      setMsg(tip);
      onFeedback?.(tip, 'info');
    }
  }, [hintCounter, badIdx, spec, onFeedback]);

  const rightCount = books.filter((b, i) => b.id === i + 1).length;
  useEffect(() => {
    onStatusChange?.(`${rightCount}/${books.length} Sorted`);
    onChecklistChange?.([
      { id: 'sort', label: `Sort spines (${rightCount}/${books.length})`, done: rightCount === books.length },
      { id: 'latch', label: 'Unlock secret bookcase', done: rightCount === books.length },
    ]);
  }, [rightCount, books.length, onStatusChange, onChecklistChange]);

  const tapBook = (idx: number) => {
    playClick(muted);
    if (picked === null) {
      setPicked(idx);
      setMsg(`Selected "${books[idx].label}" — now tap another book to swap places.`);
      return;
    }
    if (picked === idx) { setPicked(null); return; }
    const next = [...books];
    [next[picked], next[idx]] = [next[idx], next[picked]];
    setBooks(next);
    setPicked(null);
    const ok = next.filter((b, i) => b.id === i + 1).length;
    if (ok === next.length) {
      playPickup(muted);
      setMsg('Shelf latch clicks! The bookcase swings open into a secret passage.');
      onWin({ note: `Sorted ${next.length} rare volumes in Dark Library` });
    } else if (ok > rightCount) {
      playPickup(muted);
      onFeedback?.(`Nice! ${ok}/${next.length} books are now in their right spots.`, 'success');
    } else {
      onFeedback?.('Keep going — compare the labels against the rule above the shelf.', 'info');
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
        <span className="flex items-center gap-2"><BookOpen className="w-4 h-4" />{spec.rule}</span>
        <span className="font-mono tabular-nums">{rightCount}/{books.length} Locked</span>
      </div>
      <div className="flex items-end justify-center gap-2 sm:gap-3 pt-4 pb-2 border-b-8 border-[#3B2A1E] overflow-x-auto">
        {books.map((book, idx) => {
          const isOk = book.id === idx + 1;
          const active = picked === idx;
          const isHintSwap = shouldGlow && (idx === desiredBookIdx || (hintStage >= 2 && idx === badIdx));
          const h = 132 + (book.id % 3) * 18;
          return (
            <button
              key={book.id}
              type="button"
              onClick={() => tapBook(idx)}
              className={`w-14 sm:w-16 shrink-0 rounded-t-md border-2 flex flex-col items-center justify-between py-3 px-1 cursor-pointer transition-transform ${
                isHintSwap && !active ? 'ring-2 ring-yellow-300 animate-pulse' : ''
              }`}
              style={{
                height: `${h}px`,
                backgroundColor: book.color,
                borderColor: active ? blueprint.theme.accentAlt : isOk ? '#4ADE80' : isHintSwap ? '#FACC15' : '#D8B4FE44',
                transform: active ? 'translateY(-12px)' : 'none',
              }}
            >
              <span className="text-[10px] font-mono opacity-80 text-white">{book.sub}</span>
              <span className="text-xs font-mono font-bold text-amber-200">{book.label}</span>
              <span className="h-4">{isOk ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : null}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-center opacity-85">{msg}</p>
    </div>
  );
}

// ==================== #34 ABANDONED ORPHANAGE MUSIC BOX ====================
function MusicBoxGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const cols = Math.min(6, level + 2);
  const rows = 4;
  const labels = ['A4', 'F4', 'D4', 'C4'];

  const targetPins = useMemo(() => {
    const rng = createGameRng(blueprint.gameId, level, 151);
    const set = new Set<string>();
    for (let c = 0; c < cols; c++) {
      const r1 = Math.floor(rng() * rows);
      set.add(`${r1},${c}`);
      if (level >= 4 && c % 2 === 0) set.add(`${(r1 + 2) % rows},${c}`);
    }
    return set;
  }, [blueprint.gameId, level, cols]);

  const [pins, setPins] = useState<Set<string>>(() => new Set());
  const [playCol, setPlayCol] = useState<number>(-1);
  const [msg, setMsg] = useState('Click cells to insert brass pins matching the glowing ghost notes.');

  useEffect(() => {
    setPins(new Set());
    setPlayCol(-1);
    setMsg('Match every gold ghost marker on the music-box cylinder, then press Wind & Play.');
  }, [resetCounter, targetPins]);

  useEffect(() => {
    if (hintCounter > 0) {
      const missing = Array.from(targetPins).find((k) => !pins.has(k));
      if (missing) {
        const [r, c] = missing.split(',').map(Number);
        setMsg(`Hint: Place a brass peg on Note ${labels[r]}, Beat ${c + 1}.`);
      }
    }
  }, [hintCounter, targetPins, pins]);

  const matched = Array.from(targetPins).filter((k) => pins.has(k)).length;
  useEffect(() => {
    onStatusChange?.(`${matched}/${targetPins.size} Pins`);
  }, [matched, targetPins.size, onStatusChange]);

  const toggle = (r: number, c: number) => {
    const key = `${r},${c}`;
    playOrganNote(rows - r, muted);
    setPins((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const windAndPlay = () => {
    for (let c = 0; c < cols; c++) {
      setTimeout(() => {
        setPlayCol(c);
        for (let r = 0; r < rows; r++) {
          if (pins.has(`${r},${c}`)) playOrganNote(rows - r, muted);
        }
      }, c * 280);
    }
    setTimeout(() => {
      setPlayCol(-1);
      const exact = pins.size === targetPins.size && Array.from(targetPins).every((k) => pins.has(k));
      if (exact) {
        playPickup(muted);
        setMsg('Lullaby complete! Secret nursery box clicks open.');
        onWin({ note: `Programmed ${targetPins.size}-peg music box cylinder` });
      } else {
        playError(muted);
        setMsg('Melody mismatch! Place pins only on the glowing target rings.');
      }
    }, cols * 280 + 120);
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex items-center justify-between text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
        <span className="flex items-center gap-2"><Music className="w-4 h-4" />Spinning Brass Cylinder</span>
        <span className="font-mono tabular-nums">{matched}/{targetPins.size} Matched</span>
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: `36px repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: rows }, (_, r) => (
          <React.Fragment key={r}>
            <div className="flex items-center text-xs font-mono opacity-75">{labels[r]}</div>
            {Array.from({ length: cols }, (_, c) => {
              const key = `${r},${c}`;
              const hasPin = pins.has(key);
              const isTarget = targetPins.has(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggle(r, c)}
                  className="h-12 rounded-lg border-2 flex items-center justify-center cursor-pointer transition-all"
                  style={{
                    backgroundColor: playCol === c ? 'rgba(253,230,138,0.22)' : isTarget ? 'rgba(249,168,212,0.12)' : 'rgba(0,0,0,0.2)',
                    borderColor: isTarget ? blueprint.theme.accent : blueprint.theme.border,
                  }}
                >
                  {hasPin ? (
                    <span className="w-5 h-5 rounded-full bg-amber-300 border-2 border-white shadow" />
                  ) : isTarget ? (
                    <span className="w-4 h-4 rounded-full border-2 border-dashed border-pink-300/70" />
                  ) : null}
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </div>
      <button
        type="button"
        onClick={windAndPlay}
        className="w-full min-h-[46px] rounded-lg flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer"
        style={{ backgroundColor: blueprint.theme.accent, color: '#171315' }}
      >
        <Play className="w-4 h-4" /> Wind & Play Lullaby
      </button>
      <p className="text-xs opacity-85">{msg}</p>
    </div>
  );
}

// ==================== #39 SECRET RESEARCH FACILITY DNA ====================
const DNA_PAIR: Record<string, string> = { A: 'T', T: 'A', C: 'G', G: 'C' };
const DNA_COLORS: Record<string, string> = { A: '#2DD4BF', T: '#F43F5E', C: '#FACC15', G: '#60A5FA' };

function DnaSpliceGame({ blueprint, level, muted, resetCounter, hintCounter, onStatusChange, onWin }: UniqueGameEngineProps) {
  const len = Math.min(8, level + 3);
  const template = useMemo(() => {
    const rng = createGameRng(blueprint.gameId, level, 173);
    const bases = ['A', 'T', 'C', 'G'];
    return Array.from({ length: len }, () => bases[Math.floor(rng() * 4)]);
  }, [blueprint.gameId, level, len]);

  const [slots, setSlots] = useState<string[]>(() => Array(len).fill(''));
  const [msg, setMsg] = useState('Rule: A bonds with T · C bonds with G. Tap each lower slot to pick its partner.');

  useEffect(() => {
    setSlots(Array(len).fill(''));
    setMsg('Match every complementary DNA nucleotide (A↔T, C↔G).');
  }, [resetCounter, len]);

  useEffect(() => {
    if (hintCounter > 0) {
      const idx = template.findIndex((b, i) => slots[i] !== DNA_PAIR[b]);
      if (idx >= 0) setMsg(`Hint: Position ${idx + 1} (${template[idx]}) pairs with ${DNA_PAIR[template[idx]]}.`);
    }
  }, [hintCounter, template, slots]);

  const right = template.filter((b, i) => slots[i] === DNA_PAIR[b]).length;
  useEffect(() => {
    onStatusChange?.(`${right}/${len} Paired`);
  }, [right, len, onStatusChange]);

  const cycleBase = (idx: number) => {
    const order = ['A', 'T', 'C', 'G'];
    playClick(muted);
    setSlots((prev) => {
      const next = [...prev];
      const cur = order.indexOf(next[idx]);
      next[idx] = order[(cur + 1) % 4];
      return next;
    });
  };

  const verify = () => {
    if (right === len) {
      playPickup(muted);
      setMsg('Helix bonded with 100% integrity! Containment vault unsealed.');
      onWin({ note: `Spliced ${len}-pair Omega DNA strand` });
    } else {
      playError(muted);
      setMsg(`${len - right} strand pair(s) mismatched. Check A↔T and C↔G!`);
    }
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ backgroundColor: blueprint.theme.surface, borderColor: blueprint.theme.border }}>
      <div className="flex items-center justify-between text-xs font-semibold" style={{ color: blueprint.theme.accent }}>
        <span className="flex items-center gap-2"><Dna className="w-4 h-4" />Double Helix Splicer (A↔T · C↔G)</span>
        <span className="font-mono tabular-nums">{right}/{len} Bonded</span>
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${len}, minmax(0, 1fr))` }}>
        {template.map((b, i) => {
          const val = slots[i];
          const ok = val === DNA_PAIR[b];
          return (
            <div key={i} className="flex flex-col items-center gap-2">
              <div
                className="w-full h-11 rounded-md flex items-center justify-center font-mono font-bold text-sm text-[#0D1419]"
                style={{ backgroundColor: DNA_COLORS[b] }}
              >
                {b}
              </div>
              <div className="w-1 h-4 rounded-full" style={{ backgroundColor: ok ? '#4ADE80' : val ? '#F43F5E' : '#334155' }} />
              <button
                type="button"
                onClick={() => cycleBase(i)}
                className="w-full h-12 rounded-md border-2 font-mono font-bold text-sm cursor-pointer transition-all"
                style={{
                  backgroundColor: val ? `${DNA_COLORS[val]}26` : 'rgba(255,255,255,0.04)',
                  borderColor: ok ? '#4ADE80' : val ? DNA_COLORS[val] : blueprint.theme.border,
                  color: val ? DNA_COLORS[val] : blueprint.theme.muted,
                }}
              >
                {val || '?'}
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={verify}
        className="w-full min-h-[46px] rounded-lg text-sm font-semibold cursor-pointer"
        style={{ backgroundColor: right === len ? '#16A34A' : blueprint.theme.accent, color: right === len ? '#FFF' : '#0D1419' }}
      >
        Verify Helix Strand
      </button>
      <p className="text-xs opacity-85">{msg}</p>
    </div>
  );
}
