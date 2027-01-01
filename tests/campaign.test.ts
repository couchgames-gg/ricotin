/** The campaign plays exactly as it did when these sums were recorded. After a change of its rules on purpose: RECORD=1 prints new ones. */
import { expect, test } from 'vitest';
import { BUILD } from '../core/content';
import { demo } from '../core/demo';
import { createRun, isOver, stepRun, type Run } from '../core/run';

const SECONDS = 60;
const RECORDED: Record<string, number> = {"1/1":2245919449,"1/3":71544821,"3/1":522054533,"3/3":2336165243,"5/1":494448825,"5/3":906084760,"7/1":1653968595,"7/3":2695380908,"9/1":712245514,"9/3":2852603609,"11/1":2426323035,"11/3":590949696,"13/1":4176505116,"13/3":3366831522,"15/1":447933276,"15/3":1925825751,"17/1":203091547,"17/3":1790691390,"18/1":2471610591,"18/3":1362646680,"19/1":3813194736,"19/3":1934925762,"20/1":3235844460,"20/3":2025892125,"25/1":3806621139,"25/3":1503171062,"60/1":2707210202,"60/3":3559207652,"99/1":3638387410,"99/3":3342841424};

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
}, 400_000);
