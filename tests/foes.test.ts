/** What came with the drawn maps: mines that lie there, posts, shield, rocketeer, supply tank, bosses, lives and improvements */
import { expect, test } from 'vitest';
import { parse } from '../core/campaign/index';
import { BIG, BODY, BOSSES, BOX, KINDS, MINE, POST, RUN, SMALL_MOST, TANKS, TICK, UPGRADES, type Difficulty, type KindId } from '../core/content';
import { AVERAGE, demo } from '../core/demo';
import { HIDDEN, WAITING, WARNING, takeFrame } from '../core/frame';
import type { Foe, Level } from '../core/levels';
import { COLS, EMPTY, ROWS, SUGAR } from '../core/map';
import { createRun, isOver, stepRun, type Run } from '../core/run';
import { pick, startSmall } from '../core/upgrades';
import { NOBODY, createWorld, still, stepWorld, type Tank, type World } from '../core/world';

const level = (foes: Foe[], mines: Level['mines'] = []): Level => ({ grid: new Array<number>(COLS * ROWS).fill(EMPTY), start: { x: 2.5, y: 7.5 }, starts: [6, 7, 8, 9].map((r) => ({ x: 2.5, y: r + 0.5 })), foes, mines });
const foe = (kind: KindId, x = 15.5, y = 7.5, post = false): Foe => ({ kind, x, y, ...(post && { post }) });
const world = (l: Level, seats = [0]): World => createWorld(l, seats, [], 7, seats.map(() => TANKS.sherman));
const run = (w: World, seconds: number): string[] => {
  const seen: string[] = [];
  for (let i = 0; i < seconds / TICK; i++) { stepWorld(w, w.tanks.map(still)); seen.push(...w.events.map((e) => e[0])); w.events = []; }
  return seen;
};
const me = (w: World): Tank => w.tanks.find((t) => t.seat === 0)!;
/** A shell of the player right before a tank, a: the side it comes from, against the front of the hull */
const hit = (w: World, t: Tank, a: number): void => {
  const to = t.hull + a, d = BODY * (t.size ?? 1) + 0.09;
  w.shells.push({ id: w.nextId++, owner: 100, x: t.x + Math.cos(to) * d, y: t.y + Math.sin(to) * d, vx: -Math.cos(to) * 5, vy: -Math.sin(to) * 5, left: 1, dart: false, born: w.time });
  stepWorld(w, w.tanks.map(still));
};
const blast = (w: World, t: Tank): void => { w.mines.push({ id: w.nextId++, owner: 100, x: t.x + 1.5, y: t.y, t: TICK / 2, age: 2 }); stepWorld(w, w.tanks.map(still)); };
/** Its gun is quiet, so that nobody is hit by chance */
const calm = (w: World): World => { for (const t of w.tanks) t.cool = 1e9; return w; };

test('a mine of the map lies there until it is shot or driven over', () => {
  const w = world(level([foe('tack')], [{ x: 8.5, y: 1.5 }]));
  me(w).y = 13.5;
  calm(w);
  run(w, MINE.fuse + 3);
  expect(w.mines).toHaveLength(1);
  Object.assign(me(w), { x: 8.1, y: 1.5 });
  expect(run(w, 1)).toContain('boom');
  expect(me(w).alive).toBe(false);
  const shot = calm(world(level([foe('tack')], [{ x: 8.5, y: 1.5 }])));
  shot.shells.push({ id: 1, owner: 100, x: 8, y: 1.5, vx: 5, vy: 0, left: 1, dart: false });
  expect(run(shot, 0.2)).toContain('boom');
});

