/** The grenade launcher: how far it goes after how long, what the button does, and how bots use it */
import { expect, test } from 'vitest';
import { BATTLE_LAUNCHER, BUILD, GRENADE, LAUNCHER, TANKS, TICK, UPGRADES, holdFor, launcherOf, profileOf, startOf, throwOf, waitOf, type Build } from '../core/content';
import type { Level } from '../core/levels';
import { BOOK, COLS, ROWS } from '../core/map';
import { tossing } from '../core/launcher-bot';
import { createWorld, still, stepWorld, type Input, type Tank, type World } from '../core/world';

const build: Build = { ...BUILD, second: 'launcher' }, MOST = launcherOf(build).most;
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

test('the ring runs slowly first, then faster and faster, and stops at the edge of the range of its stage', () => {
  for (const { most } of LAUNCHER) {
    expect(throwOf(0, most)).toBe(GRENADE.least);
    // All of it takes as long in every stage, and most of that time goes into the near half
    expect(throwOf(GRENADE.full - 0.05, most)).toBeLessThan(most);
    expect(throwOf(GRENADE.full, most)).toBeCloseTo(most, 9);
    expect(throwOf(9, most)).toBeCloseTo(most, 9);
    expect(holdFor((GRENADE.least + most) / 2, most)).toBeGreaterThan(0.8 * GRENADE.full);
    for (let s = 0.3; s < 1.3; s += 0.1) expect(throwOf(s + 0.1, most) - throwOf(s, most)).toBeGreaterThan(throwOf(s, most) - throwOf(s - 0.1, most));
    for (const far of [2, 5, most]) expect(throwOf(holdFor(far, most), most)).toBeCloseTo(far, 6);
  }
});

test('it gets better in stages: the first at the beginning of a campaign, a battle has one of its own, and nothing else makes it stronger', () => {
  for (let i = 1; i < LAUNCHER.length; i++) {
    const a = LAUNCHER[i - 1]!, b = LAUNCHER[i]!;
    expect(b.most > a.most && b.reach > a.reach && b.wait < a.wait).toBe(true);
  }
  let b = UPGRADES.launcher.up(startOf('tiger'))!;
  expect(launcherOf(b)).toBe(LAUNCHER[0]);
  expect(launcherOf(UPGRADES.launcher.up(TANKS.tiger)!)).toBe(BATTLE_LAUNCHER);
  for (const stage of LAUNCHER) {
    expect([waitOf(b), launcherOf(b)]).toEqual([stage.wait, stage]);
    expect([UPGRADES.loader.up(b), UPGRADES.charge.up(b)]).toEqual([null, null]);
    b = UPGRADES.thrower.up(b) ?? b;
  }
  expect(UPGRADES.thrower.up(b)).toBeNull();
  for (const second of ['mine', 'straight', 'rocket'] as const) expect(UPGRADES.thrower.up({ ...BUILD, second })).toBeNull();
  // Somebody throws at the edge of the range, and the grenade is as large as the stage says
  const { w, me } = field({ thrower: 0 });
  hold(w, 200);
  expect(w.lobs![0]!.x - me.x).toBeCloseTo(LAUNCHER[0]!.most, 6);
  expect(w.lobs![0]!.reach).toBe(LAUNCHER[0]!.reach);
});

test('held and let go, it flies over the wall and gets who is behind it', () => {
  const { w, me, foe } = field();
  hold(w, Math.round(holdFor(10, MOST) / TICK));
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
  for (let i = 0; i < Math.round((waitOf(build) - 0.1) / TICK); i++) say(w, { mine: i === 60, held: i > 60 });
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

test('only somebody with mines is offered it', () => {
  expect(UPGRADES.launcher.up(BUILD)!.second).toBe('launcher');
  for (const second of ['straight', 'rocket', 'launcher'] as const) expect(UPGRADES.launcher.up({ ...BUILD, second })).toBeNull();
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
