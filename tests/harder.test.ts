/** What has come with the harder campaign (#41): a second try from the beginning, two camps, and the flea, the kite and the toad */
import { expect, test } from 'vitest';
import { BUILD, KINDS, RUN, TANKS, TICK, TOAD, witsFor, type KindId } from '../core/content';
import { WARNING, takeFrame } from '../core/frame';
import type { Foe, Level } from '../core/levels';
import { BOOK, COLS, EMPTY, ROWS, SUGAR } from '../core/map';
import { createRun, stepRun, type Run } from '../core/run';
import { createWorld, rocketOf, stepWorld, still, type Tank, type World } from '../core/world';
import { decodeSnapshot, encodeFast, encodeSnapshot, fastOf, frameOfParts, slowOf } from '../net/snapshot';

const level = (foes: Foe[], more: Partial<Level> = {}): Level => ({ grid: new Array<number>(COLS * ROWS).fill(EMPTY), start: { x: 2.5, y: 7.5 }, foes, ...more });
const foe = (kind: KindId, x = 17.5, y = 7.5, post = false): Foe => ({ kind, x, y, ...(post && { post }) });
/** With what enemies know and can do in this mission */
const world = (l: Level, mission = 25): World => { const w = createWorld(l, [0], [], 7, [TANKS.sherman]); w.wits = { ...witsFor(mission) }; return w; };
const me = (w: World): Tank => w.tanks.find((t) => t.seat === 0)!;
const wall = (l: Level, column: number, from = 0, to = ROWS): Level => { for (let r = from; r < to; r++) l.grid[r * COLS + column] = BOOK; return l; };
/** Steps until something happens, at most so many seconds. Nobody can hurt the player. */
function until(w: World, what: (w: World) => boolean, seconds = 20): number {
  for (let i = 0; i < seconds / TICK; i++) { me(w).guard = 1; stepWorld(w, w.tanks.map(still)); if (what(w)) return w.time; }
  return -1;
}
const said = (name: string) => (w: World): boolean => w.events.some((e) => e[0] === name);
function runOf(l: Level): Run {
  const r = createRun(3, 1, 100, 5);
  r.level = l;
  r.world = createWorld(l, [0], [], 7, [BUILD]);
  r.phase = 'play'; r.t = 0; r.events = [];
  return r;
}
const lose = (r: Run): void => { me(r.world).alive = false; stepRun(r); while (r.phase !== 'play') stepRun(r); };

test('a second try begins with everything as it was: enemies, cubes and mines', () => {
  const l = level([foe('tack'), foe('crank', 18.5, 3.5)], { mines: [{ x: 12.5, y: 12.5 }] });
  l.grid[5 * COLS + 9] = SUGAR;
  const r = runOf(l);
  r.world.tanks[0]!.alive = false;
  r.world.kills.push([0, 0]);
  r.world.grid[5 * COLS + 9] = EMPTY;
  r.world.mines = [];
  lose(r);
  const w = r.world;
  expect(w.tanks.every((t) => t.alive)).toBe(true);
  expect([w.grid[5 * COLS + 9], w.mines.length]).toEqual([SUGAR, 1]);
  expect(r.lives).toBe(RUN.alone - 1);
});
test('the life of a supply tank is there once, however many tries it takes', () => {
  const r = runOf(level([foe('supply'), foe('tack', 19.5, 1.5)])), w = r.world, before = (r.lives = 2);
  w.boxes = [];
  w.shells.push({ id: 900, owner: 100, x: w.tanks[0]!.x - 0.5, y: w.tanks[0]!.y, vx: 5, vy: 0, left: 0, dart: false, born: 0 });
  for (let i = 0; i < 20; i++) stepRun(r);
  expect(w.boxes).toHaveLength(1);
  Object.assign(me(w), { x: w.boxes[0]!.x, y: w.boxes[0]!.y });
  for (let i = 0; i < 5; i++) stepRun(r);
  expect(r.lives).toBe(before + 1);
  lose(r);
  expect(r.world.tanks.filter((t) => t.kind === 'supply' && t.alive)).toHaveLength(0);
  expect(r.world.tanks.filter((t) => t.kind === 'tack' && t.alive)).toHaveLength(1);
});
test('with four people the third and fourth begin in the other camp', () => {
  const at = createRun(3, 4, 100, 14).level.starts!, off = (a: number, b: number): number => Math.hypot(at[a]!.x - at[b]!.x, at[a]!.y - at[b]!.y);
  expect(off(0, 1)).toBeLessThan(6);
  expect(off(2, 3)).toBeLessThan(6);
  expect(Math.min(off(0, 2), off(1, 3))).toBeGreaterThan(6);
});

