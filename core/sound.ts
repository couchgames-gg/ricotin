/**
 * Everything that is heard, made with Web Audio while it plays: the noises of miniatures on a planning table and a quiet march of
 * our own under them. The mixer comes from Rotbox.
 */
import { KIND_IDS, type KindId } from './content';
import { burning, tickOf, type Frame } from './frame';
import { DEFAULT_VOLUMES, Mixer } from './mixer';
import type { EventName } from './world';

const note = (n: number): number => 440 * 2 ** ((n - 69) / 12);

// ---- the march: two beats to the bar, eight steps to each, in D dorian

/** Seconds a step takes, and when it gets tense */
const STEP = 0.134, HURRY = 0.126;
const BAR = 8;
/** Root and fifth of each bar, for the plucked bass */
type Chord = readonly [root: number, fifth: number];
const Dm: Chord = [38, 45], G: Chord = [43, 38], Am: Chord = [45, 40], A: Chord = [45, 37], F: Chord = [41, 36], C: Chord = [36, 43], Bb: Chord = [34, 41];
const CHORDS: readonly Chord[] = [
  Dm, Dm, G, Dm, F, C, Am, Am,
  Dm, Dm, G, G, F, C, A, Dm,
  Bb, F, C, G, Bb, F, A, A,
  Dm, Dm, G, Dm, F, Am, A, Dm,
];
/** The low voice, sparse: [bar, step in it, note, steps it lasts] */
const TUNE: readonly (readonly [bar: number, step: number, note: number, long: number])[] = [
  [0, 0, 57, 6], [1, 0, 53, 3], [1, 4, 55, 3], [2, 0, 59, 10], [4, 0, 57, 6], [4, 6, 60, 2], [5, 0, 55, 8], [6, 0, 52, 4], [6, 4, 55, 3], [7, 0, 57, 8],
  [8, 0, 62, 6], [9, 0, 60, 3], [9, 4, 57, 3], [10, 0, 59, 6], [11, 0, 55, 8], [12, 0, 60, 4], [12, 4, 57, 4], [13, 0, 55, 6], [14, 0, 52, 4], [14, 4, 49, 4], [15, 0, 50, 8],
  [16, 4, 58, 4], [17, 0, 60, 10], [19, 0, 59, 4], [19, 4, 55, 4], [20, 4, 62, 4], [21, 0, 60, 6], [22, 0, 57, 4], [22, 4, 55, 4], [23, 0, 52, 12],
  [24, 0, 57, 6], [25, 0, 53, 8], [26, 0, 55, 4], [26, 4, 59, 4], [27, 0, 57, 8], [28, 0, 60, 6], [29, 0, 57, 6], [30, 0, 55, 3], [30, 4, 52, 3], [31, 0, 50, 8],
];
/** How loud the brush is at each step of a bar: the swishes on the beats, the little taps of a march between them */
const BRUSH = [0.5, 0, 0.22, 0.16, 1, 0, 0.3, 0];
const ROLL = [0.5, 0.14, 0.22, 0.16, 1, 0.18, 0.3, 0.24];

/** A rocket that can be heard: its source, and what follows it */
interface Hiss { source: AudioBufferSourceNode; whine: OscillatorNode; band: BiquadFilterNode; gain: GainNode; angle: number; pitch: number }

/** The whistle of a grenade in the air */
interface Whistle { tone: OscillatorNode; gain: GainNode }

export class Sound {
  private ctx: AudioContext | null = null;
  private mixer!: Mixer;
  private noise!: AudioBuffer;
  private beat = 0;
  private due = 0;
  private last: Partial<Record<string, number>> = {};
  private quiet = false;
  private readonly hisses = new Map<number, Hiss>();
  private readonly whistles = new Map<number, Whistle>();
  /** By cracker: when it ticked last */
  private readonly ticks = new Map<number, number>();
  /** Choices made so far in the pause that is on the screen, -1 outside of one */
  private picks = -1;
  /** The most enemies this mission has had, to know when only a few are left */
  private most = 0;
  private mission = 0;
  private phase = '';

  /** offline: renders into that instead of the loudspeaker, to listen to and to measure */
  constructor(private readonly offline?: BaseAudioContext) {}

