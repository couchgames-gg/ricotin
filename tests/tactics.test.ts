/** What a bot does in a few plain situations on an empty field. */
import { expect, test } from 'vitest';
import { createBattle, stepBattle, type Battle } from '../core/battle';
import { BOTS, TICK, type BotLevel } from '../core/content';
import { COLS, ROWS, BOOK } from '../core/map';
import type { Tank, World } from '../core/world';

/** The first seat is a bot, the others sit still unless a test moves them. at: where the tanks are */
function scene(seed: number, at: [number, number][], level: BotLevel = 'hard', teams = 'ab'): { b: Battle; w: World; me: Tank; others: Tank[] } {
  const b = createBattle(seed, { seats: [...teams].map((t, i) => ({ tank: 'sherman' as const, team: t === 'a' ? 'germany' as const : 'usa' as const, bot: i === 0, level })) });
  while (b.phase !== 'play') { b.t = 99; stepBattle(b); }
  const w = b.world;
  w.grid.fill(0);
  w.time = 2;
  at.forEach(([x, y], i) => Object.assign(w.tanks[i]!, { x, y, cool: 0 }));
  return { b, w, me: w.tanks[0]!, others: w.tanks.slice(1) };
}
const steps = (b: Battle, seconds: number, each?: () => void): void => {
  for (let i = 0; i < seconds / TICK && b.phase === 'play'; i++) { stepBattle(b); each?.(); }
};
const shoot = (w: World, from: Tank, to: Tank, speed = 5): void => {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  w.shells.push({ id: w.nextId++, owner: from.id, x: from.x + Math.cos(a) * 0.66, y: from.y + Math.sin(a) * 0.66, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, left: 1, dart: false, born: w.time });
};

test('aims ahead of a target that drives past', () => {
  const { b, w, me, others: [foe] } = scene(1, [[5, 7.5], [11, 5]]);
  let fired: number | null = null;
  steps(b, 3, () => {
    Object.assign(foe!, { x: 11, y: Math.min(10, foe!.y + 2.5 * TICK), vx: 0, vy: 2.5, guard: 9 });
    const own = w.shells.find((s) => s.owner === me.id);
    if (own && fired === null) fired = Math.atan2(own.vy, own.vx) - Math.atan2(foe!.y - own.y, foe!.x - own.x);
  });
  expect(fired).not.toBeNull();
  expect(fired!).toBeGreaterThan(0.08);
});

test('gets out of the way of a shell it has had the time to see, or shoots it down', () => {
  let alive = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const { b, w, me, others: [foe] } = scene(seed, [[8, 7.5], [14, 7.5]]);
    steps(b, 0.5, () => { foe!.guard = 9; });
    Object.assign(me, { x: 8, y: 7.5 });
    w.shells = [];
    shoot(w, foe!, me);
    steps(b, 1.6, () => { foe!.guard = 9; foe!.cool = 9; });
    alive += Number(me.alive);
  }
  expect(alive).toBeGreaterThanOrEqual(18);
}, 30_000);

test('does not react to a shell before anybody could have seen it', () => {
  const { b, w, me, others: [foe] } = scene(3, [[8, 7.5], [16, 7.5]]);
  steps(b, 1);
  shoot(w, foe!, me);
  steps(b, TICK);
  const seen = Object.values(me.eyes!).map(([from]) => from - w.time);
  expect(Math.min(...seen.filter((s) => s > 0))).toBeGreaterThan(BOTS.hard.react * (1 - BOTS.hard.spread) - 2 * TICK);
});

test('steps aside to the free side, not against the wall', () => {
  const { b, w, me, others: [foe] } = scene(4, [[4, 1.5], [12, 1.5]]);
  for (let c = 0; c < COLS; c++) w.grid[c] = BOOK;
  Object.assign(me, { y: 1.5, hull: Math.PI / 2 });
  Object.assign(foe!, { y: 1.5 });
  me.cool = 9;
  shoot(w, foe!, me);
  steps(b, 1.3, () => { me.cool = 9; foe!.cool = 9; });
  expect(me.alive).toBe(true);
  expect(me.y).toBeGreaterThan(1.8);
});

