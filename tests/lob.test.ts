import { describe, expect, test } from 'vitest';
import { BUILD, GRENADE, KINDS, MINE, TICK, WITS } from '../core/content';
import { takeFrame, type Frame } from '../core/frame';
import type { Level } from '../core/levels';
import { BOOK, COLS, ROWS, SUGAR } from '../core/map';
import { createRun } from '../core/run';
import { botInput } from '../core/bot';
import { Playback } from '../net/playback';
import { decodeSnapshot, encodeFast, encodeSnapshot, fastOf, frameOfParts, slowOf } from '../net/snapshot';
import { createWorld, lob, stepWorld, still, type World } from '../core/world';

const level = (kind: Level['foes'][number]['kind'] = 'tack'): Level => ({ grid: new Array<number>(COLS * ROWS).fill(0), start: { x: 5.5, y: 7.5 }, foes: [{ kind, x: 18.5, y: 1.5 }] });
/** A player in the open, and an enemy that does not shoot */
function field(at = level(), seats = [0]): World {
  const w = createWorld(at, seats, [], 1, [BUILD, BUILD]);
  Object.assign(w.tanks[0]!, { look: 1e9, cool: 1e9, mineIn: 1e9 });
  Object.assign(w.tanks[1]!, { x: 5.5, y: 7.5 });
  return w;
}
const step = (w: World, seconds: number, each: () => void = () => {}): void => { for (let i = 0; i < Math.round(seconds / TICK); i++) { each(); stepWorld(w, [still(), still()]); } };

describe('a lobbed grenade', () => {
  test('flies over walls and comes down at its place after its time, the longer the further', () => {
    const at = level();
    for (let r = 0; r < ROWS; r++) at.grid[r * COLS + 9] = BOOK;
    const w = field(at), me = w.tanks[1]!, near = lob(w, me.id, { x: 7, y: 7.5 }), g = lob(w, me.id, { x: 14.5, y: 3 });
    expect(g.of).toBeCloseTo(GRENADE.time + GRENADE.far * Math.hypot(9, 4.5));
    expect(near.of).toBeLessThan(g.of);
    w.lobs = [g];
    step(w, g.of - TICK * 2);
    expect([w.lobs.length, w.blasts.length]).toEqual([1, 0]);
    step(w, TICK * 3);
    expect(w.lobs).toHaveLength(0);
    expect(w.blasts[0]).toMatchObject({ x: 14.5, y: 3, owner: me.id, reach: GRENADE.reach });
    expect(w.events.filter(([n]) => n === 'boom')).toEqual([['boom', 14.5, 3, me.id, GRENADE.reach]]);
  });
  test('nothing in its way meets it: no wall, no shell, no tank below it', () => {
    const w = field(), me = w.tanks[1]!;
    w.tanks.push({ ...w.tanks[0]!, id: 7, x: 7.2, y: 7.5 });
    lob(w, me.id, { x: 13, y: 7.5 });
    w.shells.push({ id: 5, owner: 0, x: 12, y: 7.5, vx: -4, vy: 0, left: 0, dart: false });
    step(w, 0.8);
    expect(w.lobs).toHaveLength(1);
    expect(w.tanks.find((t) => t.id === 7)!.alive).toBe(true);
  });
  test('it destroys what is in its ring, whoever has fired it and even if that one is gone', () => {
    const w = field(), foe = w.tanks[0]!;
    foe.x = 12; foe.y = 7.5; foe.post = true;
    lob(w, 100, { x: 12.4, y: 7.5 }, { time: 0.4 });
    w.tanks[1]!.alive = false;
    step(w, 0.5);
    expect(foe.alive).toBe(false);
    expect(w.kills).toEqual([[0, foe.id]]);
    const v = field(), me = v.tanks[1]!;
    lob(v, 0, me, { time: 0.4 });
    lob(v, 0, { x: me.x + GRENADE.reach + 0.6, y: me.y }, { time: 0.1 });
    step(v, 0.3);
    expect(me.alive).toBe(true);
    step(v, 0.3);
    expect(me.alive).toBe(false);
  });
  test('it breaks cubes and sets off mines', () => {
    const at = level();
    at.grid[3 * COLS + 12] = SUGAR;
    const w = field(at);
    w.mines.push({ id: 3, owner: 100, x: 13.2, y: 4.2, t: MINE.fuse, age: 2 });
    lob(w, 100, { x: 12.5, y: 4.2 }, { time: 0.2 });
    step(w, 0.4);
    expect(w.grid[3 * COLS + 12]).toBe(0);
    expect(w.mines).toHaveLength(0);
  });
  test('it comes from above, so no shield holds it, and what is small and level is held as ever', () => {
    for (const over of [true, false]) {
      const w = field(level('shield')), foe = w.tanks[0]!;
      Object.assign(foe, { x: 12, y: 7.5, hull: Math.PI, post: true });
      if (over) lob(w, 100, { x: 11.2, y: 7.5 }, { time: 0.1 });
      else w.blasts.push({ x: 11.2, y: 7.5, t: MINE.lasts, owner: 100, reach: GRENADE.reach });
      stepWorld(w, [still()]);
      step(w, 0.12);
      expect(foe.alive).toBe(!over);
    }
    expect(KINDS.shield.shield).toBeGreaterThan(0);
  });
  test('several can fall from the sky at once, and none comes down beside the table', () => {
    const w = field();
    for (const x of [3, 8, 40]) lob(w, 0, { x, y: -4 }, { above: true, time: 1.5, reach: 1 });
    expect(w.lobs!.map((o) => [o.x, o.y, o.fx, o.fy, o.above])).toEqual([[3, 0, 3, 0, true], [8, 0, 8, 0, true], [COLS, 0, COLS, 0, true]]);
  });
});

