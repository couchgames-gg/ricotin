/** The campaign plays exactly as it did when these sums were recorded. After a change of its rules on purpose: RECORD=1 prints new ones. */
import { expect, test } from 'vitest';
import { BUILD } from '../core/content';
import { demo } from '../core/demo';
import { createRun, isOver, stepRun, type Run } from '../core/run';

const SECONDS = 60;
const RECORDED: Record<string, number> = {"1/1":2245919449,"1/3":2838873502,"3/1":522054533,"3/3":2896916156,"5/1":571589026,"5/3":1040324819,"7/1":4091612660,"7/3":982091113,"9/1":632494278,"9/3":3419190328,"11/1":1220553039,"11/3":317190208,"13/1":2020050690,"13/3":1317512515,"15/1":3158889319,"15/3":360805391,"17/1":2714132262,"17/3":4294407239,"18/1":3622740998,"18/3":2595254648,"19/1":702461670,"19/3":2970334756,"20/1":3862015459,"20/3":2570989722,"25/1":2187242220,"25/3":2029709835,"60/1":2981816408,"60/3":665497029,"99/1":3811189450,"99/3":2448581543};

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
