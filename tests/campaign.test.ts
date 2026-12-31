/** The campaign plays exactly as it did before battles came: these sums were recorded from the code as it was then. */
import { expect, test } from 'vitest';
import { demo } from '../core/demo';
import { createRun, isOver, stepRun, type Run } from '../core/run';

const SECONDS = 60;
const RECORDED: Record<string, number> = {"1/1":2112284630,"1/3":4238623906,"3/1":1758975466,"3/3":1854963254,"5/1":2899701542,"5/3":2579722846,"7/1":283405273,"7/3":4020285729,"9/1":2052089476,"9/3":2451031012,"11/1":1860274108,"11/3":3573247196,"13/1":3932252705,"13/3":2646201938,"15/1":2526855204,"15/3":2016151454,"17/1":2860345038,"17/3":1224622898,"18/1":2201435462,"18/3":3819691895,"19/1":1621687195,"19/3":1775118741,"20/1":1833042886,"20/3":3259793363,"25/1":1894861325,"25/3":2641510122,"60/1":3603711837,"60/3":3948664554,"99/1":2362903594,"99/3":3107883505};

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
