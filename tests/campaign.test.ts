/** The campaign plays exactly as it did when these sums were recorded. After a change of its rules on purpose: RECORD=1 prints new ones. */
import { expect, test } from 'vitest';
import { demo } from '../core/demo';
import { createRun, isOver, stepRun, type Run } from '../core/run';

const SECONDS = 60;
const RECORDED: Record<string, number> = {"1/1":610528066,"1/3":358763022,"3/1":3142052801,"3/3":1645875545,"5/1":808300011,"5/3":4185593120,"7/1":44648301,"7/3":2627789556,"9/1":4115109149,"9/3":3817951231,"11/1":380734418,"11/3":2570288670,"13/1":2150992858,"13/3":3341595952,"15/1":1202205255,"15/3":3238798120,"17/1":3900745719,"17/3":3929879067,"18/1":3441184780,"18/3":763171180,"19/1":66034344,"19/3":1230542573,"20/1":3071451464,"20/3":1175664464,"25/1":3583823368,"25/3":3167605369,"60/1":3865287124,"60/3":1743871071,"99/1":3833391751,"99/3":1901580174};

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
