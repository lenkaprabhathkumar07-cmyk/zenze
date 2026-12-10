// Tactile Web Audio utility for ZENZE STYLE CHALLENGE — zero external audio files

let sharedCtx: AudioContext | null = null;
const AUDIO_MUTE_KEY = 'zenze_challenge_audio_muted';

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!sharedCtx) {
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === 'suspended') {
      sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

export function isChallengeAudioMuted(): boolean {
  try {
    return window.localStorage.getItem(AUDIO_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setChallengeAudioMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(AUDIO_MUTE_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
}

function playTone(freq: number, durationSec: number, type: OscillatorType, gainPeak: number, delaySec = 0) {
  if (isChallengeAudioMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  } catch {
    // ignore audio failure
  }
}

export function playTapSound(): void {
  playTone(520, 0.055, 'sine', 0.045);
}

export function playMatchSound(): void {
  playTone(587.33, 0.11, 'triangle', 0.06, 0);
  playTone(880, 0.14, 'triangle', 0.06, 0.07);
}

export function playSuccessSound(): void {
  playTone(523.25, 0.14, 'sine', 0.07, 0);
  playTone(659.25, 0.14, 'sine', 0.07, 0.09);
  playTone(783.99, 0.22, 'sine', 0.08, 0.18);
  playTone(1046.5, 0.3, 'triangle', 0.05, 0.27);
}

export function playErrorSound(): void {
  playTone(240, 0.14, 'sine', 0.05, 0);
  playTone(185, 0.18, 'sine', 0.045, 0.08);
}