test('one at its post waits until it sees somebody, or something goes off near it', () => {
  const w = world(level([foe('crank', 15.5, 7.5, true)]));
  expect(run(w, 5)).toEqual([]);
  expect(takeFrameOf(w)[6]! & WAITING).toBeTruthy();
  me(w).x = 15.5 - POST.sight + 0.5;
  expect(run(w, 0.2)).toContain('wake');
  expect(w.tanks[0]!.post).toBeUndefined();
  const heard = world(level([foe('crank', 15.5, 7.5, true)]));
  heard.mines.push({ id: 1, owner: 100, x: 15.5, y: 7.5 - POST.hear + 0.3, t: TICK, age: 1 });
  expect(run(heard, 0.2)).toContain('wake');
  const quiet = world(level([foe('crank', 15.5, 7.5, true)]));
  me(quiet).build!.quiet = 0.7;
  me(quiet).x = 15.5 - POST.sight + 0.5;
  expect(run(quiet, 0.5)).toEqual([]);
});
const takeFrameOf = (w: World) => takeFrame({ ...createRun(1, 1), world: w } as Run).tanks.find((t) => t[0] === 0)!;

test('a shield holds from the front, not from the side, and not a mine', () => {
  const front = calm(world(level([foe('shield')])));
  hit(front, front.tanks[0]!, 0);
  hit(front, front.tanks[0]!, 0.7);
  expect(front.tanks[0]!.alive).toBe(true);
  hit(front, front.tanks[0]!, 1.5);
  expect(front.tanks[0]!.alive).toBe(false);
  const mined = calm(world(level([foe('shield')])));
  blast(mined, mined.tanks[0]!);
  expect(mined.tanks[0]!.alive).toBe(false);
});

test('a rocketeer announces its rocket, and that takes the cubes away', () => {
  const l = level([foe('rocketeer', 12.5)]);
  for (const r of [5, 6, 7, 8, 9]) l.grid[r * COLS + 6] = SUGAR;
  const w = world(l);
  let announced = 0, warned = 0;
  for (let i = 0; i < 8 / TICK && !announced; i++) {
    stepWorld(w, [still()]);
    if (w.events.some((e) => e[0] === 'warn')) warned = w.time;
    if (w.events.some((e) => e[0] === 'rocket')) announced = w.time - warned;
    w.events = [];
  }
  expect(warned).toBeGreaterThan(1);
  expect(announced).toBeCloseTo(KINDS.rocketeer.wind, 1);
  run(w, 1.5);
  expect(w.grid.filter((c) => c === SUGAR).length).toBeLessThan(5);
});

const until = (r: Run, phase: Run['phase']): void => {
  for (let i = 0; i < 30 / TICK && r.phase !== phase; i++) stepRun(r);
  expect(r.phase).toBe(phase);
};
/** A run whose first mission is this one */
function runOf(l: Level, players = 1, difficulty: Difficulty = 'medium', mission = 1): Run {
  const r = createRun(3, players, 100, mission, undefined, { difficulty });
  r.level = l;
  const boxes = r.world.boxes;
  r.world = { ...createWorld(l, Array.from({ length: players }, (_, i) => i), [], 5, Array.from({ length: players }, () => TANKS.sherman)), ...(boxes && { boxes }) };
  until(r, 'play');
  r.events = [];
  return r;
}
test('a supply tank flees, drops a box, and the mission waits for whoever fetches it', () => {
  const r = runOf(level([foe('supply', 9.5)])), t = r.world.tanks[0]!;
  for (let i = 0; i < 3 / TICK; i++) stepRun(r);
  expect(r.events.some((e) => ['shot', 'dart'].includes(e[0]))).toBe(false);
  expect(Math.hypot(t.x - 2.5, t.y - 6.5)).toBeGreaterThan(8);
  hit(r.world, t, 0);
  stepRun(r);
  expect(takeFrame(r).boxes).toHaveLength(1);
  for (let i = 0; i < 2 / TICK; i++) stepRun(r);
  expect(r.phase).toBe('play');
  Object.assign(me(r.world), { x: t.x, y: t.y });
  stepRun(r);
  stepRun(r);
  expect([r.phase, r.lives]).toEqual(['clear', Math.min(RUN.most, RUN.alone + 1)]);
});
test('nobody has to fetch it, there are never more than so many lives, and none where lives do not count', () => {
  const late = runOf(level([foe('supply')]));
  hit(late.world, late.world.tanks[0]!, 0);
  for (let i = 0; i < (BOX.wait + 0.1) / TICK; i++) stepRun(late);
  expect([late.phase, late.lives]).toEqual(['clear', RUN.alone]);
  const full = runOf(level([foe('tack')]));
  full.lives = RUN.most;
  full.world.found = 1;
  stepRun(full);
  expect(full.lives).toBe(RUN.most);
  for (const d of ['easy', 'hardcore'] as const) {
    const r = runOf(level([foe('supply'), foe('tack')]), 1, d);
    hit(r.world, r.world.tanks[0]!, 0);
    expect(r.world.boxes).toBeUndefined();
  }
});

