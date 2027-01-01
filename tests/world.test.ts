import { expect, test } from 'vitest';
import { BODY, BUILD, PLAYER, RUN, TICK } from '../core/content';
import { demo } from '../core/demo';
import { plan, type Level } from '../core/levels';
import { BOOK, COLS, ROWS, SUGAR } from '../core/map';
import { createRun, stepRun, type Run } from '../core/run';
import { createWorld, still, stepWorld, type Input, type World } from '../core/world';

const empty = (): Level => ({ grid: new Array<number>(COLS * ROWS).fill(0), start: { x: 5.5, y: 7.5 }, foes: [{ kind: 'tack', x: 18.5, y: 1.5 }] });
const run = (w: World, seconds: number, ...inputs: Partial<Input>[]): void => {
  for (let i = 0; i < seconds / TICK; i++) stepWorld(w, inputs.map((x) => ({ ...still(), ...x, fire: !!x.fire && i === 0, mine: !!x.mine && i === 0 })));
};
const quiet = (w: World): World => { w.tanks[0]!.look = 1e9; return w; };

test('a shell bounces once and is gone the second time', () => {
  const w = quiet(createWorld(empty(), [0], [], 1));
  run(w, 0.5); run(w, 0.02, { aim: Math.PI / 2 - 0.4, fire: true });
  const names: string[] = [];
  for (let i = 0; i < 600; i++) { stepWorld(w, []); names.push(...w.events.map((e) => e[0])); w.events = []; }
  expect(names.filter((n) => n === 'bounce')).toHaveLength(1);
  expect(names.filter((n) => n === 'puff')).toHaveLength(1);
});
test('the own ricochet is deadly', () => {
  const w = quiet(createWorld(empty(), [0], [], 1));
  run(w, 0.5); run(w, 4, { aim: Math.PI, fire: true });
  expect(w.tanks[1]!.alive).toBe(false);
});
test('a shell that does nothing to somebody is seen to end, also right after the armour has gone', () => {
  const w = quiet(createWorld(empty(), [0], [], 1)), me = w.tanks.find((t) => t.seat === 0)!;
  me.guard = 1;
  w.shells.push({ id: 90, owner: w.tanks[0]!.id, x: me.x + 1, y: me.y, vx: -5, vy: 0, left: 1, out: true, dart: false } as World['shells'][number]);
  const names: string[] = [];
  for (let i = 0; i < 30; i++) { stepWorld(w, []); names.push(...w.events.map((e) => e[0])); w.events = []; }
  expect([me.alive, w.shells.length, names]).toEqual([true, 0, ['bounce']]);
});
test('five shells at once and no more', () => {
  const w = quiet(createWorld(empty(), [0], [], 1));
  run(w, 0.5);
  for (let i = 0; i < 60; i++) stepWorld(w, [{ ...still(), aim: 0, fire: true }]);
  expect(w.shells).toHaveLength(PLAYER.most);
});
test('two shells that meet are both gone', () => {
  const w = quiet(createWorld(empty(), [0, 1], [], 1));
  Object.assign(w.tanks[2]!, { x: 12.5, y: 7.5 });
  run(w, 0.5); run(w, 1.5, { aim: 0, fire: true }, { aim: Math.PI, fire: true });
  expect(w.shells).toHaveLength(0);
  expect(w.tanks.every((t) => t.alive)).toBe(true);
});
test('a mine breaks sugar but no books, and destroys whoever stays', () => {
  const level = empty();
  level.grid[7 * COLS + 6] = SUGAR; level.grid[6 * COLS + 5] = BOOK;
  const w = quiet(createWorld(level, [0], [], 1));
  run(w, 10, { mine: true });
  expect(w.grid[7 * COLS + 6]).toBe(0);
  expect(w.grid[6 * COLS + 5]).toBe(BOOK);
  expect(w.tanks[1]!.alive).toBe(false);
});
test('nobody drives through anything', () => {
  const level = empty();
  for (let r = 0; r < ROWS; r++) level.grid[r * COLS + 8] = r % 2 ? BOOK : 3;
  const w = quiet(createWorld(level, [0], [], 1));
  run(w, 5, { mx: 1, my: 0.2 });
  expect(w.tanks[1]!.x).toBeLessThan(8);
});

