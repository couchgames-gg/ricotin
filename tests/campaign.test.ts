/** The campaign plays exactly as it did when these sums were recorded. After a change of its rules on purpose: RECORD=1 prints new ones. */
import { expect, test } from 'vitest';
import { BUILD } from '../core/content';
import { demo } from '../core/demo';
import { createRun, isOver, stepRun, type Run } from '../core/run';

const SECONDS = 60;
const RECORDED: Record<string, number> = {"1/1":361265978,"1/3":685241604,"3/1":2590717189,"3/3":1666929113,"5/1":2307830994,"5/3":3257441497,"7/1":3908794009,"7/3":3497024672,"9/1":408627381,"9/3":1477374442,"11/1":737256132,"11/3":799456323,"13/1":960634334,"13/3":1490382687,"15/1":3242246169,"15/3":695556518,"17/1":2703498088,"17/3":865468012,"18/1":3519738589,"18/3":4172981962,"19/1":1361416890,"19/3":4034546943,"20/1":4097670992,"20/3":722521204,"25/1":1614331787,"25/3":999096182,"60/1":3959086295,"60/3":1367760861,"99/1":3533893680,"99/3":2437391901};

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