  /** Browsers only allow sound after somebody has clicked */
  unlock(): void {
    const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!this.offline && !Audio) return;
    if (!this.ctx) {
      const c = (this.ctx = (this.offline as AudioContext | undefined) ?? new Audio!());
      this.mixer = new Mixer(c, DEFAULT_VOLUMES, this.quiet);
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (!this.offline && this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  }
  get muted(): boolean { return this.quiet; }
  mute(on: boolean): void { this.quiet = on; if (this.ctx) this.mixer.mute(on); }
  close(): void { void this.ctx?.close(); this.ctx = null; this.hisses.clear(); this.whistles.clear(); }
  private get silent(): boolean { return !this.ctx || this.quiet || (!this.offline && this.ctx.state !== 'running'); }

  // ---- the few means all of it is made of

  /** Noise through a filter that moves from f0 to f1. attack: seconds until it is loudest. */
  private burst(len: number, vol: number, type: BiquadFilterType, f0: number, f1: number, at = 0, to: AudioNode = this.mixer.sfx, attack = 0.002, q = 1): void {
    const c = this.ctx!, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f); f.connect(g); g.connect(to);
    s.start(t, Math.random() * 0.4, len + 0.02);
  }
  private tone(type: OscillatorType, f0: number, f1: number, len: number, vol: number, at = 0, to: AudioNode = this.mixer.sfx, attack = 0.004): void {
    const c = this.ctx!, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g); g.connect(to);
    o.start(t); o.stop(t + len + 0.02);
  }
  /** Wood on wood: two dull partials that die at once, and the tick of the touch. size: 1 a small block, less a larger one. */
  private knock(vol: number, size = 1, at = 0, to: AudioNode = this.mixer.sfx): void {
    const tune = size * (0.95 + Math.random() * 0.1);
    this.tone('sine', 620 * tune, 560 * tune, 0.07, vol, at, to, 0.001);
    this.tone('sine', 1470 * tune, 1390 * tune, 0.035, vol * 0.5, at, to, 0.001);
    this.burst(0.012, vol * 0.7, 'bandpass', 2600 * tune, 2200 * tune, at, to, 0.001);
  }
  /** A plucked string */
  private pluck(n: number, vol: number, at: number, to: AudioNode = this.mixer.music, len = 0.3): void {
    const f = note(n);
    this.tone('triangle', f, f * 0.997, len, vol, at, to, 0.006);
    this.tone('sine', f * 2, f * 2, len * 0.5, vol * 0.55, at, to, 0.003);
  }
  /** A low voice that swells and fades */
  private bow(n: number, vol: number, len: number, at: number): void {
    const f = note(n), to = this.mixer.music;
    this.tone('triangle', f, f, len * 1.15, vol, at, to, Math.min(0.09, len * 0.3));
    this.tone('sine', f * 1.004, f * 1.004, len, vol * 0.7, at, to, Math.min(0.12, len * 0.4));
  }
  private phrase(notes: readonly number[], gap: number, len: number, vol: number): void {
    notes.forEach((n, i) => this.pluck(n, vol, i * gap, this.mixer.sfx, len));
  }

  // ---- what happens

  private readonly effects: Record<EventName, () => void> = {
    shot: () => { this.burst(0.06, 0.5, 'bandpass', 2100, 600, 0, this.mixer.sfx, 0.001, 0.8); this.tone('sine', 190, 70, 0.08, 0.35, 0, this.mixer.sfx, 0.001); },
    // Every rocket, guided or not, of an enemy or of a player
    dart: () => this.launch(),
    rocket: () => this.launch(),
    bounce: () => this.knock(0.3),
    puff: () => { this.burst(0.09, 0.2, 'lowpass', 1300, 250); this.knock(0.1, 0.7); },
    mine: () => { this.knock(0.25, 0.55); this.tone('square', 900, 900, 0.02, 0.04, 0.08); },
    boom: () => { this.burst(0.6, 0.65, 'lowpass', 1800, 70, 0, this.mixer.sfx, 0.003); this.tone('sine', 115, 34, 0.42, 0.55); this.burst(0.25, 0.14, 'highpass', 2000, 5000, 0.04); this.mixer.duck(0.4, 0.2); },
    // Loose cubes clatter
    crumble: () => [0, 0.035, 0.08, 0.14, 0.23].forEach((at, i) => this.knock(0.17 - i * 0.022, 0.8 + Math.random() * 0.7, at)),
    // A tank comes apart: a crack, a thud, and its pieces on the table
    dead: () => {
      this.burst(0.3, 0.5, 'lowpass', 3000, 160, 0, this.mixer.sfx, 0.002);
      this.tone('sine', 140, 40, 0.3, 0.45);
      [0.09, 0.14, 0.22, 0.34].forEach((at, i) => { this.knock(0.2 - i * 0.03, 0.6 + Math.random() * 0.9, at); this.burst(0.03, 0.09, 'bandpass', 5200, 4200, at + 0.012, this.mixer.sfx, 0.001, 6); });
    },
    go: () => { this.knock(0.3, 0.9); this.knock(0.34, 1.25, 0.13); },
    clear: () => { this.phrase([62, 66, 69, 74], 0.12, 0.5, 0.3); this.knock(0.2, 1, 0.48); this.mixer.duck(0.6, 1.2); },
    down: () => { this.phrase([57, 55, 53, 50], 0.2, 0.55, 0.32); this.mixer.duck(0.7, 1.4); },
    life: () => this.phrase([74, 81, 86], 0.09, 0.45, 0.2),
    // An attack is announced: two short high tones. A boss is hit: iron, and a groan below it.
    warn: () => { this.tone('square', 620, 620, 0.07, 0.07); this.tone('square', 780, 780, 0.09, 0.08, 0.12); },
    hurt: () => { this.knock(0.35, 0.45); this.burst(0.4, 0.45, 'lowpass', 2400, 200, 0, this.mixer.sfx, 0.002); this.tone('sawtooth', 120, 55, 0.45, 0.2); },
    wake: () => { this.knock(0.22, 1.1); this.tone('triangle', 520, 700, 0.09, 0.1, 0.03); },
    // A cork out of a wide tube
    lob: () => { this.tone('sine', 210, 62, 0.17, 0.5, 0, this.mixer.sfx, 0.002); this.burst(0.13, 0.4, 'lowpass', 900, 140, 0, this.mixer.sfx, 0.002); this.knock(0.1, 0.5, 0.02); },
    box: () => { this.knock(0.3, 0.6); this.phrase([69, 74], 0.1, 0.3, 0.14); },
  };
  /** Kinds that have a sound of their own for what they announce, and for when they have noticed somebody */
  private readonly own: Partial<Record<string, () => void>> = {
    // The missile looks for its way: three quick pips that rise, over a whistle
    'warn kite': () => { [0, 0.13, 0.26].forEach((at, i) => this.tone('square', 980 + i * 260, 980 + i * 260, 0.06, 0.09, at)); this.tone('sine', 700, 1900, 0.75, 0.09, 0.3, this.mixer.sfx, 0.2); },
    // A grenade slides into the tube: a ratchet that gets deeper, and a hollow croak
    'warn toad': () => { [0, 0.09, 0.18].forEach((at, i) => this.knock(0.2, 1.5 - i * 0.35, at)); this.tone('sawtooth', 165, 88, 0.3, 0.2, 0.3); this.tone('square', 82, 58, 0.26, 0.12, 0.32); },
    // One with a short fuse has been left right here: a clack, and a clock that runs as long as the fuse does (MOLE.fuse)
    'warn mole': () => { this.knock(0.35, 0.6); for (let i = 0; i < 9; i++) this.tone('square', 1250 + i * 70, 1250 + i * 70, 0.035, 0.1, 0.05 + 1.4 * (1 - (1 - i / 9) ** 1.5)); },
    // The fuse of a cracker burns down: a hiss that rises, over a shriek
    'warn cracker': () => { this.burst(0.5, 0.35, 'highpass', 2500, 7500, 0, this.mixer.sfx, 0.01); this.tone('sawtooth', 520, 1900, 0.5, 0.13); },
    'wake cracker': () => { this.burst(0.3, 0.3, 'highpass', 5000, 2500, 0, this.mixer.sfx, 0.005); this.tone('square', 1500, 1500, 0.04, 0.1, 0.05); this.tone('square', 1500, 1500, 0.04, 0.1, 0.17); },
    // A pack comes: a rattle like small engines that start
    'wake flea': () => [0, 0.06, 0.12, 0.18, 0.24].forEach((at, i) => { this.tone('sawtooth', 210 + i * 45, 260 + i * 50, 0.05, 0.09, at); this.knock(0.08, 1.7, at); }),
  };
  /** A rocket leaves its rail */
  private launch(): void {
    this.burst(0.35, 0.85, 'bandpass', 500, 3600, 0, this.mixer.sfx, 0.04, 1.4);
    this.tone('sine', 110, 60, 0.12, 0.18);
  }
  /** A small charge, of a rocket or a grenade: the further it reaches, the deeper and longer */
  private pop(reach: number): void {
    const big = Math.max(0, Math.min(1, (reach - 0.8) / 0.8));
    this.burst(0.28 + 0.2 * big, 0.55, 'lowpass', 3200 - 900 * big, 180 - 80 * big, 0, this.mixer.sfx, 0.002);
    this.tone('sine', 150 - 30 * big, 55 - 15 * big, 0.2 + 0.14 * big, 0.4 + 0.08 * big);
    this.mixer.duck(0.25, 0.1);
  }
  /** Somebody ticks an improvement with a soft pencil: a few strokes of grain */
  private pencil(): void {
    [[0, 0.07, 0.28], [0.085, 0.05, 0.18], [0.15, 0.17, 0.33]].forEach(([at, len, vol]) => {
      this.burst(len!, vol!, 'bandpass', 3200, 4300, at, this.mixer.sfx, len! * 0.35, 1.8);
      for (let i = 0; i < len! / 0.012; i++) this.burst(0.006, vol! * 0.6 * Math.random(), 'highpass', 4500, 4500, at! + i * 0.012, this.mixer.sfx, 0.001);
    });
  }

  /** The hiss of every rocket in the air. It is higher the harder the rocket turns, and dies by itself when no frame comes. */
  private rockets(list: NonNullable<Frame['rockets']>): void {
    const c = this.ctx!, t = c.currentTime;
    for (const [id, h] of this.hisses) {
      if (list.some((r) => r[0] === id)) continue;
      h.gain.gain.cancelScheduledValues(t);
      h.gain.gain.setTargetAtTime(0, t, 0.02);
      h.source.stop(t + 0.12); h.whine.stop(t + 0.12);
      this.hisses.delete(id);
    }
    for (const [id, , , angle] of list) {
      let h = this.hisses.get(id);
      if (!h) {
        const source = c.createBufferSource(), whine = c.createOscillator(), band = c.createBiquadFilter(), gain = c.createGain(), soft = c.createGain();
        source.buffer = this.noise; source.loop = true;
        band.type = 'bandpass'; band.Q.value = 2.2; band.frequency.value = 2400;
        whine.type = 'sawtooth'; whine.frequency.value = 330;
        soft.gain.value = 0.06;
        gain.gain.value = 0;
        source.connect(band).connect(gain);
        whine.connect(soft).connect(gain);
        gain.connect(this.mixer.sfx);
        source.start(t); whine.start(t);
        this.hisses.set(id, (h = { source, whine, band, gain, angle, pitch: 0 }));
      }
      // 1 is as hard as a rocket turns, about 4.5 rad a second
      const turned = Math.min(1, Math.abs(Math.atan2(Math.sin(angle - h.angle), Math.cos(angle - h.angle))) / 0.075);
      h.angle = angle;
      h.pitch += (turned - h.pitch) * 0.2;
      h.band.frequency.setTargetAtTime(2400 + 1700 * h.pitch, t, 0.04);
      h.whine.frequency.setTargetAtTime(330 + 190 * h.pitch, t, 0.04);
      h.gain.gain.cancelScheduledValues(t);
      h.gain.gain.setTargetAtTime(0.19 + 0.07 * h.pitch, t, 0.03);
      // Unless the next frame says otherwise
      h.gain.gain.setTargetAtTime(0, t + 0.12, 0.05);
    }
  }

  /** The whistle of every grenade in the air: it falls, and gets louder until the bang. Like the hiss it dies when no frame comes. */
  private falling(list: NonNullable<Frame['lobs']>): void {
    const c = this.ctx!, t = c.currentTime;
    for (const [id, h] of this.whistles) {
      if (list.some((o) => o[0] === id)) continue;
      h.gain.gain.cancelScheduledValues(t);
      h.gain.gain.setTargetAtTime(0, t, 0.015);
      h.tone.stop(t + 0.1);
      this.whistles.delete(id);
    }
    // Several at once are not that many times as loud
    const share = 1 / Math.sqrt(Math.max(1, list.length));
    for (const [id, , , , , left, of] of list) {
      const down = 1 - Math.min(1, left / of);
      let h = this.whistles.get(id);
      if (!h) {
        const tone = c.createOscillator(), gain = c.createGain();
        tone.type = 'sine'; gain.gain.value = 0;
        tone.frequency.value = 1700 + (id % 5) * 60;
        tone.connect(gain).connect(this.mixer.sfx);
        tone.start(t);
        this.whistles.set(id, (h = { tone, gain }));
      }
      h.tone.frequency.setTargetAtTime(1700 + (id % 5) * 60 - 1050 * down, t, 0.03);
      h.gain.gain.cancelScheduledValues(t);
      h.gain.gain.setTargetAtTime(0.09 * down * down * share, t, 0.03);
      h.gain.gain.setTargetAtTime(0, t + 0.12, 0.05);
    }
  }

  /** Crackers tick, faster the closer they are to somebody. Two of them are two clocks. */
  private ticking(f: Frame): void {
    const t = this.ctx!.currentTime, up = f.tanks.filter((o) => o[1] >= 0 && KIND_IDS[o[1]] === 'cracker');
    for (const id of this.ticks.keys()) if (!up.some((o) => o[0] === id)) this.ticks.delete(id);
    for (const o of up) {
      const burns = burning(f, o);
      if (!burns || burns >= 1 || t - (this.ticks.get(o[0]) ?? -9) < tickOf(burns)) continue;
      this.ticks.set(o[0], t);
      const high = 1100 + 900 * burns + (o[0] % 4) * 45;
      this.tone('square', high, high * 0.9, 0.03, 0.04 + 0.1 * burns);
    }
  }

  private choices(f: Frame): void {
    const taken = f.pick ? f.pick.taken.reduce((n, list) => n + list.length, 0) : -1;
    // Not for what bots have taken before the pause is seen
    if (this.picks >= 0 && taken > this.picks) this.pencil();
    this.picks = taken;
  }

  /** No game is running: whatever goes on by itself ends. Call it in every picture of a menu, a pause or a lost line. */
  rest(): void { if (this.hisses.size) this.rockets([]); if (this.whistles.size) this.falling([]); }

  /** Somebody is ready */
  tick(): void { if (!this.silent) this.pencil(); }

  /** The campaign is won: a call of our own that climbs over the bass of the march, answered an octave higher, and a roll under it */
  private fanfare(): void {
    const call: [note: number, at: number, long: number][] = [[62, 0, 0.16], [62, 0.18, 0.1], [62, 0.29, 0.1], [66, 0.4, 0.3], [69, 0.72, 0.3], [74, 1.04, 0.7], [71, 1.8, 0.24], [74, 2.06, 0.24], [76, 2.32, 0.3], [78, 2.66, 1.5]];
    for (const [n, at, long] of call) {
      const f = note(n);
      this.tone('sawtooth', f, f, long * 1.3, 0.085, at, this.mixer.sfx, 0.025);
      this.tone('triangle', f, f, long * 1.4, 0.2, at, this.mixer.sfx, 0.02);
      this.tone('triangle', f / 2, f / 2, long * 1.4, 0.13, at, this.mixer.sfx, 0.03);
    }
    for (const [n, at] of [[38, 0], [45, 0.72], [50, 1.04], [43, 1.8], [45, 2.32], [38, 2.66]] as const) this.pluck(n, 0.35, at, this.mixer.sfx, 0.7);
    for (const n of [62, 66, 69]) this.tone('triangle', note(n), note(n), 1.9, 0.1, 2.66, this.mixer.sfx, 0.05);
    for (let i = 0; i < 16; i++) this.burst(0.05, 0.05 + i * 0.006, 'bandpass', 3600, 3200, 1.8 + i * 0.054, this.mixer.sfx, 0.002, 0.9);
    this.mixer.duck(0.8, 3.6);
  }

  /** running: false while a pause shows the same moment again and again */
  play(f: Frame, running = true): void {
    if (this.silent) return;
    const now = this.ctx!.currentTime;
    // A mission or a round that is over stands still with its rockets and grenades still in the air, for as long as people choose
    const flies = running && f.phase === 'play';
    this.rockets(flies ? f.rockets ?? [] : []);
    this.falling(flies ? f.lobs ?? [] : []);
    if (flies) this.ticking(f);
    this.choices(f);
    if (f.phase === 'finale' && this.phase !== 'finale' && this.phase) this.fanfare();
    this.phase = f.phase;
    for (const [name, , , id, size] of f.events) {
      // A rocket that goes off sounds like neither a gun nor a mine
      let key: string = name, sound = this.effects[name];
      if (name === 'boom' && size !== undefined) { key = 'pop'; sound = () => this.pop(size); }
      const who = f.tanks.find((t) => t[0] === id)?.[1] ?? -1, own = who < 0 ? undefined : `${name} ${KIND_IDS[who] as KindId}`;
      if (own && this.own[own]) { key = own; sound = this.own[own]; }
      if (now - (this.last[key] ?? -1) < 0.035) continue;
      this.last[key] = now;
      sound();
    }
  }

  /** Only a few are left to fight: enemies of a mission that had more of them, or the last tanks of a battle */
  private tense(f: Frame): boolean {
    if (f.mission !== this.mission) { this.mission = f.mission; this.most = 0; }
    const left = f.battle ? f.tanks.length : f.foes;
    this.most = Math.max(this.most, left);
    return f.phase === 'play' && left <= 2 && this.most > 2;
  }

  /** Call it once per frame. Quiet between fights, the full march in a fight, and more urgent when few are left. */
  music(f: Frame | null): void {
    if (this.silent) return;
    const c = this.ctx!, to = this.mixer.music;
    if (this.due < c.currentTime) this.due = c.currentTime + 0.05;
    const tense = !!f && this.tense(f), fight = f?.phase === 'play' || f?.phase === 'finale', step = tense ? HURRY : STEP;
    for (; this.due < c.currentTime + 0.15; this.due += step, this.beat++) {
      const at = this.due - c.currentTime, i = this.beat % BAR, bar = Math.floor(this.beat / BAR) % CHORDS.length;
      // Four times through before it is all the same again: with the low voice, without it, with its middle part an octave up, with the roll
      const round = Math.floor(this.beat / (BAR * CHORDS.length)) % 4;
      const [root, fifth] = CHORDS[bar]!;
      const brush = (round === 3 || tense ? ROLL : BRUSH)[i]!;
      // Never quite the same hand
      if (brush && (fight || i % 4 === 0)) this.burst(i === 4 ? 0.16 : 0.05, brush * (fight ? 0.27 : 0.13) * (0.85 + Math.random() * 0.3), 'bandpass', i === 4 ? 2600 : 4800, i === 4 ? 4200 : 4600, at, to, i === 4 ? 0.04 : 0.004, 0.9);
      if (i === 0) this.pluck(root, fight ? 0.34 : 0.22, at);
      if (i === 4) this.pluck(fifth, fight ? 0.27 : 0.16, at);
      // The bar before a new part walks down to it
      if (i === 6 && bar % 8 === 7 && fight) this.pluck(fifth - 2, 0.2, at, to, 0.18);
      if (tense && (i === 2 || i === 6)) { this.pluck(root + 12, 0.16, at, to, 0.14); this.knock(0.07, 1.5, at, to); }
      if (tense && i === 0 && bar % 2 === 0) this.bow(root, 0.09, step * BAR * 1.9, at);
      if (!f || (round === 1 && !tense)) continue;
      for (const [when, on, n, long] of TUNE) {
        if (when !== bar || on !== i) continue;
        const up = round === 2 && bar >= 16 && bar < 24 ? 12 : 0;
        this.bow(n + up, fight ? 0.11 : 0.07, long * step, at);
      }
    }
  }
}
