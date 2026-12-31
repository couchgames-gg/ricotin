/** The campaign plays exactly as it did before battles came: these sums were recorded from the code as it was then. */
import { expect, test } from 'vitest';
import { demo } from '../core/demo';
import { createRun, isOver, stepRun, type Run } from '../core/run';

const SECONDS = 60;
const RECORDED: Record<string, number> = {"1/1":1046083958,"1/3":4042966790,"3/1":4119871445,"3/3":147901989,"5/1":3308980364,"5/3":3994154825,"7/1":2451576067,"7/3":1324557653,"9/1":2975032102,"9/3":2246166045,"11/1":3131701459,"11/3":776336985,"13/1":1884228785,"13/3":1269323468,"15/1":2934304385,"15/3":106287262,"17/1":439305697,"17/3":2061939005,"18/1":313624862,"18/3":2710657375,"19/1":1939880280,"19/3":1984756041,"20/1":836877144,"20/3":1425268919,"25/1":2483486559,"25/3":1257516591,"60/1":2090336669,"60/3":3836894511,"99/1":3321509623,"99/3":8913883};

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
