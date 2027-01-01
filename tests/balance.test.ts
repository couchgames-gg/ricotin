/** Every mission is played many times by core/demo.ts. TABLE=1 prints what happens, SEEDS sets how often. */
import { expect, test } from 'vitest';
import { BODY, MINE, RUN, TICK } from '../core/content';
import { demo } from '../core/demo';
import { createRun, stepRun } from '../core/run';
import { grow, play as tries } from '../tools/campaign/play';

const TABLE = !!process.env.TABLE, SEEDS = Number(process.env.SEEDS ?? (TABLE ? 30 : 6)), LIMIT = 120;
const MISSIONS = process.env.ONLY?.split(',').map(Number) ?? [...Array.from({ length: 20 }, (_, i) => i + 1), 25, 40, 60, 80, 99];

interface Tally {
  games: number; won: number; late: number; seconds: number;
  /** How players went */
  foe: number; own: number; mine: number; friend: number;
  /** Enemies: by their own hand, by another enemy */
  self: number; kin: number;
  /** Enemies that never fired although they had a long time, and that hardly moved */
  mute: number; stuck: number; wall: number; shots: number; early: number; walkers: number; foes: number;
}
const empty = (): Tally => ({ games: 0, won: 0, late: 0, seconds: 0, foe: 0, own: 0, mine: 0, friend: 0, self: 0, kin: 0, mute: 0, stuck: 0, wall: 0, shots: 0, early: 0, walkers: 0, foes: 0 });

/** One mission with one life, and with the tank that one has built by then */
function play(n: number, players: number, seed: number, out: Tally): void {
  const r = createRun(seed * 7919 + n, players, 100, n);
  if (n > 1) grow(r, n);
  while (r.phase !== 'play') stepRun(r);
  r.events = [];
  const fired = new Set<number>(), moved = new Map<number, { x: number; y: number; still: number; most: number }>(), born = new Map<number, number>();
  let shells = r.world.shells.slice(), i = 0;
  for (; i < LIMIT / TICK && r.phase === 'play'; i++) {
    // Early missions begin the same every time and it plays without chance: each game a little later, or all of them are the same one
    if (i >= seed * 4) for (let s = 0; s < players; s++) demo(r, s);
    const w = r.world;
    stepRun(r);
    for (const s of w.shells) if (!born.has(s.id)) born.set(s.id, w.time);
    for (const [name, , , id] of r.events) {
      if ((name === 'shot' || name === 'dart') && id < 100) { fired.add(id); out.shots++; if (w.time < 1) out.early++; }
      if (name === 'puff' && id >= 0 && id < 100) {
        const gone = shells.find((s) => s.owner === id && !w.shells.some((o) => o.id === s.id));
        if (gone && w.time - (born.get(gone.id) ?? 0) < 0.35) out.wall++;
      }
      if (name !== 'dead') continue;
      const t = w.tanks.find((o) => o.id === id)!;
      const blast = w.blasts.find((b) => Math.hypot(t.x - b.x, t.y - b.y) < MINE.blast + BODY);
      const shell = shells.filter((s) => !w.shells.some((o) => o.id === s.id)).sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))[0];
      const near = shell && Math.hypot(shell.x - t.x, shell.y - t.y) < 1.2;
      const by = blast ? blast.owner : near ? shell.owner : id;
      if (t.seat >= 0) {
        if (blast) out.mine++;
        if (!blast && by === id) out.own++;
        if (!blast && by < 100 && by !== id) out.foe++;
        if (!blast && by >= 100 && by !== id) out.friend++;
      } else if (by < 100) {
        if (by === id) out.self++;
        if (by !== id) out.kin++;
      }
    }
    r.events = [];
    shells = w.shells.map((s) => ({ ...s }));
    for (const t of w.tanks) {
      if (t.seat >= 0 || !t.alive) continue;
      const m = moved.get(t.id) ?? { x: t.x, y: t.y, still: 0, most: 0 };
      moved.set(t.id, m);
      if (Math.hypot(t.x - m.x, t.y - m.y) > 0.7) { m.x = t.x; m.y = t.y; m.still = 0; continue; }
      m.still += TICK;
      m.most = Math.max(m.most, m.still);
    }
  }
  out.games++;
  out.seconds += i * TICK;
  const end = r.phase as string;
  if (end === 'clear') out.won++;
  if (end === 'play') out.late++;
  for (const f of r.world.tanks) {
    if (f.seat >= 0) continue;
    out.foes++;
    if (!fired.has(f.id) && i * TICK > 15 && f.alive) out.mute++;
    if (f.kind === 'tack' || f.kind === 'prism') continue;
    out.walkers++;
    if ((moved.get(f.id)?.most ?? 0) > 8) out.stuck++;
  }
}