/** Plays like somebody who is new: walks about and shoots at the closest enemy */
function drive(r: Run, tick: number): void {
  r.seats.forEach((s, i) => {
    const me = r.world.tanks.find((t) => t.seat === i && t.alive), foe = r.world.tanks.filter((t) => t.seat < 0 && t.alive).sort((a, b) => Math.hypot(a.x - (me?.x ?? 0), a.y - (me?.y ?? 0)) - Math.hypot(b.x - (me?.x ?? 0), b.y - (me?.y ?? 0)))[0];
    if (!me || !foe) return;
    const a = tick / 50 + i;
    Object.assign(s.input, { mx: Math.cos(a), my: Math.sin(a * 0.7), aim: Math.atan2(foe.y - me.y, foe.x - me.x), fire: tick % 40 === 0 });
  });
}
test('the same seed gives the same run, and it is plain JSON', () => {
  const play = (reload: boolean) => {
    let r = createRun(5, 2);
    for (let i = 0; i < 6000; i++) { if (reload && i === 3000) r = JSON.parse(JSON.stringify(r)) as Run; drive(r, i); stepRun(r); r.events = []; }
    return JSON.stringify(r);
  };
  expect(play(true)).toBe(play(false));
});
test('after a death everything is back, the fallen enemies too', () => {
  const r = createRun(5, 1, 20, 5);
  const count = r.level.foes.length;
  while (r.phase !== 'play') stepRun(r);
  const [first] = r.world.tanks, me = r.world.tanks.find((t) => t.seat === 0)!;
  r.world.kills.push([0, first!.id]); first!.alive = false;
  stepRun(r);
  me.alive = false;
  stepRun(r);
  expect(r).toMatchObject({ phase: 'down', lives: RUN.alone - 1, mission: 5, fallen: [] });
  while (r.phase !== 'play') stepRun(r);
  expect(r.world.tanks.filter((t) => t.alive)).toHaveLength(count + 1);
});
test('runs of every kind of mission come to an end without an error', () => {
  const lost: Record<number, string> = {};
  for (const n of [1, 4, 8, 12, 16, 20, 35, 60, 99]) {
    const r = createRun(n, 2, 100, n);
    let i = 0;
    for (; i < 60 * 150 && r.phase !== 'over' && r.mission === n; i++) { drive(r, i); stepRun(r); r.events = []; for (const t of r.world.tanks) expect(Number.isFinite(t.x + t.y + t.horn)).toBe(true); }
    lost[n] = `${r.phase} mission ${r.mission} lives ${r.lives} after ${Math.round(i / 60)} s`;
  }
  if (process.env.TABLE) console.log(lost);
}, 30_000);

const playing = (): Run => {
  const r = createRun(3, 1);
  while (r.phase !== 'play') stepRun(r);
  r.world.tanks[0]!.look = 1e9;
  return r;
};
const shots = (r: Run, steps: number, press: (i: number) => boolean): number[] => {
  const at: number[] = [];
  for (let i = 0; i < steps; i++) {
    if (press(i)) r.seats[0]!.input.fire = true;
    stepRun(r);
    if (r.events.some((e) => e[0] === 'shot')) at.push(i);
    r.events = [];
  }
  return at;
};
test('a press while the cannon cools down is not lost, and counts once', () => {
  const r = playing();
  // With the gun of a battle, that of a campaign needs longer than a press waits
  r.world.tanks[1]!.build = { ...BUILD };
  // The beetle starts with a cold cannon for 0.4 s
  expect(shots(r, 60, (i) => i === 18)).toHaveLength(1);
  expect(shots(r, 60, (i) => i === 0 || i === 2 || i === 4)).toHaveLength(2);
});
test('a press with all shells under way is soon forgotten', () => {
  const r = playing(), me = r.world.tanks[1]!;
  me.cool = 0;
  for (let i = 0; i < PLAYER.most; i++) r.world.shells.push({ id: i, owner: me.id, x: 2 + i, y: 1.5, vx: 0, vy: 0, left: 1, dart: false });
  expect(shots(r, 30, (i) => i === 0)).toHaveLength(0);
  r.world.shells = [];
  expect(shots(r, 60, () => false)).toHaveLength(0);
});
test('pushing against each other never ends in a book', () => {
  const level = empty();
  for (let r = 0; r < ROWS; r++) level.grid[r * COLS + 8] = BOOK;
  const w = quiet(createWorld(level, [0, 1], [], 1));
  Object.assign(w.tanks[1]!, { x: 7.57, y: 7.5 });
  Object.assign(w.tanks[2]!, { x: 6.5, y: 7.4 });
  for (let i = 0; i < 600; i++) {
    stepWorld(w, [{ ...still(), mx: -1, my: Math.sin(i / 20) }, { ...still(), mx: 1, my: Math.cos(i / 31) }]);
    for (const t of w.tanks.slice(1)) expect(t.x + BODY).toBeLessThan(8.001);
  }
});

