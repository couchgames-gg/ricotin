/** The grenade launcher: how far it goes after how long, what the button does, and how bots use it */
import { expect, test } from 'vitest';
import { BUILD, GRENADE, TICK, UPGRADES, holdFor, profileOf, throwOf, waitOf, type Build } from '../core/content';
import type { Level } from '../core/levels';
import { BOOK, COLS, ROWS } from '../core/map';
import { tossing } from '../core/launcher-bot';
import { createWorld, still, stepWorld, type Input, type Tank, type World } from '../core/world';

const build: Build = { ...BUILD, second: 'launcher' };
/** Somebody on the left, a foe who does nothing on the right, and a wall between them */
function field(more: Partial<Build> = {}): { w: World; me: Tank; foe: Tank } {
  const grid = new Array<number>(COLS * ROWS).fill(0);
  for (let r = 4; r < 11; r++) grid[r * COLS + 10] = BOOK;
  const level: Level = { grid, start: { x: 4.5, y: 7.5 }, foes: [{ kind: 'tack', x: 14.5, y: 7.5 }] };
  const w = createWorld(level, [0], [], 1, [{ ...build, ...more }]), foe = w.tanks[0]!, me = w.tanks[1]!;
  foe.look = 1e9;
  me.horn = 0;
  return { w, me, foe };
}
const say = (w: World, i: Partial<Input> = {}): void => stepWorld(w, [{ ...still(), ...i }]);
/** Pressed, held for so many steps in all, let go */
function hold(w: World, steps: number, i: Partial<Input> = {}): void {
  for (let k = 0; k < steps; k++) say(w, { ...i, mine: k === 0, held: true });
  say(w, i);
}

test('the ring runs slowly first, then faster and faster, up to the end of the table', () => {
  expect(throwOf(0.2)).toBeCloseTo(1.6, 1);
  expect(throwOf(0.8)).toBeCloseTo(5, 1);
  expect(throwOf(1.4)).toBeCloseTo(22, 0);
  expect(throwOf(9)).toBe(GRENADE.most);
  for (let s = 0.3; s < 1.3; s += 0.1) expect(throwOf(s + 0.1) - throwOf(s)).toBeGreaterThan(throwOf(s) - throwOf(s - 0.1));
  for (const far of [2, 5, 11, 20]) expect(throwOf(holdFor(far))).toBeCloseTo(far, 6);
});

test('held and let go, it flies over the wall and gets who is behind it', () => {
  const { w, me, foe } = field();
  hold(w, Math.round(holdFor(10) / TICK));
  expect(w.lobs).toHaveLength(1);
  expect(w.lobs![0]!.x).toBeCloseTo(foe.x, 0);
  expect(me.hold).toBeUndefined();
  for (let i = 0; i < 100; i++) say(w);
  expect(foe.alive).toBe(false);
  expect(me.alive).toBe(true);
});

test('a tap is the shortest throw, and it does not reach whoever threw it', () => {
  const { w, me } = field();
  say(w, { mine: true });
  expect(w.lobs![0]!.x - me.x).toBeCloseTo(GRENADE.least, 6);
  for (let i = 0; i < 100; i++) say(w);
  expect(me.alive).toBe(true);
});

test('it has to load, and a button that is still down from before does not begin a throw', () => {
  const { w, me } = field();
  hold(w, 10);
  for (let i = 0; i < Math.round((GRENADE.wait - 0.1) / TICK); i++) say(w, { mine: i === 60, held: i > 60 });
  expect(me.hold).toBeUndefined();
  for (let i = 0; i < 20; i++) say(w, { held: true });
  expect(me.hold).toBeUndefined();
  expect(me.rocketIn).toBe(0);
  say(w);
  say(w, { mine: true, held: true });
  expect(me.hold).toBeCloseTo(TICK, 6);
});

test('the tank drives, turns its gun and shoots while it aims, and nothing leaves the table', () => {
  const { w, me } = field(), from = me.y;
  for (let k = 0; k < 120; k++) say(w, { mine: k === 0, held: true, my: 1, aim: -0.5, fire: k === 30 });
  expect(me.y).toBeGreaterThan(from + 2);
  expect(w.shells.length).toBe(1);
  say(w, { aim: -0.5 });
  const { x, y } = w.lobs![0]!;
  expect(Math.atan2(y - me.y, x - me.x)).toBeCloseTo(-0.5, 5);
  expect(x > 0 && x < COLS && y > 0 && y < ROWS).toBe(true);
});

test('only somebody with mines is offered it, and the crew loads it quicker', () => {
  expect(UPGRADES.launcher.up(BUILD)!.second).toBe('launcher');
  for (const second of ['straight', 'rocket', 'launcher'] as const) expect(UPGRADES.launcher.up({ ...BUILD, second })).toBeNull();
  expect(waitOf(UPGRADES.loader.up(build)!)).toBeLessThan(waitOf(build));
});

test('a bot holds the button as long as the distance needs, and the better one is closer', () => {
  const off = (level: 'easy' | 'hard'): number => {
    let sum = 0, count = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { w, me, foe } = field();
      w.rng = seed * 7919;
      w.time = 2;
      me.tac = { target: 0, vx: 0, vy: 0, aim: 0, off: null, aimIn: 0, sure: 0, since: 0, goal: 0, planIn: 0, way: [], go: null, goIn: 0, seen: 0, swing: 0, mineIn: 0, quiet: 0, cornered: false };
      let held = 0;
      for (let i = 0; i < 1200 && !w.lobs?.length; i++) {
        const out = still(), aim = tossing(w, me, profileOf(level), foe, out);
        if (me.hold !== undefined && out.held) held++;
        say(w, { ...out, aim });
      }
      if (!w.lobs?.length) continue;
      expect(held * TICK).toBeGreaterThan(0.7);
      sum += Math.hypot(w.lobs[0]!.x - foe.x, w.lobs[0]!.y - foe.y);
      count++;
    }
    expect(count).toBeGreaterThan(50);
    return sum / count;
  };
  const easy = off('easy'), hard = off('hard');
  console.log(`off by ${easy.toFixed(2)} (easy), ${hard.toFixed(2)} (hard) tiles at 10`);
  expect(hard).toBeLessThan(easy);
  expect(hard).toBeGreaterThan(0.1);
  expect(easy).toBeLessThan(2.5);
});