const rows = new Map<string, Tally>();
const tally = (n: number, players: number): Tally => {
  const key = `${n}/${players}`, known = rows.get(key);
  if (known) return known;
  const t = empty();
  for (let seed = 1; seed <= SEEDS; seed++) play(n, players, seed, t);
  rows.set(key, t);
  return t;
};
const rate = (n: number, players: number): number => tally(n, players).won / SEEDS;
const mean = (list: readonly number[], players: number): number => list.reduce((a, n) => a + rate(n, players), 0) / list.length;

test.each([1, 2])('the curve rises and nothing is impossible, %i at the desk', (players) => {
  for (const n of MISSIONS) tally(n, players);
  if (TABLE) {
    const pc = (a: number, b: number): string => (b ? Math.round((100 * a) / b) : 0).toString().padStart(3);
    console.log([`${players} player(s), ${SEEDS} seeds: clear% time late% | deaths per game: foe own mine friend | enemy self kin% | mute% stuck% wallshot% early`,
      ...MISSIONS.map((n) => {
        const t = tally(n, players), per = (v: number): string => (v / t.games).toFixed(2);
        return `${String(n).padStart(3)}  ${pc(t.won, t.games)}% ${(t.seconds / t.games).toFixed(0).padStart(4)}s ${pc(t.late, t.games)} | ${per(t.foe)} ${per(t.own)} ${per(t.mine)} ${per(t.friend)} | ${pc(t.self, t.foes)} ${pc(t.kin, t.foes)} | ${pc(t.mute, t.foes)} ${pc(t.stuck, t.walkers)} ${pc(t.wall, t.shots)} ${t.early}`;
      })].join('\n'));
  }
  // Loose bounds: the demo player is no person, the table above is what to read
  // After the last one drawn nobody has to get on any more. Before that the perfect stand-in gets through nearly all of it, and nothing hangs
  const made = MISSIONS.filter((n) => n <= RUN.fixed);
  expect(made.filter((n) => rate(n, players) > 0).length, 'too many missions are impossible').toBeGreaterThanOrEqual(made.length - 1);
  for (const n of MISSIONS) {
    const t = tally(n, players);
    expect(t.late, `mission ${n} does not end`).toBeLessThanOrEqual(SEEDS * 0.1);
  }
  if (process.env.ONLY) return;
  for (const n of [1, 2, 3]) expect(rate(n, players), `mission ${n}`).toBeGreaterThanOrEqual(0.8);
  // Two of them win nearly all of these, and then one lost game more or less says nothing
  expect(mean([1, 2, 3, 4, 5], players)).toBeGreaterThan(mean([13, 14, 15, 17], players) - 0.1);
  expect(mean([13, 14, 15, 17], players)).toBeGreaterThan(mean([60, 80, 99], players));
  // A boss is meant to be won about twice in five tries
  expect(rate(20, players)).toBeGreaterThan(0);
}, 600_000);

test.each([1, 4])('every boss can be beaten with what one has by then, %i at the desk', (players) => {
  // About 50, 42, 37 and 32 of a hundred are meant to be won, `npm run campaign -- --only 10,20,30,40 --grown` says it with many more tries
  const many = 24;
  for (const n of [10, 20, 30, 40]) {
    let won = 0;
    for (let seed = 1; seed <= many; seed++) if (tries(seed, players, n, n, true, 'medium', 'crew', true).tries[0]!.won) won++;
    expect(won / many, `the boss of mission ${n}`).toBeGreaterThanOrEqual(0.15);
  }
}, 300_000);

test('a step with four at the desk is far below a millisecond', () => {
  const r = createRun(1, 4, 100, 20);
  const spent: number[] = [];
  let steps = 0;
  while (r.phase !== 'play') stepRun(r);
  for (; steps < 1200 && r.phase === 'play'; steps++) {
    for (let s = 0; s < 4; s++) demo(r, s);
    const from = performance.now();
    stepRun(r);
    // The first ones are slow until the engine has seen them often enough
    if (steps >= 200) spent.push(performance.now() - from);
    r.events = [];
  }
  expect(steps).toBeGreaterThan(400);
  // The one in the middle: whatever else the machine does shows in single steps
  expect(spent.sort((a, b) => a - b)[spent.length >> 1]).toBeLessThan(0.5);
});
