import { expect, test } from 'vitest';
import { BUILD, PILOTS, ROCKET, TICK } from '../core/content';
import type { Level } from '../core/levels';
import { BOOK, COLS, ROWS } from '../core/map';
import { along, course, flying, launching, type Flight } from '../core/rocket-bot';
import { createWorld, rocketOf, still, stepWorld, type Tank, type World } from '../core/world';

/** A bot with a rocket on the left, a foe who does nothing on the right, and a wall between them */
function field(wall = true): { w: World; me: Tank & { flight?: Flight }; foe: Tank } {
  const grid = new Array<number>(COLS * ROWS).fill(0);
  if (wall) for (let r = 4; r < 11; r++) grid[r * COLS + 10] = BOOK;
  const level: Level = { grid, start: { x: 4.5, y: 7.5 }, foes: [{ kind: 'tack', x: 16.5, y: 7.5 }] };
  const w = createWorld(level, [0], [], 1, [{ ...BUILD, second: 'rocket' }]);
  const foe = w.tanks[0]!, me = w.tanks[1]!;
  foe.look = 1e9;
  me.horn = 0;
  w.time = 2;
  return { w, me, foe };
}
function fire(w: World, me: Tank & { flight?: Flight }): void {
  me.flight = course(w, me, 'hard')!;
  stepWorld(w, [{ ...still(), mine: true }]);
}
/** Flies to the end and gives the turning rate of every step */
function fly(w: World, me: Tank): number[] {
  const rates: number[] = [];
  for (let i = 0; rocketOf(w, me.id) && i < ROCKET.life / TICK; i++) {
    const was = rocketOf(w, me.id)!.angle;
    stepWorld(w, [{ ...still(), ...flying(w, me, 'hard', []) }]);
    const now = rocketOf(w, me.id);
    if (now) rates.push((now.angle - was) / TICK);
  }
  return rates;
}

test('the sum of an arc is the same as flying it step by step', () => {
  let x = 1, y = 2, a = 0.3;
  for (let i = 0; i < 40; i++) { a += 2 * TICK; x += Math.cos(a) * ROCKET.speed * TICK; y += Math.sin(a) * ROCKET.speed * TICK; }
  const end = along({ x: 1, y: 2, a: 0.3, w: 0 }, 2, 40);
  expect([end.x, end.y, end.a]).toEqual([expect.closeTo(x, 9), expect.closeTo(y, 9), expect.closeTo(a, 9)]);
});
test('it flies around a wall in wide arcs and hits', () => {
  const { w, me, foe } = field();
  fire(w, me);
  const rates = fly(w, me);
  expect(foe.alive).toBe(false);
  expect(me.alive).toBe(true);
  expect(Math.max(...rates.map(Math.abs))).toBeLessThanOrEqual(ROCKET.turn * PILOTS.hard.turn + 1e-6);
  // Long arcs: the turning changes seldom
  expect(rates.filter((r, i) => i && Math.abs(r - rates[i - 1]!) > 0.01).length).toBeLessThan(10);
});
test('on the last tiles it does not go after a foe who steps aside', () => {
  const { w, me, foe } = field(false);
  fire(w, me);
  for (let i = 0; Math.hypot(foe.x - rocketOf(w, me.id)!.x, foe.y - rocketOf(w, me.id)!.y) > 1.9; i++) stepWorld(w, [{ ...still(), ...flying(w, me, 'hard', []) }]);
  foe.y += 1.6;
  const rates: number[] = [];
  for (let i = 0; i < 12; i++) {
    const was = rocketOf(w, me.id)!.angle;
    stepWorld(w, [{ ...still(), ...flying(w, me, 'hard', []) }]);
    rates.push(rocketOf(w, me.id)!.angle - was);
  }
  expect(Math.max(...rates.map(Math.abs))).toBeLessThan(0.3 * TICK);
});
test('it only stands still to fire where nobody can shoot at it', () => {
  const tries = (w: World, me: Tank): boolean => {
    for (let i = 0; i < 4000; i += 20) { w.time = 2 + i * TICK; if (launching(w, me, 'hard')) return true; }
    return false;
  };
  const covered = field();
  expect(tries(covered.w, covered.me)).toBe(true);
  const open = field(false);
  expect(tries(open.w, open.me)).toBe(false);
  const shot = field();
  shot.w.shells.push({ id: 1, owner: shot.foe.id, x: shot.me.x + 3, y: shot.me.y, vx: -5, vy: 0, left: 0, dart: false });
  expect(tries(shot.w, shot.me)).toBe(false);
});
test('going past a foe within the blast it presses the button', () => {
  const { w, me, foe } = field(false);
  w.rockets = [{ id: 5, owner: me.id, x: foe.x, y: foe.y - 0.8, angle: 0, t: 2 }];
  expect(flying(w, me, 'hard', []).mine).toBe(true);
});
test('it gives the rocket up for a shell that leaves time to step aside', () => {
  const { w, me, foe } = field(false);
  fire(w, me);
  const shell = { x: me.x, y: me.y + 3, vx: 0, vy: -5, owner: foe.id };
  expect(flying(w, me, 'hard', [shell]).mine).toBe(true);
  expect(flying(w, me, 'hard', [{ ...shell, vy: 5 }]).mine).toBe(false);
});
test('a game saved in mid-flight goes on the same, also without a course', () => {
  const { w, me } = field();
  fire(w, me);
  const copy = JSON.parse(JSON.stringify(w)) as World;
  fly(w, me);
  fly(copy, copy.tanks[1]!);
  expect(copy).toEqual(w);
  const old = field();
  fire(old.w, old.me);
  delete old.me.flight;
  fly(old.w, old.me);
  expect(old.foe.alive).toBe(false);
});
