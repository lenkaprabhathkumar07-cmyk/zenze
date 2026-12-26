let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!sharedCtx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      sharedCtx = new AC();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

export function playTone(
  freq: number,
  duration = 0.14,
  type: OscillatorType = 'triangle',
  volume = 0.12,
  muted = false
): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    // ignore audio block
  }
}

export function playClick(muted = false): void {
  playTone(520, 0.055, 'triangle', 0.07, muted);
}

export function playPickup(muted = false): void {
  playTone(620, 0.09, 'sine', 0.09, muted);
  setTimeout(() => playTone(880, 0.14, 'sine', 0.1, muted), 70);
}

export function playError(muted = false): void {
  playTone(170, 0.18, 'sawtooth', 0.09, muted);
  setTimeout(() => playTone(135, 0.22, 'sawtooth', 0.08, muted), 110);
}

export function playSnap(muted = false): void {
  playTone(340, 0.07, 'square', 0.06, muted);
  setTimeout(() => playTone(510, 0.09, 'triangle', 0.07, muted), 45);
}

export function playWinFanfare(muted = false): void {
  const notes = [440, 554.37, 659.25, 880];
  notes.forEach((n, idx) => {
    setTimeout(() => playTone(n, 0.28, 'triangle', 0.11, muted), idx * 95);
  });
}

export function playBell(muted = false): void {
  playTone(293.66, 0.55, 'sine', 0.14, muted);
  playTone(587.33, 0.45, 'triangle', 0.06, muted);
}

export function playOrganNote(noteIdx: number, muted = false): void {
  const scale = [261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88];
  const f = scale[noteIdx % scale.length];
  playTone(f, 0.42, 'sawtooth', 0.06, muted);
  playTone(f * 2, 0.35, 'triangle', 0.04, muted);
}