test('a kite announces its missile, stands still while it flies, and it finds the way around a wall', () => {
  const w = world(wall(level([foe('kite', 17.5, 4.5)]), 11, 0, 10)), kite = w.tanks[0]!;
  // It has seen somebody and knows for a few seconds where
  kite.seen = { x: 2.5, y: 7.5, at: 2.5 };
  const warned = until(w, said('warn'), 8), gone = until(w, said('dart'), 4);
  expect(warned).toBeGreaterThan(0);
  expect(gone - warned).toBeGreaterThan(KINDS.kite.wind! - 0.1);
  const at = [kite.x, kite.y], rocket = rocketOf(w, kite.id)!;
  let west = rocket.x;
  until(w, () => { const r = rocketOf(w, kite.id); if (r) west = Math.min(west, r.x); return !r; }, 10);
  expect([kite.x, kite.y]).toEqual(at);
  expect(west).toBeLessThan(11);
});
test('a missile can be shot down, and is gone with its kite', () => {
  const start = (): World => { const w = world(level([foe('kite')])); until(w, said('dart')); expect(w.rockets).toHaveLength(1); return w; };
  const shot = start(), r = shot.rockets![0]!;
  shot.shells.push({ id: 900, owner: 100, x: r.x - 1, y: r.y, vx: 7, vy: 0, left: 0, dart: false, born: shot.time });
  r.angle = Math.PI;
  until(shot, (w) => !w.rockets!.length, 0.4);
  expect(shot.rockets).toHaveLength(0);
  const other = start();
  other.tanks[0]!.alive = false;
  until(other, () => false, 0.1);
  expect(other.rockets).toHaveLength(0);
});
test('the missile of an enemy gets over the wire', () => {
  const r = runOf(level([foe('kite')]));
  r.world.wits = { ...witsFor(25) };
  until(r.world, said('dart'));
  r.world.shells = [];
  const f = takeFrame(r), got = decodeSnapshot(encodeSnapshot(1, [], encodeFast(fastOf(f, 5, 1, []))))!;
  expect(f.rockets![0]![4]).toBe(-1);
  expect(frameOfParts(slowOf(f, []), got, got.events).rockets![0]![4]).toBe(-1);
});

test('a toad throws over a wall at where somebody has just been seen, and says so before', () => {
  const l = wall(level([foe('toad', 13.5, 7.5)]), 9), w = world(l, 16), toad = w.tanks[0]!;
  until(w, () => false, 2.2);
  expect(w.lobs ?? []).toHaveLength(0);
  toad.seen = { x: 2.5, y: 7.5, at: w.time };
  until(w, said('warn'), 1);
  const f = takeFrame({ ...runOf(l), world: w });
  expect(f.tanks[0]![6] & WARNING).toBeTruthy();
  toad.seen.at = w.time;
  expect(until(w, said('lob'), 2)).toBeGreaterThan(0);
  const g = w.lobs![0]!;
  expect([g.x, g.y]).toEqual([2.5, 7.5]);
  // Long enough to drive out of its ring from the middle
  expect(g.of * BUILD.speed).toBeGreaterThan(g.reach + 0.45 + 0.4 * BUILD.speed);
});
test('a toad hears from its own where somebody is, and throws neither at what it does not know nor on its own', () => {
  const thrown = (near: boolean, mate: boolean): boolean => {
    const w = world(wall(level([foe('toad', 13.5, 7.5), foe('tack', near ? 13.5 : 21.5, near ? 9.5 : 0.5), foe('tack', mate ? 3.5 : 20.5, mate ? 7.5 : 14.5)]), 9), 16);
    return until(w, (now) => { now.tanks[1]!.seen = { x: 2.5, y: 7.5, at: now.time }; now.tanks[1]!.cool = now.tanks[2]!.cool = 9; delete now.tanks[0]!.seen; delete now.tanks[2]!.seen; return said('lob')(now); }, 6) > 0;
  };
  expect([thrown(true, false), thrown(false, false), thrown(true, true)]).toEqual([true, false, false]);
});
test('the grenades of a toad never cover the same place at the same moment, and are few', () => {
  const w = world(level([foe('toad')]), 40);
  until(w, said('lob'));
  expect(w.lobs!.length).toBeGreaterThan(1);
  expect(w.lobs!.length).toBeLessThanOrEqual(TOAD.row);
  expect(new Set(w.lobs!.map((o) => o.of.toFixed(3))).size).toBe(w.lobs!.length);
});

test('a pack of fleas wakes together', () => {
  const l = wall(wall(level([foe('flea', 8.5, 7.5, true), foe('flea', 10.5, 9.5, true), foe('tack', 10.5, 5.5, true)]), 9, 0, 7), 9, 8), w = world(l, 1);
  until(w, said('wake'), 5);
  const [one, two, other] = w.tanks as [Tank, Tank, Tank];
  expect([!!one.post, !!two.post, !!other.post]).toEqual([false, false, true]);
});
test('enemies rise with the missions, are milder on easy and further on hard, and further with more people', () => {
  const fire = (m: number, d: 'easy' | 'medium' | 'hardcore' = 'medium', p = 1): number => witsFor(m, d, p).fire!;
  for (let m = 2; m <= 60; m++) expect(fire(m)).toBeGreaterThan(fire(m - 1));
  for (const m of [5, 15, 30]) expect([fire(m, 'easy') < fire(m), fire(m, 'hardcore') > fire(m), fire(m, 'medium', 4) > fire(m)]).toEqual([true, true, true]);
  // The first one is the same for everybody
  expect(fire(1, 'medium', 4)).toBe(fire(1));
});
test('on easy some enemies stay at home, never a boss or a supply tank', () => {
  const foes = (n: number, difficulty: 'easy' | 'medium'): string[] => createRun(3, 2, 100, n, undefined, { difficulty }).level.foes.map((f) => f.kind);
  expect(foes(1, 'easy')).toEqual(foes(1, 'medium'));
  for (const n of [8, 15, 19, 28, 38]) {
    const easy = foes(n, 'easy'), medium = foes(n, 'medium'), special = (list: string[]): string[] => list.filter((k) => k === 'supply' || k === 'twin');
    expect(easy.length).toBeLessThan(medium.length);
    expect(easy.length).toBeGreaterThan(medium.length * 0.7);
    expect(special(easy)).toEqual(special(medium));
  }
});
