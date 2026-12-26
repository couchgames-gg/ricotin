/** Everything that is heard, made with Web Audio while it plays. The mixer comes from Rotbox, the tune is our own. */
import type { Frame } from './frame';
import { DEFAULT_VOLUMES, Mixer } from './mixer';
import type { EventName } from './world';

const note = (n: number): number => 440 * 2 ** ((n - 69) / 12);
/** A clock, a plucked bass, a music box. Two bars of eight for each line, in D minor. 0 is a rest. */
const BASS = [38, 0, 0, 45, 0, 0, 41, 0, 36, 0, 0, 43, 0, 40, 0, 0, 34, 0, 0, 41, 0, 0, 38, 0, 33, 0, 45, 0, 37, 0, 40, 0];
const BOX = [74, 0, 77, 0, 0, 81, 0, 0, 79, 0, 76, 0, 72, 0, 0, 0, 77, 0, 74, 0, 0, 70, 0, 74, 73, 0, 0, 76, 0, 0, 69, 0];
const HIGH = [0, 86, 0, 0, 89, 0, 0, 86, 0, 84, 0, 0, 88, 0, 84, 0, 0, 82, 0, 0, 86, 0, 0, 82, 0, 81, 0, 0, 85, 0, 88, 0];
const STEP = 0.145;

export class Sound {
  private ctx: AudioContext | null = null;
  private mixer!: Mixer;
  private noise!: AudioBuffer;
  private beat = 0;
  private due = 0;
  private last: Partial<Record<EventName, number>> = {};
  private quiet = false;

  /** Browsers only allow sound after somebody has clicked */
  unlock(): void {
    const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return;
    if (!this.ctx) {
      const c = (this.ctx = new Audio());
      this.mixer = new Mixer(c, DEFAULT_VOLUMES, this.quiet);
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  }
  get muted(): boolean { return this.quiet; }
  mute(on: boolean): void { this.quiet = on; if (this.ctx) this.mixer.mute(on); }
  close(): void { void this.ctx?.close(); this.ctx = null; }

  private burst(len: number, vol: number, type: BiquadFilterType, f0: number, f1: number, at = 0, to: AudioNode = this.mixer.sfx): void {
    const c = this.ctx!, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f); f.connect(g); g.connect(to);
    s.start(t, Math.random() * 0.8, len + 0.02);
  }
  private tone(type: OscillatorType, f0: number, f1: number, len: number, vol: number, at = 0, to: AudioNode = this.mixer.sfx): void {
    const c = this.ctx!, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g); g.connect(to);
    o.start(t); o.stop(t + len + 0.02);
  }
  private chime(notes: readonly number[], gap: number, len: number, vol: number): void { notes.forEach((n, i) => { this.tone('triangle', note(n), note(n), len, vol, i * gap); this.tone('sine', note(n + 12), note(n + 12), len * 0.6, vol * 0.4, i * gap); }); }

  private readonly effects: Record<EventName, () => void> = {
    shot: () => { this.tone('square', 420, 110, 0.09, 0.12); this.burst(0.07, 0.22, 'bandpass', 1400, 500); },
    dart: () => { this.burst(0.3, 0.3, 'bandpass', 600, 3200); this.tone('sawtooth', 900, 240, 0.16, 0.07); },
    bounce: () => { this.tone('triangle', 1900, 1300, 0.07, 0.14); this.tone('sine', 3100, 2900, 0.12, 0.05); },
    puff: () => this.burst(0.12, 0.16, 'lowpass', 1800, 300),
    mine: () => { this.tone('sine', 300, 180, 0.08, 0.2); this.tone('square', 1200, 1200, 0.03, 0.05, 0.07); },
    boom: () => { this.burst(0.7, 0.75, 'lowpass', 1400, 60); this.tone('sine', 130, 32, 0.5, 0.6); this.mixer.duck(0.45, 0.25); },
    crumble: () => this.burst(0.18, 0.14, 'highpass', 2500, 5000),
    dead: () => { this.burst(0.35, 0.45, 'lowpass', 2600, 150); [0, 0.05, 0.11, 0.18, 0.26].forEach((at, i) => this.tone('triangle', 700 + i * 260, 1500 + i * 300, 0.12, 0.12, at)); },
    go: () => this.chime([69, 74], 0.09, 0.25, 0.2),
    clear: () => { this.chime([74, 77, 81, 86, 89], 0.1, 0.45, 0.2); this.mixer.duck(0.6, 1.4); },
    down: () => { this.chime([65, 64, 61, 57], 0.17, 0.4, 0.2); this.mixer.duck(0.7, 1.6); },
    life: () => this.chime([81, 86, 93], 0.08, 0.5, 0.18),
  };

  play(f: Frame): void {
    if (!this.ctx || this.quiet || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    for (const [name] of f.events) {
      if (now - (this.last[name] ?? -1) < 0.035) continue;
      this.last[name] = now;
      this.effects[name]();
    }
  }
  /** Call it once per frame. The nastier the enemies that are left, the more joins in. */
  music(f: Frame | null): void {
    const c = this.ctx;
    if (!c || this.quiet || c.state !== 'running') return;
    if (this.due < c.currentTime) this.due = c.currentTime + 0.05;
    const worst = f ? Math.max(0, ...f.tanks.map((t) => t[1])) : 0, layers = f?.phase === 'play' ? 2 + Math.min(3, Math.floor(worst / 2)) : 1, to = this.mixer.music;
    for (; this.due < c.currentTime + 0.15; this.due += STEP, this.beat++) {
      const i = this.beat % 32, at = this.due - c.currentTime;
      if (i % 2 === 0) this.tone('sine', i % 4 ? 1050 : 1400, i % 4 ? 900 : 1250, 0.035, 0.07, at, to);
      if (layers > 1 && BASS[i]) this.tone('triangle', note(BASS[i]!), note(BASS[i]!) * 0.995, 0.26, 0.3, at, to);
      if ((layers > 2 || i < 16) && BOX[i]) this.tone('sine', note(BOX[i]!), note(BOX[i]!), 0.5, 0.075, at, to);
      if (layers > 3 && i % 4 === 2) this.burst(0.05, 0.09, 'highpass', 5000, 7000, at, to);
      if (layers > 3 && HIGH[i]) this.tone('triangle', note(HIGH[i]!), note(HIGH[i]!), 0.2, 0.045, at, to);
      if (layers > 4 && i % 8 < 1) this.tone('sawtooth', note(26 + (i % 16 ? 3 : 0)), note(26), 0.4, 0.12, at, to);
    }
  }
}
