import { afterAll, describe, expect, it, vi } from 'vitest';
import { TANKS, type UpgradeId } from '../core/content';
import { takeBattleFrame, takeFrame, type Frame } from '../core/frame';
import { createBattle, stepBattle } from '../core/battle';
import { createRun, stepRun } from '../core/run';
import { Sound } from '../core/sound';
import { raised } from '../core/upgrades';

/** As much of Web Audio as the sound needs. It counts the sources that never end by themselves: loops, and tones without a stop. */
class Line {
  currentTime = 1;
  sampleRate = 100;
  state = 'running';
  destination = {};
  readonly going = new Set<object>();
  private param() {
    const p = { value: 0 };
    for (const f of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) Object.assign(p, { [f]: () => p });
    return p;
  }
  private node(more: object = {}) {
    const { going } = this;
    const n: Record<string, unknown> = {
      connect: (to: unknown) => to, disconnect: () => undefined,
      start: (_at?: number, _from?: number, long?: number) => { if (long === undefined) going.add(n); }, stop: () => { going.delete(n); },
    };
    for (const k of ['gain', 'frequency', 'Q', 'threshold', 'knee', 'ratio', 'attack', 'release', 'pan', 'detune', 'playbackRate', 'delayTime']) n[k] = this.param();
    return Object.assign(n, more);
  }
  createBuffer(_c: number, n: number) { return { getChannelData: () => new Float32Array(n) }; }
  createGain() { return this.node(); }
  createOscillator() { return this.node(); }
  createBufferSource() { return this.node(); }
  createBiquadFilter() { return this.node(); }
  createDynamicsCompressor() { return this.node(); }
}
function listen() {
  const line = new Line(), sound = new Sound(line as unknown as BaseAudioContext);
  sound.unlock();
  return { going: () => line.going.size, sound, play: (f: Frame, running?: boolean) => { line.currentTime += 1 / 60; sound.play(f, running); } };
}
vi.stubGlobal('window', {});
afterAll(() => { vi.unstubAllGlobals(); });
const weapons: UpgradeId[] = ['rocket', 'straight'];

describe('what goes on by itself', () => {
  it.each(weapons)('ends with the mission while a rocket is in the air, and stays silent while improvements are chosen (%s)', (weapon) => {
    // Mission 3 is followed by a choice
    const r = createRun(1, 1, 100, 3), { play, going } = listen(), seen = new Set<string>();
    r.world.tanks.find((t) => t.seat === 0)!.build = raised(TANKS.sherman, weapon);
    while (r.phase !== 'play') stepRun(r);
    for (let i = 0; i < 3; i++) { r.seats[0]!.input.mine = i === 0; stepRun(r); play(takeFrame(r)); }
    if (weapon === 'rocket') { expect(r.world.rockets).toHaveLength(1); expect(going()).toBeGreaterThan(0); }
    // A guided missile is still there when the last enemy falls
    for (const t of r.world.tanks) if (t.seat < 0) t.alive = false;
    for (let i = 0; i < 600; i++) {
      stepRun(r);
      const f = takeFrame(r);
      play(f);
      seen.add(f.phase);
      if (weapon === 'rocket') expect(f.rockets).toHaveLength(1);
      expect(going(), f.phase).toBe(0);
    }
    expect([...seen]).toEqual(['clear', 'pick']);
  });

  it('ends with a round and with the whole battle', () => {
    for (const wins of [1, 2]) {
      const b = createBattle(1, { wins, seats: (['usa', 'france'] as const).map((team) => ({ tank: 'sherman', team, bot: false, build: raised(TANKS.sherman, 'rocket') })) }), { play, going } = listen();
      while (b.phase !== 'play') stepBattle(b);
      b.seats[0]!.input.mine = true;
      stepBattle(b);
      play(takeBattleFrame(b));
      expect(going()).toBeGreaterThan(0);
      b.world.tanks[1]!.alive = false;
      const last: string = wins > 1 ? 'pick' : 'won';
      while (b.phase !== last) { stepBattle(b); play(takeBattleFrame(b)); expect(going(), b.phase).toBe(0); }
      expect(takeBattleFrame(b).rockets).toHaveLength(1);
    }
  });

  it('ends with a mission that is over while a grenade is in the air', () => {
    const { play, going } = listen(), r = createRun(1, 1);
    while (r.phase !== 'play') stepRun(r);
    const f: Frame = { ...takeFrame(r), lobs: [[9, 3, 3, 6, 6, 0.5, 1, 2, 100, 0]] };
    play(f);
    expect(going()).toBeGreaterThan(0);
    for (const phase of ['clear', 'pick', 'won'] as const) { play(f); play({ ...f, phase }); expect(going(), phase).toBe(0); }
  });

  it('ends in the pause, with and without frames, and comes back after it', () => {
    const { play, going, sound } = listen(), r = createRun(1, 1);
    while (r.phase !== 'play') stepRun(r);
    const f: Frame = { ...takeFrame(r), rockets: [[7, 5, 5, 0, 0, 2]] };
    play(f);
    expect(going()).toBeGreaterThan(0);
    // On one screen no frames come. Online the last one comes again and again.
    sound.rest();
    expect(going()).toBe(0);
    play(f);
    expect(going()).toBeGreaterThan(0);
    for (let i = 0; i < 3; i++) { play(f, false); expect(going()).toBe(0); }
    // Muted in the pause as well
    play(f);
    sound.mute(true);
    sound.rest();
    expect(going()).toBe(0);
  });
});
