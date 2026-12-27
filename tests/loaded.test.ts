import { expect, test } from 'vitest';
import { BUILD, ROCKET, STRAIGHT, TICK, type Build } from '../core/content';
import { kitOf, loadedOf, takeFrame, type Frame } from '../core/frame';
import { createRun, stepRun, type Run } from '../core/run';
import { still, type Input } from '../core/world';

const guided: Build = { ...BUILD, second: 'rocket' };
const straight: Build = { ...BUILD, second: 'straight' };

/** A run of one player with this build that has begun, with nothing that could get in the way */
function game(...builds: Build[]): Run {
  const r = createRun(1, builds.length);
  r.builds = builds;
  for (let i = 0; i < 1000 && r.phase !== 'play'; i++) stepRun(r);
  // A new map puts the builds onto the tanks
  r.world.tanks.forEach((t) => { if (t.seat >= 0) t.build = builds[t.seat]; });
  r.world.tanks = r.world.tanks.filter((t) => t.seat >= 0);
  r.world.tanks.push({ ...r.world.tanks[0]!, id: 99, seat: -1, kind: 'tack', x: 1.5, y: 1.5, cool: 1e9, look: 1e9 });
  return r;
}
function run(r: Run, seconds: number, input: Partial<Input> = {}): Frame {
  for (let i = 0; i < Math.max(1, Math.round(seconds / TICK)); i++) {
    for (const s of r.seats) s.input = { ...still(), ...input };
    stepRun(r);
  }
  return takeFrame(r);
}
const fire = (r: Run): Frame => run(r, TICK, { mine: true, aim: 0 });

test('a straight rocket loads from its launch on', () => {
  const r = game(straight);
  expect(takeFrame(r).loaded).toEqual([1]);
  expect(fire(r).loaded).toEqual([0]);
  const half = run(r, STRAIGHT.wait / 2).loaded![0]!;
  expect(half).toBeGreaterThan(0.48);
  expect(half).toBeLessThan(0.52);
  expect(run(r, STRAIGHT.wait / 2 - 0.05).loaded![0]).toBeLessThan(1);
  expect(run(r, 0.1).loaded).toEqual([1]);
  expect(kitOf(takeFrame(r), 0).wait).toBe(STRAIGHT.wait);
});

for (const [name, wait] of [['', ROCKET.wait], [', sooner with upgrades', ROCKET.wait - 2]] as const) {
  test(`a guided missile is 0 in flight and loads from its explosion on${name}`, () => {
    const r = game({ ...guided, rocketWait: wait });
    expect(takeFrame(r).loaded).toEqual([1]);
    expect(fire(r).rockets).toHaveLength(1);
    expect(takeFrame(r).loaded).toEqual([0]);
    let f = takeFrame(r);
    for (let i = 0; i < 1000 && r.world.rockets?.length; i++) f = run(r, TICK);
    expect(f.loaded).toEqual([0]);
    expect(run(r, wait / 2).loaded![0]).toBeCloseTo(0.5, 1);
    expect(run(r, wait / 2 - 0.05).loaded![0]).toBeLessThan(1);
    expect(run(r, 0.1).loaded).toEqual([1]);
    expect(kitOf(f, 0).wait).toBe(wait);
  });
}

test('it is left out where everybody has mines, and null for whoever has', () => {
  const mines = takeFrame(game(BUILD, BUILD));
  expect(mines.loaded).toBeUndefined();
  expect(kitOf(mines, 0).wait).toBeUndefined();
  expect(loadedOf(mines, 0)).toBeNull();
  expect(takeFrame(game(BUILD, straight)).loaded).toEqual([null, 1]);
});

test('a frame without the field still says ready or not', () => {
  const r = game(straight), ready = takeFrame(r), gone = fire(r);
  delete ready.loaded;
  delete gone.loaded;
  expect([loadedOf(ready, 0), loadedOf(gone, 0)]).toEqual([1, 0]);
});
