/** The campaign plays exactly as it did before battles came: these sums were recorded from the code as it was then,
 * and once more when the stand-in learned to press only when its gun is ready. The rules were the same before and after that. */
import { expect, test } from 'vitest';
import { BUILD } from '../core/content';
import { demo } from '../core/demo';
import { createRun, isOver, stepRun, type Run } from '../core/run';

const SECONDS = 60;
const RECORDED: Record<string, number> = {"1/1":2112284630,"1/3":980902223,"3/1":2630212906,"3/3":3960339464,"5/1":3240808432,"5/3":4085252853,"7/1":283405273,"7/3":4020285729,"9/1":2052089476,"9/3":2451031012,"11/1":2388350903,"11/3":1225314637,"13/1":3932252705,"13/3":623994424,"15/1":2279455871,"15/3":2016151454,"17/1":1531409094,"17/3":2774625690,"18/1":2201435462,"18/3":531066680,"19/1":1621687195,"19/3":1774012905,"20/1":1833042886,"20/3":1798858732,"25/1":106868992,"25/3":979988962,"60/1":2871864914,"60/3":1474136421,"99/1":2362903594,"99/3":3787519092};

function sum(h: number, r: Run): number {
  const n = (v: number): number => Math.round(v * 1e6);
  const w = r.world;
  const state = JSON.stringify([
    r.phase, r.mission, r.lives, r.cleared, w.rng, w.grid.join(''),
    w.tanks.map((t) => [t.id, t.alive, n(t.x), n(t.y), n(t.hull), n(t.horn)]),
    w.shells.map((s) => [s.owner, n(s.x), n(s.y), s.left]),
    w.mines.map((m) => [m.owner, n(m.x), n(m.y), n(m.t)]),
    r.events.map(([name, , , id]) => [name, id]),
  ]);
  for (let i = 0; i < state.length; i++) h = Math.imul(h ^ state.charCodeAt(i), 16777619) >>> 0;
  return h;
}

function record(mission: number, players: number): number {
  // Medium, and without the choices that have come since: they would add time and change the tanks
  const r = createRun(mission * 101 + players, players, 100, mission, undefined, { upgrades: false });
  // And with the tanks of then: today they begin with less, see startOf()
  r.builds = r.seats.map(() => ({ ...BUILD }));
  for (const t of r.world.tanks) if (t.seat >= 0) t.build = { ...BUILD };
  let h = 2166136261;
  for (let i = 0; i < SECONDS * 60 && !isOver(r); i++) {
    for (let s = 0; s < players; s++) demo(r, s);
    stepRun(r);
    if (i % 10 === 0) h = sum(h, r);
    r.events = [];
  }
  return h;
}

const CASES = [1, 3, 5, 7, 9, 11, 13, 15, 17, 18, 19, 20, 25, 60, 99].flatMap((m) => [1, 3].map((p) => [m, p] as const));

test('a recorded campaign is played exactly as before', () => {
  const now = Object.fromEntries(CASES.map(([m, p]) => [`${m}/${p}`, record(m, p)]));
  if (process.env.RECORD) console.log(JSON.stringify(now));
  expect(now).toEqual(RECORDED);
}, 120_000);
