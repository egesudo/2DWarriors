import { GameSettings, WeaponId } from './types';

export interface SpatialAudioParams {
  listenerX: number;
  listenerY: number;
  sourceX: number;
  sourceY: number;
  maxRange?: number;
  boostRadius?: number;
}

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

  private resolveSpatial(
    baseVol: number,
    spatial?: SpatialAudioParams
  ): { vol: number; pan: number } | null {
    const masterSfx = this.getGain();
    if (masterSfx <= 0.005) return null;
    if (!spatial) {
      const vol = masterSfx * baseVol;
      return vol > 0.004 ? { vol, pan: 0 } : null;
    }

    const dx = spatial.sourceX - spatial.listenerX;
    const dy = spatial.sourceY - spatial.listenerY;
    const dist = Math.hypot(dx, dy);
    const maxRange = spatial.maxRange ?? 540;
    if (dist >= maxRange) return null;

    const atten = Math.pow(1 - dist / maxRange, 1.7);
    const boost =
      spatial.boostRadius && dist <= spatial.boostRadius
        ? 1 + (1 - dist / spatial.boostRadius) * 0.28
        : 1;
    const vol = Math.min(1, masterSfx * baseVol * atten * boost);
    if (vol <= 0.004) return null;

    const pan = Math.max(-0.9, Math.min(0.9, dx / 480));
    return { vol, pan };
  }

  private routeSpatial(node: AudioNode, pan: number): void {
    if (!this.ctx) return;
    if (Math.abs(pan) > 0.01 && typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(pan, this.ctx.currentTime);
      node.connect(panner);
      panner.connect(this.ctx.destination);
    } else {
      node.connect(this.ctx.destination);
    }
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

  public playWeaponSwitch(weaponId: WeaponId): void {
    const vol = this.getGain() * 0.34;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = weaponId === 'shotgun' ? 'sawtooth' : 'triangle';

    if (weaponId === 'shotgun') {
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.setValueAtTime(340, now + 0.045);
    } else if (weaponId === 'pistol') {
      osc.frequency.setValueAtTime(680, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.055);
    } else if (weaponId === 'smg') {
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.setValueAtTime(720, now + 0.035);
    } else {
      osc.frequency.setValueAtTime(390, now);
      osc.frequency.setValueAtTime(520, now + 0.04);
    }

    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playReload(
    stage: 'start' | 'shell' | 'complete',
    weaponId: WeaponId = 'rifle'
  ): void {
    const vol = this.getGain() * 0.4;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    if (weaponId === 'shotgun') {
      if (stage === 'start') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(260, now + 0.055);
        g.gain.setValueAtTime(vol * 0.75, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.075);
      } else if (stage === 'shell') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.setValueAtTime(430, now + 0.03);
        g.gain.setValueAtTime(vol * 0.85, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.08);
      } else {
        // Heavy pump-rack chck-clack
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.setValueAtTime(460, now + 0.065);
        g.gain.setValueAtTime(vol * 0.9, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.15);
      }
      return;
    }

    osc.type = weaponId === 'pistol' ? 'sine' : 'triangle';
    if (stage === 'complete') {
      if (weaponId === 'pistol') {
        osc.frequency.setValueAtTime(660, now);
        osc.frequency.setValueAtTime(980, now + 0.04);
      } else if (weaponId === 'smg') {
        osc.frequency.setValueAtTime(560, now);
        osc.frequency.setValueAtTime(840, now + 0.038);
      } else {
        osc.frequency.setValueAtTime(430, now);
        osc.frequency.setValueAtTime(710, now + 0.05);
      }
    } else {
      if (weaponId === 'pistol') {
        osc.frequency.setValueAtTime(720, now);
        osc.frequency.setValueAtTime(440, now + 0.035);
      } else if (weaponId === 'smg') {
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.setValueAtTime(380, now + 0.035);
      } else {
        osc.frequency.setValueAtTime(500, now);
        osc.frequency.setValueAtTime(300, now + 0.045);
      }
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

  public playFlareLaunch(): void {
    const vol = this.getGain() * 0.38;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Launcher pop thump + rising igniter chirp
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.16);
    og.gain.setValueAtTime(vol * 0.65, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(og);
    og.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);

    // Chemical flare sizzle hiss
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, now);
      filter.frequency.exponentialRampToValueAtTime(2800, now + 0.28);
      filter.Q.setValueAtTime(1.4, now);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.55, now + 0.02);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      noise.connect(filter);
      filter.connect(ng);
      ng.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.35);
    }
  }

  public playFlareBounce(): void {
    const vol = this.getGain() * 0.2;
    if (vol <= 0.005) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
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

  public playSteamValveTick(spatial?: SpatialAudioParams): void {
    const res = this.resolveSpatial(0.08, spatial);
    if (!res) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.035);
    g.gain.setValueAtTime(res.vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(g);
    this.routeSpatial(g, res.pan);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public playSteamHiss(spatial?: SpatialAudioParams): void {
    const res = this.resolveSpatial(0.28, spatial);
    if (!res) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2600, now);
    filter.frequency.exponentialRampToValueAtTime(1850, now + 0.38);
    filter.Q.setValueAtTime(1.5, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.005, now);
    g.gain.linearRampToValueAtTime(res.vol, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    noise.connect(filter);
    filter.connect(g);
    this.routeSpatial(g, res.pan);
    noise.start(now);
    noise.stop(now + 0.44);
  }

  public playSteamVentActive(spatial?: SpatialAudioParams): void {
    const res = this.resolveSpatial(0.27, spatial);
    if (!res) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1180 + Math.random() * 240, now);
    filter.frequency.exponentialRampToValueAtTime(720, now + 0.3);
    filter.Q.setValueAtTime(0.85, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(res.vol, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    noise.connect(filter);
    filter.connect(g);
    this.routeSpatial(g, res.pan);
    noise.start(now);
    noise.stop(now + 0.34);
  }

  public playSandSwirl(intensity: number, spatial?: SpatialAudioParams): void {
    const res = this.resolveSpatial(0.16 * Math.max(0.3, Math.min(1.15, intensity)), spatial);
    if (!res) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340 + intensity * 260, now);
    filter.frequency.exponentialRampToValueAtTime(210, now + 0.34);
    filter.Q.setValueAtTime(1.8, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.005, now);
    g.gain.linearRampToValueAtTime(res.vol, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    noise.connect(filter);
    filter.connect(g);
    this.routeSpatial(g, res.pan);
    noise.start(now);
    noise.stop(now + 0.4);
  }

  public playPowerHum(isWarning: boolean, spatial?: SpatialAudioParams): void {
    const res = this.resolveSpatial(isWarning ? 0.14 : 0.08, spatial);
    if (!res) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isWarning ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(isWarning ? 120 : 60, now);
    g.gain.setValueAtTime(0.004, now);
    g.gain.linearRampToValueAtTime(res.vol, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isWarning ? 0.22 : 0.28));
    osc.connect(g);
    this.routeSpatial(g, res.pan);
    osc.start(now);
    osc.stop(now + 0.3);

    if (isWarning && this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2800, now);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(res.vol * 0.5, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      noise.connect(hp);
      hp.connect(ng);
      this.routeSpatial(ng, res.pan);
      noise.start(now);
      noise.stop(now + 0.1);
    }
  }

  public playElectricZap(spatial?: SpatialAudioParams): void {
    const res = this.resolveSpatial(0.36, spatial);
    if (!res) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.09);
    osc.frequency.setValueAtTime(680, now + 0.095);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);
    g.gain.setValueAtTime(res.vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(g);
    this.routeSpatial(g, res.pan);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playElectricArcLoop(spatial?: SpatialAudioParams): void {
    const res = this.resolveSpatial(0.2, spatial);
    if (!res) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160 + Math.random() * 90, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.18);
    g.gain.setValueAtTime(res.vol * 0.75, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    this.routeSpatial(g, res.pan);
    osc.start(now);
    osc.stop(now + 0.21);

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3400 + Math.random() * 900, now);
      bp.Q.setValueAtTime(2.2, now);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(res.vol * 0.65, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      noise.connect(bp);
      bp.connect(ng);
      this.routeSpatial(ng, res.pan);
      noise.start(now);
      noise.stop(now + 0.13);
    }
  }

  public playTripwireBuzz(spatial?: SpatialAudioParams): void {
    const res = this.resolveSpatial(0.14, spatial);
    if (!res) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Subtle taut wire resonance + armed piezo shimmer
    const hum = this.ctx.createOscillator();
    const hg = this.ctx.createGain();
    hum.type = 'triangle';
    hum.frequency.setValueAtTime(185, now);
    hg.gain.setValueAtTime(0.004, now);
    hg.gain.linearRampToValueAtTime(res.vol * 0.75, now + 0.03);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    hum.connect(hg);
    this.routeSpatial(hg, res.pan);
    hum.start(now);
    hum.stop(now + 0.21);

    const shimmer = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(1640, now);
    shimmer.frequency.setValueAtTime(1710, now + 0.06);
    sg.gain.setValueAtTime(res.vol * 0.32, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    shimmer.connect(sg);
    this.routeSpatial(sg, res.pan);
    shimmer.start(now);
    shimmer.stop(now + 0.13);
  }

  public playMineTick(urgent: boolean, spatial?: SpatialAudioParams): void {
    const res = this.resolveSpatial(urgent ? 0.26 : 0.14, spatial);
    if (!res) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = urgent ? 'square' : 'sine';
    osc.frequency.setValueAtTime(urgent ? 1980 : 1540, now);
    osc.frequency.exponentialRampToValueAtTime(urgent ? 1320 : 980, now + 0.045);
    g.gain.setValueAtTime(res.vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (urgent ? 0.065 : 0.05));
    osc.connect(g);
    this.routeSpatial(g, res.pan);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playMineChirp(spatial?: SpatialAudioParams): void {
    const res = this.resolveSpatial(0.32, spatial);
    if (!res) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.setValueAtTime(1760, now + 0.06);
    g.gain.setValueAtTime(res.vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    this.routeSpatial(g, res.pan);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playShockBlast(spatial?: SpatialAudioParams): void {
    const res = this.resolveSpatial(0.58, spatial);
    if (!res) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.28);
    og.gain.setValueAtTime(res.vol, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(og);
    this.routeSpatial(og, res.pan);
    osc.start(now);
    osc.stop(now + 0.31);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1200, now);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(res.vol * 0.55, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    noise.connect(filter);
    filter.connect(ng);
    this.routeSpatial(ng, res.pan);
    noise.start(now);
    noise.stop(now + 0.24);
  }

  public playTrapDisarm(spatial?: SpatialAudioParams): void {
    const res = this.resolveSpatial(0.34, spatial);
    if (!res) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.setValueAtTime(520, now + 0.045);
    g.gain.setValueAtTime(res.vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    this.routeSpatial(g, res.pan);
    osc.start(now);
    osc.stop(now + 0.12);
  }
}
