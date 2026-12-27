import { expect, test } from 'vitest';
import { Pace } from '../scene/pace';

/** Feeds so many seconds of pictures of the same length, says how often the level has risen */
function run(p: Pace, ms: number, seconds: number, quiet = false): number {
  let steps = 0;
  for (let t = 0; t < seconds * 1000; t += ms) if (p.feed(ms, quiet)) steps++;
  return steps;
}

test('60 and 50 pictures a second keep everything', () => {
  for (const ms of [16.7, 20]) {
    const p = new Pace(3);
    expect(run(p, ms, 60, true)).toBe(0);
  }
});

test('a slow device steps down only after some seconds, and between two fights', () => {
  const p = new Pace(3);
  expect(run(p, 25, 3, true)).toBe(0);
  expect(run(p, 25, 20)).toBe(0);
  expect(p.level).toBe(0);
  expect(p.feed(25, true)).toBe(true);
  expect(p.level).toBe(1);
});

test('a hopeless one does not wait, and there is never a way back up', () => {
  const p = new Pace(3);
  run(p, 60, 60);
  expect(p.level).toBeGreaterThanOrEqual(1);
  const level = p.level;
  run(p, 16.7, 60, true);
  expect(p.level).toBe(level);
});

test('a screen with 30 pictures gives up one step and no more', () => {
  const p = new Pace(3);
  run(p, 33.3, 120, true);
  expect(p.level).toBe(1);
});

test('a short stutter counts for nothing', () => {
  const p = new Pace(3);
  for (let i = 0; i < 10; i++) { run(p, 30, 1.5, true); run(p, 16.7, 3, true); }
  expect(p.level).toBe(0);
});
