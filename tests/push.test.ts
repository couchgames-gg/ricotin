/** The enemies come: nobody stays at a post, nobody is stuck, camping does not pay, and whoever is seen is shot at soon. */
import { describe, expect, test } from 'vitest';
import { PUSH, POST, TICK, witsFor } from '../core/content';
import { drawn } from '../core/campaign';
import { createRun, stepRun, type Run } from '../core/run';
import { stepWorld } from '../core/world';
import { after, camp, firstShots, idlers } from './push-harness';

const LIMIT = 400_000;
const begin = (mission: number, players = 1, seed = 3): Run => { const r = createRun(seed, players, 20, mission); while (r.phase !== 'play') stepRun(r); return r; };
/** Seconds until the last one has left its post, with people who do nothing and cannot be hurt */
function gone(mission: number, shot = false): number {
  const w = begin(mission).world;
  for (let i = 0; i < 20 / TICK; i++) {
    for (const t of w.tanks) if (t.seat >= 0) t.guard = 1;
    stepWorld(w, [{ mx: 0, my: 0, aim: 0, fire: shot && i < 60, mine: false }]);
    if (!w.tanks.some((t) => t.alive && t.seat < 0 && t.post)) return w.time;
  }
  return Infinity;
}

test('nobody that cannot drive stands on a table after mission 5, and a prism drives', () => {
  for (let n = 1; n <= 40; n++) for (const players of [1, 2, 3, 4]) for (const f of drawn(n, players)!.foes) if (n > 5) expect(f.kind, `mission ${n} with ${players}`).not.toBe('tack');
});
test('posts end by themselves, sooner with the missions, and at once after the first shot', () => {
  expect(witsFor(6).out).toBeCloseTo(PUSH.out);
  expect(witsFor(20).out!).toBeLessThan(4);
  expect(witsFor(1).out!).toBeGreaterThan(PUSH.out);
  for (const n of [6, 8, 12, 20, 30]) expect(gone(n), `mission ${n}`).toBeLessThanOrEqual(witsFor(n).out! + 0.1);
  expect(gone(8, true)).toBeLessThan(gone(8) * 0.7);
  // Before that whoever keeps its post keeps it
  expect(gone(4)).toBe(Infinity);
  expect(POST.hear).toBeGreaterThan(0);
});
describe.each([1, 4])('with %i', (players) => {
  test('nobody stands around in any mission from 11 on', () => {
    const bad: string[] = [];
    for (let n = 11; n <= 40; n++) for (const o of idlers(n, players, 1)) {
      if (o.way < 4) bad.push(`mission ${n}: ${o.who} has driven ${o.way.toFixed(1)} tiles in 15 seconds`);
      if (o.still > 5) bad.push(`mission ${n}: ${o.who} has stood in one place for ${o.still.toFixed(1)} seconds`);
    }
    expect(bad).toEqual([]);
  }, LIMIT);
});
test('whoever has somebody in sight shoots soon, and sooner with the missions', () => {
  for (const [n, most] of [[10, 0.95], [17, 0.6], [25, 0.5]] as const) {
    const all = [1, 2, 3].flatMap((seed) => [...firstShots(n, 4, seed), ...firstShots(n, 1, seed)]);
    expect(all.length, `mission ${n}: nobody has met anybody`).toBeGreaterThan(8);
    expect(after(all, 0.5), `mission ${n}`).toBeLessThan(most);
    expect(after(all, 0.5), `mission ${n}: nobody could get out of the way`).toBeGreaterThan(0.1);
  }
}, LIMIT);
test('four who never leave their camp lose most missions from 8 on', () => {
  const missions = [8, 12, 16, 20, 25, 30, 35, 40], lost = missions.filter((n) => [1, 2, 3].filter((seed) => camp(n, 4, seed) === 'lost').length >= 2);
  expect(lost.length, `lost only ${lost.join(', ')}`).toBeGreaterThanOrEqual(6);
}, LIMIT);
