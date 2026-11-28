import { GameSettings, WeaponId } from './types';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private settings: GameSettings;

  constructor(settings: GameSettings) {
    this.settings = settings;
  }

  public updateSettings(settings: GameSettings): void {
    this.settings = settings;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private getGain(): number {
    if (this.settings.muted) return 0;
    return Math.max(0, Math.min(1, this.settings.masterVolume * this.settings.sfxVolume));
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const bufferSize = ctx.sampleRate * 1.2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public playShoot(weaponId: WeaponId, isEnemy = false): void {
    const vol = this.getGain() * (isEnemy ? 0.35 : 0.65);
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const pitchJitter = 0.94 + Math.random() * 0.12;

    // Noise burst (gunpowder crack)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const noiseGain = this.ctx.createGain();

    // Punch oscillator (body thump)
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();

    if (weaponId === 'shotgun') {
      filter.frequency.setValueAtTime(900 * pitchJitter, now);
      filter.Q.setValueAtTime(0.8, now);
      noiseGain.gain.setValueAtTime(vol * 0.9, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140 * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      oscGain.gain.setValueAtTime(vol * 0.85, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      noise.start(now);
      noise.stop(now + 0.23);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (weaponId === 'pistol') {
      filter.frequency.setValueAtTime(1650 * pitchJitter, now);
      filter.Q.setValueAtTime(1.1, now);
      noiseGain.gain.setValueAtTime(vol * 0.55, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(260 * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.065);
      oscGain.gain.setValueAtTime(vol * 0.42, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      noise.start(now);
      noise.stop(now + 0.095);
      osc.start(now);
      osc.stop(now + 0.075);
    } else if (weaponId === 'smg') {
      filter.frequency.setValueAtTime(1850 * pitchJitter, now);
      filter.Q.setValueAtTime(1.2, now);
      noiseGain.gain.setValueAtTime(vol * 0.45, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(210 * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.06);
      oscGain.gain.setValueAtTime(vol * 0.3, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      noise.start(now);
      noise.stop(now + 0.08);
      osc.start(now);
      osc.stop(now + 0.07);
    } else {
      // Tactical rifle
      filter.frequency.setValueAtTime(1400 * pitchJitter, now);
      filter.Q.setValueAtTime(0.95, now);
      noiseGain.gain.setValueAtTime(vol * 0.65, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(175 * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.09);
      oscGain.gain.setValueAtTime(vol * 0.5, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      noise.start(now);
      noise.stop(now + 0.13);
      osc.start(now);
      osc.stop(now + 0.1);
    }

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.ctx.destination);

    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
  }

  public playBossCannon(): void {
    const vol = this.getGain() * 0.68;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, now);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(vol, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(vol * 0.75, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    noise.connect(filter);
    filter.connect(ng);
    ng.connect(this.ctx.destination);
    osc.connect(og);
    og.connect(this.ctx.destination);

    noise.start(now);
    noise.stop(now + 0.21);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playSniperShot(): void {
    const vol = this.getGain() * 0.72;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(900, now);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(vol, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.2);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(vol * 0.5, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    noise.connect(filter);
    filter.connect(ng);
    ng.connect(this.ctx.destination);
    osc.connect(og);
    og.connect(this.ctx.destination);

    noise.start(now);
    noise.stop(now + 0.29);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playEmptyClick(): void {
    const vol = this.getGain() * 0.35;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.03);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playReload(complete = false): void {
    const vol = this.getGain() * 0.4;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    if (complete) {
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(680, now + 0.05);
    } else {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(320, now + 0.04);
    }
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playHitMarker(kill = false): void {
    const vol = this.getGain() * (kill ? 0.45 : 0.25);
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(kill ? 1480 : 1080, now);
    osc.frequency.exponentialRampToValueAtTime(kill ? 680 : 540, now + 0.05);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playPlayerHurt(): void {
    const vol = this.getGain() * 0.55;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playGrenadePin(): void {
    const vol = this.getGain() * 0.28;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1680, now);
    osc.frequency.exponentialRampToValueAtTime(1120, now + 0.045);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playGrenadeThrow(): void {
    const vol = this.getGain() * 0.35;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 0.6, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    noise.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + 0.17);
  }

  public playGrenadeBounce(): void {
    const vol = this.getGain() * 0.25;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.055);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playExplosion(): void {
    const vol = this.getGain() * 0.9;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.65);

    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(vol, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.72);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.45);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(vol * 0.9, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    noise.connect(filter);
    filter.connect(ng);
    ng.connect(this.ctx.destination);
    osc.connect(og);
    og.connect(this.ctx.destination);

    noise.start(now);
    noise.stop(now + 0.74);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playPickup(): void {
    const vol = this.getGain() * 0.35;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.setValueAtTime(780, now + 0.055);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playObjectiveComplete(): void {
    const vol = this.getGain() * 0.42;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [440, 554.37, 659.25];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.075);
      g.gain.setValueAtTime(vol, now + i * 0.075);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.075 + 0.24);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now + i * 0.075);
      osc.stop(now + i * 0.075 + 0.25);
    });
  }

  public playVictory(): void {
    const vol = this.getGain() * 0.45;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      g.gain.setValueAtTime(vol, now + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.35);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.36);
    });
  }

  public playGameOver(): void {
    const vol = this.getGain() * 0.45;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [330, 293.66, 220];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      g.gain.setValueAtTime(vol * 0.65, now + i * 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.34);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.35);
    });
  }
}