test('a mine that a shell sets off counts for whoever fired', () => {
  const w = quiet(createWorld(empty(), [0], [], 1));
  w.mines.push({ id: 1, owner: 0, x: 18.5, y: 1.5, t: 9, age: 2 });
  w.shells.push({ id: 2, owner: 100, x: 17.5, y: 1.5, vx: 5, vy: 0, left: 1, dart: false });
  run(w, 0.5);
  expect(w.kills).toContainEqual([0, 0]);
});
test('eight beetles start side by side, not in each other', () => {
  for (const n of [1, 8, 20]) {
    const tanks = createRun(1, 8, 100, n).world.tanks.filter((t) => t.seat >= 0);
    for (const a of tanks) for (const b of tanks) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(BODY * 2);
  }
});
test('somebody who does nothing, or has left, does not hold up the run', () => {
  const r = createRun(4, 3, 20, 6);
  r.seats[2]!.active = false;
  for (let i = 0; i < 60 * 300 && r.mission === 6 && r.phase !== 'over'; i++) { demo(r, 0); stepRun(r); r.events = []; }
  expect(r.mission > 6 || r.phase === 'over').toBe(true);
});

test('two who do nothing do not keep a third waiting who is out, whatever is left', () => {
  for (const n of [1, 3, 6]) {
    const r = createRun(4, 3, 20, n), tries = (): number => r.lost ?? 0;
    while (r.phase !== 'play') stepRun(r);
    r.world.tanks.find((t) => t.seat === 2)!.alive = false;
    for (let i = 0; i < 60 * 70 && !tries(); i++) { stepRun(r); r.events = []; }
    expect(tries(), `mission ${n}`).toBe(1);
  }
  // Somebody alone may take their time
  const r = createRun(4, 1, 20, 3);
  while (r.phase !== 'play') stepRun(r);
  r.world.tanks = r.world.tanks.filter((t) => t.seat >= 0 || t.kind === 'tack');
  for (let i = 0; i < 60 * 70; i++) stepRun(r);
  expect(r.lost ?? 0).toBe(0);
});

/** A mission with somebody at the desk who does not move at all */
function idle(n: number, seed: number, seconds: number): { shot: number; hit: number; banked: boolean; wasted: number; friends: number } {
  // The old plans: they have no posts, so somebody is always about
  const r = createRun(seed, 1, 100, n), seen = { shot: Infinity, hit: Infinity, banked: false, wasted: 0, friends: 0 };
  r.level = plan(n);
  r.world = createWorld(r.level, [0], [], r.rng);
  while (r.phase !== 'play') stepRun(r);
  r.events = [];
  for (let i = 0; i < seconds / TICK && r.phase === 'play'; i++) {
    stepRun(r);
    for (const [name, , , id] of r.events) {
      if (name === 'dead' && id >= 100) seen.hit = i * TICK;
      if (id < 0 || id >= 100) continue;
      if (name === 'shot') seen.shot = Math.min(seen.shot, i * TICK);
      if (name === 'bounce') seen.banked = true;
      if (name === 'puff') seen.wasted++;
      if (name === 'dead') seen.friends++;
    }
    r.events = [];
  }
  return seen;
}
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

test('the first enemy shoots over the wall or border at somebody who stands still', () => {
  const games = SEEDS.map((seed) => idle(1, seed, 20));
  for (const g of games) {
    expect(g.shot).toBeLessThan(4);
    expect(g.banked).toBe(true);
    expect(g.wasted).toBe(0);
  }
  expect(games.filter((g) => g.hit < 12).length).toBeGreaterThan(SEEDS.length * 0.8);
  // Gentle: the shell is slow, there is time to look and get away
  expect(Math.min(...games.map((g) => g.hit))).toBeGreaterThan(4);
});
test('enemies around the corner do not mow down their own', () => {
  for (const n of [3, 5, 8, 11, 12]) {
    const games = SEEDS.map((seed) => idle(n, seed, 30));
    expect(games.filter((g) => g.hit < 30).length, `mission ${n}`).toBeGreaterThan(SEEDS.length * 0.8);
    expect(games.filter((g) => g.friends).length, `mission ${n}`).toBeLessThan(SEEDS.length * 0.2);
  }
}, 30_000);