test('everybody gets out of the ring in time: an enemy, and a bot of a battle', () => {
  let out = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const w = field(level('crank')), foe = w.tanks[0]!;
    w.rng = seed; w.wits = { ...WITS[WITS.length - 1]! };
    Object.assign(foe, { x: 14, y: 7.5, seen: { x: 5.5, y: 7.5, at: 0 } });
    step(w, 0.5);
    lob(w, 100, foe, { time: 1.4 });
    step(w, 1.5);
    out += Number(foe.alive);
  }
  expect(out).toBeGreaterThanOrEqual(7);
  let safe = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const w = field(level(), [0, 1]), [, a, b] = w.tanks;
    w.rng = seed; w.tanks = [a!, b!];
    Object.assign(a!, { side: 0 }); Object.assign(b!, { side: 1, x: 16, y: 7.5 });
    lob(w, a!.id, b!, { time: 1.5 });
    for (let i = 0; i < 100; i++) stepWorld(w, [still(), { ...botInput(w, b!, 'normal', [], [], -9), fire: false, mine: false }]);
    safe += Number(b!.alive);
  }
  expect(safe).toBeGreaterThanOrEqual(8);
});

test('a bot does not know of a ring before it can have seen it', () => {
  const think = (age: number): object => {
    const w = field(level(), [0, 1]), [, a, b] = w.tanks;
    w.tanks = [a!, b!];
    Object.assign(a!, { side: 0 }); Object.assign(b!, { side: 1, x: 16, y: 7.5 });
    if (age >= 0) w.lobs = [{ id: 9, owner: a!.id, fx: 5, fy: 7, x: 16, y: 7.5, t: 0.6, of: 0.6 + age, reach: 1.3 }];
    const i = botInput(w, b!, 'normal', [], [], -9);
    return { mx: i.mx, my: i.my };
  };
  expect(think(0)).toEqual(think(-1));
  expect(think(1)).not.toEqual(think(-1));
});

describe('on its way to other devices', () => {
  const frame = (): Frame => {
    const r = createRun(3, 1, 100, 1);
    r.phase = 'play';
    lob(r.world, 100, { x: 9.25, y: 4.5 });
    lob(r.world, 0, { x: 3, y: 2 }, { above: true, time: 1.2, reach: 1 });
    r.world.lobs![0]!.t -= 0.1234;
    return takeFrame(r);
  };
  test('it arrives as it was, and frames without one are as before', () => {
    const sent = frame(), s = decodeSnapshot(encodeSnapshot(1, [['lob', 1, 2, 100]], encodeFast(fastOf(sent, 5, 1, []))))!;
    const got = frameOfParts(slowOf(sent, []), s, s.events);
    expect(got.lobs).toEqual(sent.lobs);
    expect(got.events).toEqual([['lob', 1, 2, 100]]);
    const none = takeFrame(createRun(3, 1, 100, 1));
    expect('lobs' in none || 'lobs' in frameOfParts(slowOf(none, []), fastOf(none, 1, 1, []), [])).toBe(false);
  });
  test('between two snapshots it goes on by itself, waits on the ground, and stands still in a pause', () => {
    const sent = frame(), play = new Playback(), grid = new Array<number>(COLS * ROWS).fill(0), at = sent.lobs![0]![5];
    const left = (now: number, lead: number): number => play.view(now, lead, grid)!.lobs[0]![5];
    play.push(fastOf(sent, 60, 1, []), 1);
    const first = left(1, 0.05), later = left(1.05, 0.05);
    expect(first).toBeLessThan(at);
    expect(first - later).toBeCloseTo(0.05, 2);
    expect(left(1.06, -1)).toBeCloseTo(later, 3);
    expect(left(9, 0.05)).toBeGreaterThanOrEqual(0);
  });
});

test('a game that was saved before there were grenades goes on', () => {
  const w = JSON.parse(JSON.stringify(field())) as World;
  expect('lobs' in w).toBe(false);
  step(w, 0.1);
  expect(w.lobs).toBeUndefined();
});
