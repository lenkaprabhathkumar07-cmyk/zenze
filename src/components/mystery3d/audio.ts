import type { Mystery3DMusicProfile } from '../../shared/types';

class Mystery3DAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientNodes: Array<{ stop: () => void }> = [];
  private ambientTimer: number | null = null;
  private muted = false;
  private activeProfile: Mystery3DMusicProfile | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.78;
      this.masterGain.connect(this.ctx.destination);

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.22;
      this.ambientGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.58;
      this.sfxGain.connect(this.masterGain);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.78, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public startAmbient(profile: Mystery3DMusicProfile): void {
    if (this.activeProfile === profile && this.ambientNodes.length > 0) return;
    this.stopAmbient();
    const ctx = this.ensureContext();
    if (!ctx || !this.ambientGain) return;
    this.activeProfile = profile;
    // Smooth ambient fade-in to prevent harsh pops on level transitions
    const startNow = ctx.currentTime;
    this.ambientGain.gain.cancelScheduledValues(startNow);
    this.ambientGain.gain.setValueAtTime(0.001, startNow);
    this.ambientGain.gain.linearRampToValueAtTime(0.22, startNow + 0.9);

    const scales: Record<Mystery3DMusicProfile, number[]> = {
      manor: [110, 130.81, 164.81, 196, 220],
      nautical: [82.41, 98, 123.47, 146.83, 196],
      ancient: [98, 103.83, 130.81, 146.83, 196],
      scifi: [110, 146.83, 164.81, 220, 261.63],
      clockwork: [92.5, 110, 138.59, 164.81, 220],
      forest: [98, 116.54, 146.83, 174.61, 196],
      waterfall: [110, 146.83, 164.81, 196, 246.94],
      garage: [65.41, 82.41, 98, 130.81, 146.83],
      factory: [55, 73.42, 82.41, 110, 123.47],
      graveyard: [73.42, 87.31, 110, 123.47, 146.83],
      urban: [82.41, 110, 123.47, 164.81, 196],
      indoor_echo: [92.5, 110, 138.59, 164.81, 220],
      snow: [130.81, 155.56, 196, 233.08, 261.63],
      desert: [110, 123.47, 146.83, 185, 220],
      cave: [65.41, 77.78, 98, 116.54, 130.81],
    };

    const notes = scales[profile] || scales.manor;
    const baseFreq = notes[0];

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    filter.type = 'lowpass';
    filter.frequency.value = profile === 'scifi' ? 660 : profile === 'garage' || profile === 'factory' ? 240 : 380;

    lfo.type = 'sine';
    lfo.frequency.value = profile === 'garage' || profile === 'factory' ? 0.22 : 0.14;
    lfoGain.gain.value = 75;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    osc1.type = profile === 'garage' || profile === 'factory' ? 'sawtooth' : profile === 'nautical' ? 'sine' : 'triangle';
    osc2.type = 'sine';
    osc1.frequency.value = baseFreq;
    osc2.frequency.value = baseFreq * 1.498;

    const droneGain = ctx.createGain();
    droneGain.gain.value = profile === 'garage' || profile === 'factory' ? 0.08 : 0.12;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(droneGain);
    droneGain.connect(this.ambientGain);

    osc1.start();
    osc2.start();
    lfo.start();
    this.ambientNodes.push(
      { stop: () => { try { osc1.stop(); osc1.disconnect(); } catch { /* ignore */ } } },
      { stop: () => { try { osc2.stop(); osc2.disconnect(); } catch { /* ignore */ } } },
      { stop: () => { try { lfo.stop(); lfo.disconnect(); } catch { /* ignore */ } } }
    );

    // Filtered noise texture bed for natural wind, rushing water, ventilation, or urban night hum
    const needsNoise =
      profile === 'forest' || profile === 'waterfall' || profile === 'graveyard' ||
      profile === 'snow' || profile === 'desert' || profile === 'urban' ||
      profile === 'garage' || profile === 'factory' || profile === 'cave';
    if (needsNoise) {
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const nFilter = ctx.createBiquadFilter();
      nFilter.type = profile === 'waterfall' ? 'bandpass' : 'lowpass';
      nFilter.frequency.value =
        profile === 'waterfall' ? 920 : profile === 'forest' || profile === 'snow' ? 420 : profile === 'garage' || profile === 'factory' ? 160 : 280;
      nFilter.Q.value = profile === 'waterfall' ? 0.7 : 1.1;

      const nGain = ctx.createGain();
      nGain.gain.value = profile === 'waterfall' ? 0.24 : profile === 'snow' || profile === 'graveyard' ? 0.14 : 0.08;

      noiseSrc.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.ambientGain);
      noiseSrc.start();
      this.ambientNodes.push({
        stop: () => { try { noiseSrc.stop(); noiseSrc.disconnect(); } catch { /* ignore */ } },
      });
    }

    let step = 0;
    this.ambientTimer = window.setInterval(() => {
      if (!this.ctx || this.muted || !this.ambientGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const noteOsc = this.ctx.createOscillator();
      const noteGain = this.ctx.createGain();
      const freq = notes[(step * 2 + (step % 3)) % notes.length] * (step % 2 === 0 ? 2 : 1);
      step++;

      noteOsc.type = profile === 'clockwork' ? 'triangle' : 'sine';
      noteOsc.frequency.setValueAtTime(freq, now);

      noteGain.gain.setValueAtTime(0.0001, now);
      noteGain.gain.exponentialRampToValueAtTime(profile === 'nautical' ? 0.07 : 0.048, now + 0.16);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.3);

      noteOsc.connect(noteGain);
      noteGain.connect(this.ambientGain);
      noteOsc.start(now);
      noteOsc.stop(now + 2.35);

      if (profile === 'forest' && step % 3 === 0) {
        // Gentle distant birdsong chirp
        const bird = this.ctx.createOscillator();
        const bGain = this.ctx.createGain();
        bird.type = 'sine';
        bird.frequency.setValueAtTime(1650 + (step % 4) * 180, now + 0.3);
        bird.frequency.exponentialRampToValueAtTime(2200, now + 0.44);
        bGain.gain.setValueAtTime(0.0001, now + 0.3);
        bGain.gain.exponentialRampToValueAtTime(0.032, now + 0.34);
        bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
        bird.connect(bGain);
        bGain.connect(this.ambientGain);
        bird.start(now + 0.3);
        bird.stop(now + 0.6);
      } else if (profile === 'cave' && step % 2 === 0) {
        // Resonant water drip echo
        const drip = this.ctx.createOscillator();
        const dGain = this.ctx.createGain();
        drip.type = 'sine';
        drip.frequency.setValueAtTime(840 + (step % 3) * 120, now + 0.5);
        drip.frequency.exponentialRampToValueAtTime(520, now + 0.68);
        dGain.gain.setValueAtTime(0.04, now + 0.5);
        dGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
        drip.connect(dGain);
        dGain.connect(this.ambientGain);
        drip.start(now + 0.5);
        drip.stop(now + 0.75);
      } else if (profile === 'graveyard' && step % 6 === 0) {
        // Distant low thunder roll
        const th = this.ctx.createOscillator();
        const tGain = this.ctx.createGain();
        th.type = 'triangle';
        th.frequency.setValueAtTime(62, now + 0.2);
        th.frequency.exponentialRampToValueAtTime(34, now + 2.1);
        tGain.gain.setValueAtTime(0.0001, now + 0.2);
        tGain.gain.exponentialRampToValueAtTime(0.11, now + 0.55);
        tGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
        th.connect(tGain);
        tGain.connect(this.ambientGain);
        th.start(now + 0.2);
        th.stop(now + 2.25);
      } else if (profile === 'clockwork') {
        const tickOsc = this.ctx.createOscillator();
        const tickG = this.ctx.createGain();
        tickOsc.type = 'square';
        tickOsc.frequency.setValueAtTime(step % 2 === 0 ? 920 : 780, now + 0.45);
        tickG.gain.setValueAtTime(0.025, now + 0.45);
        tickG.gain.exponentialRampToValueAtTime(0.0001, now + 0.49);
        tickOsc.connect(tickG);
        tickG.connect(this.ambientGain);
        tickOsc.start(now + 0.45);
        tickOsc.stop(now + 0.5);
      }
    }, profile === 'clockwork' ? 2000 : 2800);
  }

  public stopAmbient(): void {
    if (this.ambientTimer !== null) {
      window.clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
    if (this.ambientGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.ambientGain.gain.cancelScheduledValues(now);
      this.ambientGain.gain.setTargetAtTime(0.0001, now, 0.08);
    }
    const toStop = this.ambientNodes;
    this.ambientNodes = [];
    this.activeProfile = null;
    for (const node of toStop) {
      node.stop();
    }
  }

  public playFootstep(surface: 'wood' | 'stone' | 'metal' = 'stone'): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = surface === 'metal' ? 'triangle' : 'sine';
    const base = surface === 'metal' ? 195 : surface === 'wood' ? 142 : 108;
    osc.frequency.setValueAtTime(base + (Math.random() - 0.5) * 16, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.08);

    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public playHoverTick(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    g.gain.setValueAtTime(0.028, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.035);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playDialClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.045);
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playDoorCreak(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.linearRampToValueAtTime(240, now + 0.2);
    osc.frequency.linearRampToValueAtTime(122, now + 0.48);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 410;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.15, now + 0.07);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.49);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.52);
  }

  public playDrawerSlide(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(128, now);
    osc.frequency.linearRampToValueAtTime(86, now + 0.22);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playPickupChime(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      g.gain.setValueAtTime(0.14, now + idx * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.34);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.36);
    });
  }

  public playPaperInspect(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 0.16);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.42));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1750;
    const g = ctx.createGain();
    g.gain.value = 0.24;
    noise.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    noise.start(now);
  }

  public playSecretRumble(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(66, now);
    osc.frequency.linearRampToValueAtTime(45, now + 0.72);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 175;
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.74);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.76);
  }

  public playSwitchClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(145, now + 0.085);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playLockedBeep(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.setValueAtTime(110, now + 0.09);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playTrapZap(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(430, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.36);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playMissionStepComplete(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    // Soft, refined antique-chime triad (G4 -> B4 -> D5) — distinct from pickup & victory sounds
    [392.0, 493.88, 587.33].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + idx * 0.065;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.095, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.46);
    });
  }

  public playDoorUnlock(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    // Mechanical brass bolt snap followed by warm release chime
    const bolt = ctx.createOscillator();
    const bg = ctx.createGain();
    bolt.type = 'triangle';
    bolt.frequency.setValueAtTime(420, now);
    bolt.frequency.exponentialRampToValueAtTime(160, now + 0.085);
    bg.gain.setValueAtTime(0.2, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    bolt.connect(bg);
    bg.connect(this.sfxGain);
    bolt.start(now);
    bolt.stop(now + 0.1);

    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + 0.07 + idx * 0.065;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  public playClueDiscovered(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    [523.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + idx * 0.08;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playPuzzleSolved(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    [329.63, 415.3, 493.88, 659.25, 987.77].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + idx * 0.06;
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.125, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

  public playDistantThunder(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const dur = 2.4;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      const p = i / bufSize;
      const env = Math.sin(Math.min(1, p * 4) * Math.PI * 0.5) * Math.pow(1 - p, 1.8);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(160, now);
    lp.frequency.exponentialRampToValueAtTime(58, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
  }

  public playVictoryChord(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    [261.63, 329.63, 392.0, 523.25, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      g.gain.setValueAtTime(0.16, now + idx * 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.9);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.95);
    });
  }
}

export const mystery3dAudio = new Mystery3DAudioEngine();
