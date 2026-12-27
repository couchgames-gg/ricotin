/** The campaign plays exactly as it did before battles came: these sums were recorded from the code as it was then. */
import { expect, test } from 'vitest';
import { demo } from '../core/demo';
import { createRun, isOver, stepRun, type Run } from '../core/run';

const SECONDS = 60;
const RECORDED: Record<string, number> = {"1/1":2745587459,"1/3":3233501118,"3/1":1199527083,"3/3":3714263820,"5/1":2152041920,"5/3":3417755628,"7/1":4048563679,"7/3":3090794800,"9/1":1815427263,"9/3":3620903638,"11/1":2459877898,"11/3":3571301805,"13/1":4068255539,"13/3":2948398068,"15/1":1885580223,"15/3":1969770047,"17/1":2740307139,"17/3":2824843686,"18/1":1979454604,"18/3":2222867487,"19/1":3681974716,"19/3":35270122,"20/1":4200003347,"20/3":510055691,"25/1":121575607,"25/3":181877501,"60/1":4168779013,"60/3":4062167011,"99/1":2471487489,"99/3":235256257};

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
