// Procedural Web Audio API synthesizer for Grand Meridian: Solo Survivor
// Zero external audio files — 100% procedural spatial SFX and cinematic music bed.

export class GrandMeridianAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private musicTimer: number | null = null;
  private musicMode: 'off' | 'intro' | 'combat' | 'victory' | 'gameover' = 'off';
  private musicStep = 0;
  private muted = false;

  unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.72;
        this.masterGain.connect(this.ctx.destination);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.24;
        this.musicGain.connect(this.masterGain);

        this.noiseBuffer = this.createNoiseBuffer(this.ctx, 1.5);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      // Audio unavailable
    }
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  setMuted(nextMuted: boolean): void {
    this.muted = nextMuted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(nextMuted ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMusicMode(mode: 'off' | 'intro' | 'combat' | 'victory' | 'gameover'): void {
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    this.musicStep = 0;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (mode === 'off') return;
    this.unlock();

    const intervalMs = mode === 'combat' ? 420 : mode === 'intro' ? 680 : 900;
    this.playMusicPulse();
    this.musicTimer = window.setInterval(() => {
      if (this.ctx && this.ctx.state === 'running' && !this.muted) {
        this.playMusicPulse();
      }
    }, intervalMs);
  }

  private playMusicPulse(): void {
    if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const step = this.musicStep++;

    if (this.musicMode === 'intro') {
      const notes = [55.0, 55.0, 58.27, 49.0, 55.0, 65.41, 49.0, 41.2];
      const freq = notes[step % notes.length];
      this.synthTone(freq, 'sawtooth', now, 0.9, 0.18, 220, this.musicGain);
      if (step % 2 === 0) {
        this.synthTone(freq * 2, 'triangle', now, 0.6, 0.08, 440, this.musicGain);
      }
      if (step % 4 === 0) {
        this.synthKick(now, 0.22, this.musicGain);
      }
    } else if (this.musicMode === 'combat') {
      const bass = [73.42, 73.42, 87.31, 73.42, 65.41, 73.42, 98.0, 82.41];
      const freq = bass[step % bass.length];
      this.synthTone(freq, 'sawtooth', now, 0.26, 0.16, 360, this.musicGain);
      if (step % 2 === 0) {
        this.synthKick(now, 0.24, this.musicGain);
      }
      if (step % 4 === 2) {
        this.synthHiHat(now, 0.06, this.musicGain);
      }
    } else if (this.musicMode === 'victory') {
      const chord = [130.81, 164.81, 196.0, 261.63];
      if (step < 6) {
        const f = chord[step % chord.length];
        this.synthTone(f, 'triangle', now, 1.35, 0.18, 1200, this.musicGain);
        this.synthTone(f * 2, 'sine', now, 1.1, 0.08, 1800, this.musicGain);
      }
    } else if (this.musicMode === 'gameover') {
      const notes = [110.0, 98.0, 87.31, 73.42];
      if (step < 4) {
        this.synthTone(notes[step], 'sawtooth', now, 0.95, 0.14, 300, this.musicGain);
      }
    }
  }

  private synthTone(
    freq: number,
    type: OscillatorType,
    startTime: number,
    duration: number,
    gainAmt: number,
    cutoff: number,
    dest: AudioNode
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, startTime);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainAmt, startTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.04);
  }

  private synthKick(startTime: number, amp: number, dest: AudioNode): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, startTime);
    osc.frequency.exponentialRampToValueAtTime(36, startTime + 0.14);
    gain.gain.setValueAtTime(amp, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.19);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + 0.22);
  }

  private synthHiHat(startTime: number, amp: number, dest: AudioNode): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6500, startTime);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(amp, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.06);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(startTime);
    src.stop(startTime + 0.07);
  }

  playHeroShot(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Punchy gunshot noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.16);
    filter.Q.value = 0.85;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.58, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.24);

    // Sub punch
    this.synthKick(now, 0.45, this.masterGain);

    // Subtle metallic lobby echo tail
    const tail = this.ctx.createBufferSource();
    tail.buffer = this.noiseBuffer;
    const tailFilter = this.ctx.createBiquadFilter();
    tailFilter.type = 'lowpass';
    tailFilter.frequency.setValueAtTime(680, now + 0.05);
    const tailGain = this.ctx.createGain();
    tailGain.gain.setValueAtTime(0.0001, now + 0.04);
    tailGain.gain.linearRampToValueAtTime(0.11, now + 0.09);
    tailGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    tail.connect(tailFilter);
    tailFilter.connect(tailGain);
    tailGain.connect(this.masterGain);
    tail.start(now + 0.04);
    tail.stop(now + 0.45);
  }

  playEnemyShot(distance = 12, pan = 0): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0.12, Math.min(0.45, 4.2 / (distance + 6)));

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(760, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.14);
    filter.Q.value = 1.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(atten, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);

    const out: AudioNode =
      typeof this.ctx.createStereoPanner === 'function'
        ? (() => {
            const p = this.ctx.createStereoPanner();
            p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
            p.connect(this.masterGain!);
            return p;
          })()
        : this.masterGain;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(now);
    src.stop(now + 0.2);
  }

  playHitMarker(isDefeat = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.synthTone(isDefeat ? 1320 : 1850, 'triangle', now, isDefeat ? 0.11 : 0.05, 0.22, 4000, this.masterGain);
    if (isDefeat) {
      this.synthTone(980, 'sine', now + 0.07, 0.18, 0.2, 2400, this.masterGain);
      this.synthTone(1560, 'triangle', now + 0.12, 0.22, 0.16, 3600, this.masterGain);
    }
  }

  playHeroDamaged(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.synthKick(now, 0.55, this.masterGain);
    this.synthTone(150, 'sawtooth', now, 0.18, 0.24, 520, this.masterGain);
  }

  playReload(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Magazine eject
    this.synthTone(420, 'square', now, 0.055, 0.12, 1600, this.masterGain);
    this.synthTone(260, 'triangle', now + 0.05, 0.07, 0.1, 1200, this.masterGain);
    // Magazine lock-in
    this.synthTone(340, 'square', now + 0.52, 0.06, 0.16, 1800, this.masterGain);
    this.synthTone(520, 'triangle', now + 0.57, 0.08, 0.14, 2200, this.masterGain);
    // Slide rack
    this.synthTone(880, 'sawtooth', now + 0.88, 0.08, 0.14, 2800, this.masterGain);
    this.synthTone(1240, 'triangle', now + 0.96, 0.06, 0.12, 3200, this.masterGain);
  }

  playEmptyClick(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.synthTone(1450, 'square', now, 0.03, 0.12, 2600, this.masterGain);
  }

  playAmmoCollect(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.synthTone(523.25, 'triangle', now, 0.11, 0.22, 2600, this.masterGain);
    this.synthTone(659.25, 'triangle', now + 0.07, 0.12, 0.22, 2800, this.masterGain);
    this.synthTone(783.99, 'triangle', now + 0.14, 0.22, 0.24, 3400, this.masterGain);
  }

  playDash(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(1100, now + 0.16);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  playJump(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.11);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playLanding(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    this.synthKick(now, 0.2, this.masterGain);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.11);
  }

  playCrouch(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.synthTone(190, 'triangle', now, 0.07, 0.09, 640, this.masterGain);
  }

  playDefeatBurst(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    this.synthKick(now, 0.5, this.masterGain);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(980, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.36);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.4);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.42);
  }

  playNewsStinger(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.synthTone(440, 'sawtooth', now, 0.14, 0.14, 1800, this.masterGain);
    this.synthTone(554.37, 'sawtooth', now + 0.1, 0.14, 0.14, 1800, this.masterGain);
    this.synthTone(659.25, 'sawtooth', now + 0.2, 0.45, 0.18, 2200, this.masterGain);
  }

  playHeroDialogueCue(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.synthKick(now, 0.36, this.masterGain);
    this.synthTone(110, 'sawtooth', now, 0.55, 0.18, 420, this.masterGain);
  }

  playVictoryCue(): void {
    this.setMusicMode('victory');
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.synthTone(261.63, 'triangle', now, 0.65, 0.22, 2200, this.masterGain);
    this.synthTone(329.63, 'triangle', now + 0.12, 0.65, 0.22, 2400, this.masterGain);
    this.synthTone(392.0, 'triangle', now + 0.24, 0.85, 0.24, 2800, this.masterGain);
    this.synthTone(523.25, 'triangle', now + 0.36, 1.1, 0.26, 3200, this.masterGain);
  }

  playGameOverCue(): void {
    this.setMusicMode('gameover');
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.synthTone(220, 'sawtooth', now, 0.45, 0.2, 700, this.masterGain);
    this.synthTone(174.61, 'sawtooth', now + 0.25, 0.55, 0.2, 550, this.masterGain);
    this.synthTone(130.81, 'sawtooth', now + 0.55, 0.9, 0.22, 420, this.masterGain);
  }

  dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.musicMode = 'off';
    try {
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.noiseBuffer = null;
  }
}