test('does not fire through a friend', () => {
  const { b, w, me, others: [friend, foe] } = scene(5, [[4, 7.5], [8, 7.5], [13, 7.5]], 'hard', 'aab');
  for (let c = 0; c < COLS; c++) { w.grid[6 * COLS + c] = BOOK; w.grid[8 * COLS + c] = BOOK; }
  steps(b, 3, () => { Object.assign(friend!, { x: 8, y: 7.5 }); foe!.guard = 9; foe!.cool = 9; });
  expect(friend!.alive).toBe(true);
  expect(w.shells.filter((s) => s.owner === me.id)).toHaveLength(0);
});

test('with nothing left to fire it gets out of sight', () => {
  let hidden = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const { b, w, me, others: [foe] } = scene(seed, [[6, 7.5], [13, 7.5]]);
    for (let r = 4; r < 11; r++) w.grid[r * COLS + 9] = r === 7 ? 0 : BOOK;
    Object.assign(me, { horn: 0 });
    Object.assign(foe!, { horn: Math.PI });
    steps(b, 2.5, () => { me.cool = 2; foe!.cool = 9; Object.assign(foe!, { x: 13, y: 7.5 }); });
    const d = Math.hypot(me.x - foe!.x, me.y - foe!.y);
    let seen = true;
    for (let s = 0.3; s < d; s += 0.2) if (w.grid[Math.floor(me.y + ((foe!.y - me.y) * s) / d) * COLS + Math.floor(me.x + ((foe!.x - me.x) * s) / d)] === BOOK) seen = false;
    hidden += Number(!seen);
  }
  expect(hidden).toBeGreaterThanOrEqual(7);
});

test('shoots a mine that stands next to a foe', () => {
  let hit = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const { b, w, others: [foe] } = scene(seed, [[4, 7.5], [12, 7.5]]);
    w.mines.push({ id: 1, owner: foe!.id, x: 12, y: 8.8, t: 9, age: 2 });
    steps(b, 2, () => { foe!.cool = 9; Object.assign(foe!, { x: 12, y: 7.5 }); });
    hit += Number(!foe!.alive);
  }
  expect(hit).toBeGreaterThanOrEqual(7);
});

test('a battle saved by an older version goes on', () => {
  const { b, w } = scene(8, [[4, 4], [18, 11]]);
  for (const t of w.tanks) delete t.tac;
  Object.assign(w.tanks[0]!, { dry: 2, dazed: 1, since: 1, eyes: { '1/1': [1, 0.1] } });
  steps(b, 1);
  expect(w.tanks[0]!.tac).toBeDefined();
  expect(w.tanks[0]!.x >= 0 && w.tanks[0]!.x <= COLS && w.tanks[0]!.y <= ROWS).toBe(true);
});

// A bot that cuts a corner has to stay with it. Every one of them turned round again and again there, up to 86 times a minute.
test.each(['easy', 'normal', 'hard'] as const)('does not drive to and fro on the spot: %s', (level) => {
  let shaken = 0, minutes = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const b = createBattle(seed * 7919, { seats: [0, 1, 2, 3].map((i) => ({ tank: 'sherman' as const, team: i < 2 ? 'germany' as const : 'usa' as const, bot: true, level })) });
    while (b.phase !== 'play') stepBattle(b);
    const was = b.world.tanks.map((t) => ({ x: t.x, y: t.y, dx: 0, dy: 0, turned: [] as number[] }));
    while (b.phase === 'play') {
      stepBattle(b);
      b.world.tanks.forEach((t, i) => {
        const o = was[i]!, dx = t.x - o.x, dy = t.y - o.y;
        if (!t.alive) return;
        minutes += TICK / 60;
        o.x = t.x; o.y = t.y;
        if (Math.hypot(dx, dy) < 0.01) return;
        if (dx * o.dx + dy * o.dy < 0) o.turned.push(b.t);
        o.dx = dx; o.dy = dy;
        o.turned = o.turned.filter((at) => b.t - at < 0.35);
        if (o.turned.length > 2) { shaken++; o.turned = []; }
      });
    }
  }
  expect(shaken / minutes).toBeLessThan(1);
}, 60_000);