const rest = (w: World, seconds = 1.5): void => { me(w).guard = 1e9; run(w, seconds); };
test('the giant is open at the sides and back, keeps its wounds after a lost try and gets quicker', () => {
  const r = runOf(level([foe('giant')])), w = calm(r.world), t = w.tanks[0]!, most = t.hits!, arc = KINDS.giant.shield!;
  hit(w, t, 0);
  hit(w, t, arc - 0.05);
  expect(t.hits).toBe(most);
  hit(w, t, arc + 0.05);
  expect(t.hits).toBe(most - 1);
  // A moment of rest after every hit
  hit(w, t, Math.PI);
  expect(t.hits).toBe(most - 1);
  expect(takeFrame(r).bosses).toEqual([{ kind: 'giant', hits: most - 1, most }]);
  me(w).alive = false;
  stepRun(r);
  until(r, 'play');
  expect(r.world.tanks[0]!.hits).toBe(most - 1);
  const again = calm(r.world);
  for (let i = most - 1; i > 0; i--) { rest(again); hit(again, again.tanks[0]!, Math.PI); }
  stepRun(r);
  // It cost a life and brought one
  expect([r.phase, r.lives]).toEqual(['clear', Math.min(RUN.most, RUN.alone - 1 + RUN.boss)]);
});
test('a twin that is down is back after a while, unless the other one falls in time', () => {
  const w = calm(world(level([foe('twin'), foe('twin', 18.5, 3.5)]))), [a, b] = w.tanks as [Tank, Tank];
  const fell = (t: Tank): void => { for (let i = 0; i < 9 && !t.down && t.alive; i++) { hit(w, t, 0); rest(w, 1.1); } };
  fell(a);
  expect(a.alive && !!a.down).toBe(true);
  rest(w, BOSSES.twin.back);
  expect([a.down, a.hits]).toEqual([undefined, BOSSES.twin.hits]);
  fell(a);
  fell(b);
  expect([a.alive, b.alive]).toEqual([false, false]);
});
test('the fortress is closed until a mine beside it goes off', () => {
  const w = world(level([foe('fort')])), t = w.tanks[0]!, most = t.hits!;
  me(w).guard = 1e9;
  run(w, 6);
  expect(w.mines.some((m) => m.owner === NOBODY && Math.hypot(m.x - t.x, m.y - t.y) < MINE.blast + 0.4)).toBe(true);
  hit(w, t, 1);
  expect(t.hits).toBe(most);
  blast(w, t);
  expect(t.open).toBeGreaterThan(0);
  run(w, MINE.lasts + 0.1);
  hit(w, t, 1);
  expect(t.hits).toBe(most - 1);
  run(w, BOSSES.fort.open);
  expect(t.open).toBeFalsy();
});
test('the general calls escorts, and nobody goes on without him', () => {
  const w = calm(world(level([foe('general')]))), t = w.tanks[0]!, wait = KINDS.general.boss!.guard + 0.1;
  for (let i = 0; i < 9 && t.alive && w.tanks.length < 3; i++) { blast(w, t); rest(w, wait); }
  const escorts = w.tanks.filter((o) => o.seat < 0 && o !== t);
  expect(escorts).toHaveLength(BOSSES.general.calls);
  for (let i = 0; t.alive && i < 20; i++) { blast(w, t); rest(w, wait); }
  expect(w.tanks.filter((o) => o.seat < 0 && o.alive)).toEqual([]);
});

