// Zero-dependency procedural Web Audio API synthesizer for Outbreak Survivors.
// Safely auto-resumes on first user gesture and never throws if audio is unavailable.

import type { StorySpeakerId } from '../game/types';

export type XpGemTier = 'small' | 'medium' | 'large' | 'mega';

const BRIEFING_BASS_PATTERN = [
  45, 0, 0, 45, 48, 0, 43, 0,
  41, 0, 0, 41, 43, 0, 40, 0,
];

const BOSS_BASS_PATTERN = [
  38, 38, 50, 38, 38, 41, 38, 43,
  38, 38, 50, 38, 39, 39, 36, 38,
];

const PENTATONIC_RATIOS = [
  1.0,      // D5
  1.12246,  // E5
  1.33484,  // G5
  1.49831,  // A5
  1.7818,   // C6
  2.0,      // D6
  2.24492,  // E6
  2.66968,  // G6
  2.99661,  // A6
];

// Dark retro-industrial D minor / Phrygian bass sequence (MIDI notes)
const BASS_PATTERN = [
  38, 38, 0, 38, 41, 0, 38, 0,
  38, 38, 0, 39, 38, 0, 36, 0,
  38, 38, 0, 38, 43, 0, 41, 0,
  39, 39, 0, 38, 36, 0, 34, 36,
];

