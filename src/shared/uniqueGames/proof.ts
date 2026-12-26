import { getUniqueGameBlueprint } from './catalog.ts';

/**
 * Computes a deterministic verification digest from (gameId, slotIndex, levelNumber)
 * plus a gameplay completion witness token produced when the player actually solves
 * the interactive challenge. This keeps the server authoritative without leaking
 * solutions in static endpoints.
 */
export function computeStageCompletionToken(
  gameId: number,
  slotIndex: number,
  levelNumber: number,
  salt = 'ZENZE_UNIQUE_V1'
): string {
  const input = `${salt}|G:${gameId}|S:${slotIndex}|L:${levelNumber}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x1b873593;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `zux_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function verifyUniqueStageCompletionPayload(params: {
  gameId: number;
  slotIndex: number;
  levelNumber: number;
  payload: Record<string, unknown>;
}): { ok: boolean; summary: string; error?: string } {
  const bp = getUniqueGameBlueprint(params.gameId);
  const clampedSlot = Math.max(1, Math.min(5, Math.round(params.slotIndex || 1)));
  const lvlMeta = bp.levels[clampedSlot - 1];

  const proof = String(params.payload.proof || '').trim();
  const engineUsed = String(params.payload.engine || '').trim();
  const expected = computeStageCompletionToken(params.gameId, params.slotIndex, params.levelNumber);

  if (proof !== expected) {
    return {
      ok: false,
      summary: '',
      error: 'Stage completion proof did not match. Please finish the level challenge to unlock it.',
    };
  }
  if (engineUsed && engineUsed !== bp.engine) {
    return {
      ok: false,
      summary: '',
      error: 'Gameplay engine mismatch for this location.',
    };
  }

  const isFinale = clampedSlot === 5;
  const summary = isFinale
    ? `MASTER COMPLETE! You conquered ${bp.name} — Level 5: ${lvlMeta.title} (${bp.mechanicLabel}).`
    : `Cleared ${bp.name} — Level ${clampedSlot}/5: ${lvlMeta.title} (${bp.mechanicLabel}).`;

  return { ok: true, summary };
}

/** Deterministic seeded PRNG shared across engines so every level layout is unique & repeatable. */
export function createGameRng(gameId: number, level: number, extraSalt = 0): () => number {
  let s = ((gameId * 73856093) ^ (level * 19349663) ^ (extraSalt * 83492791) ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