const ARENA = `
......................
......................
.....##....##....##...
......................
......................
.S.S....++....++......
......................
...................X..
......................
.S.S....++....++......
......................
......................
.....##....##....##...
......................
......................`;
test.each([[0, 'giant'], [1, 'twin'], [2, 'fort'], [3, 'general']] as const)('the boss of chapter %i, the %s, can be beaten, and its fight is announced and ends', (chapter, kind) => {
  const map = kind === 'twin' ? ARENA.replace('......................\n......................\n.....##....##....##...\n......................', '......................\n..................X...\n.....##....##....##...\n......................') : ARENA;
  let won = 0, warned = 0, late = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const r = runOf(parse({ map }, chapter, 2), 2);
    r.world.rng = seed * 7919;
    let i = 0;
    for (; i < 150 / TICK && r.phase === 'play'; i++) {
      for (const s of [0, 1]) demo(r, s, seed % 2 ? AVERAGE : undefined);
      stepRun(r);
      warned += r.events.filter((e) => e[0] === 'warn').length;
      const f = i % 30 ? null : takeFrame(r);
      if (f) expect(f.tanks.every((t) => t[6] <= HIDDEN + WAITING + WARNING)).toBe(true);
      for (const t of r.world.tanks) if (!Number.isFinite(t.x + t.y + t.hull + t.horn)) throw new Error('nowhere');
      r.events = [];
    }
    if ((r.phase as string) === 'clear') won++;
    if (r.phase === 'play') late++;
  }
  if (process.env.TABLE) console.log(kind, { won, late, warned });
  expect(warned).toBeGreaterThan(10);
  expect(won, `${kind} is never beaten`).toBeGreaterThan(0);
  expect(late, `${kind} goes on for ever`).toBeLessThan(6);
}, 60_000);

test('small improvements: three offers, each at most so many times in a run', () => {
  const r = createRun(1, 1);
  for (let i = 0; i < 14; i++) {
    r.pick = startSmall(r, [true]);
    r.phase = 'pick';
    if (r.pick.offers[0]!.length) expect(pick(r, 0, 0)).toBe(true);
  }
  for (const id of new Set(r.had![0])) expect(r.had![0]!.filter((h) => h === id).length).toBeLessThanOrEqual(SMALL_MOST);
});
test('after a boss there is one of two, the other one never comes again', () => {
  const r = createRun(1, 2, 100, 10);
  until(r, 'play');
  for (const t of r.world.tanks) if (t.seat < 0) t.alive = false;
  until(r, 'pick');
  expect(takeFrame(r).pick).toMatchObject({ offers: [BIG[0], BIG[0]], big: true });
  pick(r, 0, 1);
  pick(r, 1, 0);
  expect(r.builds!.map((b) => b!.second)).toEqual(['launcher', 'straight']);
  until(r, 'card');
  expect([r.mission, isOver(r), r.had]).toEqual([11, false, undefined]);
});
test('heavy shells blow the cubes away that they hit', () => {
  const l = level([foe('tack', 20.5, 13.5)]);
  l.grid[7 * COLS + 6] = SUGAR;
  const w = calm(world(l)), t = me(w);
  Object.assign(t, { x: 4.5, y: 7.5, horn: 0, cool: 0, build: UPGRADES.breaker.up(TANKS.sherman)! });
  stepWorld(w, [{ ...still(), fire: true }]);
  expect(run(w, 0.5)).toContain('crumble');
  expect([w.grid[7 * COLS + 6], w.shells.length]).toEqual([EMPTY, 0]);
});