const ARP_PATTERN = [
  62, 0, 65, 0, 69, 0, 65, 0,
  62, 0, 63, 0, 69, 0, 70, 69,
  62, 0, 65, 0, 72, 0, 69, 0,
  63, 0, 62, 0, 60, 0, 57, 0,
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private musicDucked = false;
  private musicPlaying = false;
  private musicTimerId: number | null = null;
  private musicStep = 0;
  private bossMusicActive = false;

  private briefingPlaying = false;
  private briefingTimerId: number | null = null;
  private briefingStep = 0;

  private xpStreak = 0;
  private lastXpTime = 0;

  // Per-sound throttle timestamps (ms) to keep dense hordes crisp and clip-free
  private lastPlayed = new Map<string, number>();

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        void ctx.resume().catch(() => {});
      } catch {
        // Ignore browser autoplay errors
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      try {
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.025);
      } catch {
        // Ignore
      }
    }
  }

  public setMusicDucked(ducked: boolean): void {
    this.musicDucked = ducked;
    this.updateMusicGain();
  }

  public startMusic(): void {
    this.stopBriefingMusic();
    if (this.musicPlaying) return;
    this.musicPlaying = true;
    this.musicStep = 0;
    this.updateMusicGain();
    this.restartMusicInterval();
  }

  public setBossMusic(active: boolean): void {
    if (this.bossMusicActive === active) return;
    this.bossMusicActive = active;
    if (this.musicPlaying) {
      this.restartMusicInterval();
    }
  }

  private restartMusicInterval(): void {
    const stepMs = this.bossMusicActive ? 104 : 127; // Faster driving riff during boss fights
    if (this.musicTimerId !== null) {
      window.clearInterval(this.musicTimerId);
    }
    this.musicTimerId = window.setInterval(() => {
      this.tickMusic();
    }, stepMs);
  }

  public stopMusic(): void {
    this.musicPlaying = false;
    if (this.musicTimerId !== null) {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  public startBriefingMusic(): void {
    this.stopMusic();
    if (this.briefingPlaying) return;
    this.briefingPlaying = true;
    this.briefingStep = 0;

    if (this.briefingTimerId !== null) {
      window.clearInterval(this.briefingTimerId);
    }
    this.briefingTimerId = window.setInterval(() => {
      this.tickBriefingMusic();
    }, 240); // Tense Investigation / Briefing pulse
  }

  public stopBriefingMusic(): void {
    this.briefingPlaying = false;
    if (this.briefingTimerId !== null) {
      window.clearInterval(this.briefingTimerId);
      this.briefingTimerId = null;
    }
  }

  public dispose(): void {
    this.stopMusic();
    this.stopBriefingMusic();
    if (this.ctx) {
      try {
        void this.ctx.close().catch(() => {});
      } catch {
        // Ignore
      }
      this.ctx = null;
      this.masterGain = null;
      this.sfxGain = null;
      this.musicGain = null;
      this.noiseBuffer = null;
    }
  }

  // --- Signature Escalating XP Chime ---

  public playXp(tier: XpGemTier = 'small'): void {
    if (!this.canPlay('xp', 32)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const nowMs = performance.now();
    if (nowMs - this.lastXpTime > 350) {
      this.xpStreak = 0;
    } else {
      this.xpStreak = Math.min(this.xpStreak + 1, PENTATONIC_RATIOS.length - 1);
    }
    this.lastXpTime = nowMs;

    const baseFreq = tier === 'mega' ? 660 : tier === 'large' ? 587.33 : tier === 'medium' ? 523.25 : 493.88;
    const freq = baseFreq * PENTATONIC_RATIOS[this.xpStreak];
    const now = ctx.currentTime;
    const dur = tier === 'mega' ? 0.24 : 0.11;

    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc2.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.045);
    osc2.frequency.setValueAtTime(freq * 2, now);

    const vol = tier === 'mega' ? 0.22 : tier === 'large' ? 0.18 : 0.14;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + dur + 0.02);
    osc2.stop(now + dur + 0.02);
  }

  // --- Weapons ---

  public playSlash(): void {
    if (!this.canPlay('slash', 65)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.12);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    src.start(now);
    src.stop(now + 0.14);
  }

  public playPistol(): void {
    if (!this.canPlay('pistol', 45)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    // Crisp transient pop
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(340 + Math.random() * 40, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.065);
    oscGain.gain.setValueAtTime(0.16, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);

    // Filtered snap noise
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 950;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.18, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.07);
  }

  public playKnife(): void {
    if (!this.canPlay('knife', 40)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const base = 1100 + Math.random() * 250;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.055);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playShotgun(): void {
    if (!this.canPlay('shotgun', 90)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    // Heavy low punch
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.19);
    oGain.gain.setValueAtTime(0.28, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    osc.connect(oGain);
    oGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.22);

    // Wide boom noise
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.22);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.32, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  public playMolotov(): void {
    if (!this.canPlay('molotov', 110)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    // Glass shatter ping
    const ping = ctx.createOscillator();
    const pGain = ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(2400, now);
    ping.frequency.exponentialRampToValueAtTime(1100, now + 0.08);
    pGain.gain.setValueAtTime(0.11, now);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    ping.connect(pGain);
    pGain.connect(this.sfxGain);
    ping.start(now);
    ping.stop(now + 0.1);

    // Whooshing flame burst
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(360, now);
    filter.frequency.exponentialRampToValueAtTime(920, now + 0.09);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.28);
    filter.Q.value = 0.85;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.24, now + 0.03);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.31);
  }

  public playLightning(): void {
    if (!this.canPlay('lightning', 75)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1850, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.09);
    osc.frequency.setValueAtTime(1400, now + 0.05);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.16);
    oGain.gain.setValueAtTime(0.14, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(oGain);
    oGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2600;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.16, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.14);
  }

  // --- Combat & World ---

  public playHit(): void {
    if (!this.canPlay('hit', 42)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const pitch = 150 + Math.random() * 65;
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.045);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playKill(): void {
    if (!this.canPlay('kill', 55)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(540 + Math.random() * 200, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.09);
    filter.Q.value = 1.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.1);
  }

  public playPlayerHurt(): void {
    if (!this.canPlay('hurt', 140)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.linearRampToValueAtTime(62, now + 0.19);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playBarrelBreak(): void {
    if (!this.canPlay('barrel', 75)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.16);
    oGain.gain.setValueAtTime(0.18, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(oGain);
    oGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(820, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.18);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.2);
  }

  public playEmp(): void {
    if (!this.canPlay('emp', 180)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(1100, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.55);
    sub.frequency.setValueAtTime(160, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + 0.65);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.55);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);

    osc.connect(filter);
    filter.connect(gain);
    sub.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.7);
    sub.stop(now + 0.7);
  }

  public playCryo(): void {
    if (!this.canPlay('cryo', 150)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const notes = [1318.5, 1760, 2093, 2637];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.045);
      gain.gain.setValueAtTime(0.001, now + i * 0.045);
      gain.gain.linearRampToValueAtTime(0.11, now + i * 0.045 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.32);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.35);
    });

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 3400;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.15, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.35);
  }

  // --- Pickups & UI / Progression ---

  public playPickupScrap(): void {
    if (!this.canPlay('scrap', 45)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const freqs = [987.77, 1318.5];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      const t = now + idx * 0.045;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.11);
    });
  }

  public playHeal(): void {
    if (!this.canPlay('heal', 120)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99, 1046.5];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  public playLevelUp(): void {
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const notes = [392.0, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === notes.length - 1 ? 'triangle' : 'square';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (i === notes.length - 1 ? 0.42 : 0.16));
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  public playChestTick(): void {
    if (!this.canPlay('chestTick', 35)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(760 + Math.random() * 240, now);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playChestJackpot(): void {
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    chord.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'square';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  }

  public playEvolution(): void {
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const fanfare = [
      { f: 293.66, t: 0.0, d: 0.18 },
      { f: 440.0, t: 0.1, d: 0.18 },
      { f: 587.33, t: 0.2, d: 0.22 },
      { f: 739.99, t: 0.32, d: 0.22 },
      { f: 880.0, t: 0.44, d: 0.55 },
      { f: 1174.66, t: 0.44, d: 0.65 },
    ];
    fanfare.forEach((n) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, now + n.t);
      osc.frequency.setValueAtTime(n.f, now + n.t);
      gain.gain.setValueAtTime(0.001, now + n.t);
      gain.gain.linearRampToValueAtTime(0.15, now + n.t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.04);
    });
  }

  public playBossAlert(): void {
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.38;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(196, t);
      osc.frequency.linearRampToValueAtTime(110, t + 0.3);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 680;
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.33);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.35);
    }
  }

  public playVictory(): void {
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const notes = [392.0, 523.25, 659.25, 783.99, 659.25, 1046.5];
    const times = [0, 0.12, 0.24, 0.36, 0.5, 0.64];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === notes.length - 1 ? 'triangle' : 'square';
      const t = now + times[i];
      const dur = i === notes.length - 1 ? 0.8 : 0.18;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    });
  }

  public playGameOver(): void {
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const notes = [293.66, 277.18, 246.94, 196.0];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 720;
      const t = now + i * 0.2;
      const dur = i === notes.length - 1 ? 0.65 : 0.22;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.linearRampToValueAtTime(f * 0.92, t + dur);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    });
  }

  public playUiClick(): void {
    if (!this.canPlay('click', 35)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.045);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  // --- Story Cutscenes (Ace Attorney Blips & Dramatic Slam) ---

  public playVoiceBlip(speaker: StorySpeakerId): void {
    if (!this.canPlay('voiceBlip', 52)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    if (speaker === 'command') {
      // Filtered radio blip + faint static burst
      const osc = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(430 * jitter, now);
      bp.type = 'bandpass';
      bp.frequency.value = 1150;
      bp.Q.value = 2.4;
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
      osc.connect(bp);
      bp.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.046);

      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const nBp = ctx.createBiquadFilter();
        nBp.type = 'bandpass';
        nBp.frequency.value = 1900;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.035, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
        src.connect(nBp);
        nBp.connect(nGain);
        nGain.connect(this.sfxGain);
        src.start(now);
        src.stop(now + 0.04);
      }
      return;
    }

    if (speaker === 'patient_zero') {
      // Ominous detuned monster growl blip
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc1.type = 'sawtooth';
      osc2.type = 'square';
      osc1.frequency.setValueAtTime(135 * jitter, now);
      osc2.frequency.setValueAtTime(124 * jitter, now);
      filter.type = 'lowpass';
      filter.frequency.value = 480;
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.072);
      osc2.stop(now + 0.072);
      return;
    }

    const basePitch: Record<'elena' | 'marcus' | 'lin' | 'rico' | 'viktor' | 'kira', number> = {
      elena: 560,
      marcus: 235,
      lin: 690,
      rico: 620,
      viktor: 195,
      kira: 720,
    };
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type =
      speaker === 'marcus' || speaker === 'viktor'
        ? 'sawtooth'
        : speaker === 'kira'
          ? 'square'
          : speaker === 'lin'
            ? 'sine'
            : 'triangle';
    const f = basePitch[speaker] * jitter;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * (speaker === 'kira' ? 1.08 : 0.92), now + 0.036);
    gain.gain.setValueAtTime(0.001, now);
    const vol = speaker === 'viktor' ? 0.1 : speaker === 'marcus' ? 0.085 : speaker === 'kira' ? 0.075 : 0.1;
    gain.gain.linearRampToValueAtTime(vol, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.044);

    if (speaker === 'marcus' || speaker === 'viktor') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = speaker === 'viktor' ? 680 : 820;
      osc.connect(lp);
      lp.connect(gain);
    } else if (speaker === 'kira') {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      bp.Q.value = 1.4;
      osc.connect(bp);
      bp.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.048);
  }

  public playStorySlam(): void {
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    // Heavy sub desk-slam thud
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(160, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.24);
    subGain.gain.setValueAtTime(0.4, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.3);

    // Percussive snap noise
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.Q.value = 1.1;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.32, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      src.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.16);
    }

    // Tense dramatic minor chord brass stab (D minor)
    [293.66, 349.23, 440.0].forEach((freq) => {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2200, now);
      lp.frequency.exponentialRampToValueAtTime(560, now + 0.42);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.085, now + 0.014);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now);
      osc.stop(now + 0.48);
    });
  }

  private tickBriefingMusic(): void {
    if (!this.briefingPlaying || this.muted) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.musicGain) return;

    const now = ctx.currentTime;
    const idx = this.briefingStep % BRIEFING_BASS_PATTERN.length;
    this.briefingStep++;

    const note = BRIEFING_BASS_PATTERN[idx];
    if (note > 0) {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(note), now);
      lp.type = 'lowpass';
      lp.frequency.value = 340;
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.36);
    }

    // Sparse moody tactical sonar blip
    if (idx === 0 || idx === 10) {
      const ping = ctx.createOscillator();
      const pGain = ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(idx === 0 ? 880 : 659.25, now);
      pGain.gain.setValueAtTime(0.055, now);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      ping.connect(pGain);
      pGain.connect(this.musicGain);
      ping.start(now);
      ping.stop(now + 0.38);
    }
  }

  // --- Overhaul Combat & Tactical SFX ---

  public playDash(): void {
    if (!this.canPlay('dash', 90)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + 0.09);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.2);
    bp.Q.value = 1.2;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.24, now + 0.025);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    src.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.22);

    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(220, now);
    sub.frequency.exponentialRampToValueAtTime(70, now + 0.14);
    sGain.gain.setValueAtTime(0.18, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    sub.connect(sGain);
    sGain.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.16);
  }

  public playComboTier(tier: number): void {
    if (!this.canPlay('comboTier', 200)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const mult = tier >= 3 ? 1.35 : tier === 2 ? 1.18 : 1.0;
    const notes = [440, 554.37, 659.25].map((n) => n * mult);
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tier >= 3 ? 'sawtooth' : 'triangle';
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playBeaconTick(): void {
    if (!this.canPlay('beaconTick', 300)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046.5, now);
    osc.frequency.exponentialRampToValueAtTime(1318.5, now + 0.09);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playBeaconCapture(): void {
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playBossTelegraph(): void {
    if (!this.canPlay('bossTelegraph', 240)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.26);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1100;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playNecroSummon(): void {
    if (!this.canPlay('necroSummon', 220)) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    [360, 290].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.06;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.26);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  // --- Background Dark Retro-Industrial Music ---

  private tickMusic(): void {
    if (!this.musicPlaying || this.muted) return;
    const ctx = this.getActiveCtx();
    if (!ctx || !this.musicGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const pattern = this.bossMusicActive ? BOSS_BASS_PATTERN : BASS_PATTERN;
    const idx = this.musicStep % pattern.length;
    this.musicStep++;

    // Bass synth pulse (heavier & brighter during active boss fights)
    const bassNote = pattern[idx];
    if (bassNote > 0) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(bassNote), now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this.bossMusicActive ? 680 : 420, now);
      filter.frequency.exponentialRampToValueAtTime(this.bossMusicActive ? 180 : 140, now + 0.14);
      gain.gain.setValueAtTime(this.bossMusicActive ? 0.31 : 0.26, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.18);
    }

    // Sparse eerie arpeggio on alternating steps
    const arpNote = ARP_PATTERN[idx % ARP_PATTERN.length];
    if (arpNote > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = this.bossMusicActive ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(this.bossMusicActive ? arpNote + 12 : arpNote), now);
      gain.gain.setValueAtTime(this.bossMusicActive ? 0.055 : 0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.18);
    }

    // Industrial kick (double-kick feel during boss fights!)
    const kickHit = this.bossMusicActive ? idx % 4 === 0 || idx === 14 : idx % 8 === 0;
    if (kickHit) {
      const kick = ctx.createOscillator();
      const kGain = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(this.bossMusicActive ? 132 : 115, now);
      kick.frequency.exponentialRampToValueAtTime(34, now + 0.11);
      kGain.gain.setValueAtTime(this.bossMusicActive ? 0.36 : 0.32, now);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      kick.connect(kGain);
      kGain.connect(this.musicGain);
      kick.start(now);
      kick.stop(now + 0.14);
    }

    // Crisp quiet hi-hat tick
    if (this.bossMusicActive ? idx % 2 === 1 : idx % 4 === 2) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = this.bossMusicActive ? 6000 : 5200;
      const hGain = ctx.createGain();
      hGain.gain.setValueAtTime(this.bossMusicActive ? 0.075 : 0.06, now);
      hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      src.connect(filter);
      filter.connect(hGain);
      hGain.connect(this.musicGain);
      src.start(now);
      src.stop(now + 0.045);
    }
  }

  private updateMusicGain(): void {
    if (!this.musicGain || !this.ctx) return;
    const target = this.musicDucked ? 0.07 : 0.17;
    try {
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    } catch {
      // Ignore
    }
  }

  // --- Internals ---

  private canPlay(key: string, minIntervalMs: number): boolean {
    if (this.muted) return false;
    const now = performance.now();
    const prev = this.lastPlayed.get(key) ?? 0;
    if (now - prev < minIntervalMs) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  private getActiveCtx(): AudioContext | null {
    if (this.muted) return null;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return null;
    return ctx;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.12;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.72;

      const sfx = ctx.createGain();
      sfx.gain.value = 0.85;

      const music = ctx.createGain();
      music.gain.value = this.musicDucked ? 0.07 : 0.17;

      sfx.connect(compressor);
      music.connect(compressor);
      compressor.connect(master);
      master.connect(ctx.destination);

      // Shared 0.5s white noise buffer
      const length = Math.floor(ctx.sampleRate * 0.5);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.ctx = ctx;
      this.masterGain = master;
      this.sfxGain = sfx;
      this.musicGain = music;
      this.noiseBuffer = buffer;
      return ctx;
    } catch {
      return null;
    }
  }
}
