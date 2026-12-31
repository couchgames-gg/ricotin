/** Every map that is drawn in core/campaign/, checked one by one. What is wrong is in the message. */
import { expect, test } from 'vitest';
import { t as texts } from '../app/texts';
import { CHAPTER, CHAPTERS, drawn, drawnMissions, parse } from '../core/campaign/index';
import { KINDS, KIND_IDS, POST, TICK, kindOf, witsFor, type KindId } from '../core/content';
import { mission, type Level, type Spot } from '../core/levels';
import { COLS, EMPTY, ROWS, SUGAR, flow, lineBetween } from '../core/map';
import { watching } from '../core/foes';
import { createWorld, still, stepWorld } from '../core/world';

const all = drawnMissions();
const cell = (at: { x: number; y: number }): number => Math.floor(at.y) * COLS + Math.floor(at.x);
const doorsOpen = (l: Level): number[] => l.grid.map((c) => (c === SUGAR ? EMPTY : c));

test('the parser says what is wrong', () => {
  const lines = Array.from({ length: ROWS }, () => '.'.repeat(COLS)), text = (change: Record<number, string>): string => lines.map((l, i) => change[i] ?? l).join('\n');
  const starts = 'SSSS' + '.'.repeat(18);
  expect(parse({ map: text({ 1: starts, 5: '..Gso+~#X' + '.'.repeat(13) }), more: { three: 'c 18,3; T 12,10' } }, 1, 3)).toMatchObject({
    starts: [{ x: 0.5, y: 1.5 }, { x: 1.5 }, { x: 2.5 }, { x: 3.5 }], mines: [{ x: 4.5, y: 5.5 }],
    foes: [{ kind: 'stag', post: true, x: 2.5 }, { kind: 'stag', x: 3.5 }, { kind: 'twin' }, { kind: 'crank', x: 18.5, y: 3.5 }, { kind: 'tack', post: true, x: 12.5 }],
  });
  expect(() => parse({ map: lines.slice(1).join('\n') }, 0, 1)).toThrow('14 lines');
  expect(() => parse({ map: text({ 3: '...' }) }, 0, 1)).toThrow('line 3 has 3');
  expect(() => parse({ map: text({ 1: starts, 2: '?' + '.'.repeat(21) }) }, 0, 1)).toThrow('"?" in line 2');
  expect(() => parse({ map: text({}) }, 0, 1)).toThrow('0 starts');
  expect(() => parse({ map: text({ 1: starts }), more: { four: 'c 30,2' } }, 0, 4)).toThrow('no enemy');
});

test.each(all)('mission %i', (n) => {
  for (const players of [1, 2, 3, 4]) {
    const level = drawn(n, players)!, at = (x: { x: number; y: number }): string => `mission ${n} with ${players}, column ${Math.floor(x.x)} line ${Math.floor(x.y)}`;
    const ways = flow(doorsOpen(level), [level.start]), starts = level.starts!;
    expect(level.foes.length, `mission ${n}: nobody to fight`).toBeGreaterThan(0);
    const [a, b, c, d] = starts as [Spot, Spot, Spot, Spot], gap = (x: Spot, y: Spot): number => Math.hypot(x.x - y.x, x.y - y.y);
    for (const [x, y] of [[a, b], [c, d]] as const) {
      expect(gap(x, y), `${at(x)}: two of one camp are far apart`).toBeLessThan(3);
      expect(gap(x, y), `${at(x)}: two of one camp stand in each other's way`).toBeGreaterThan(1.8);
    }
    for (const x of [a, b]) for (const y of [c, d]) expect(gap(x, y), `${at(y)}: the camps are in the same place`).toBeGreaterThan(5);
    for (const s of starts) for (const f of level.foes) expect(lineBetween(level.grid, s, f), `${at(f)}: ${f.kind} has a free line to the start in column ${Math.floor(s.x)}, line ${Math.floor(s.y)}`).not.toBe('nothing');
    for (const f of level.foes) {
      expect(level.grid[cell(f)], `${at(f)}: ${f.kind} stands in something`).toBe(EMPTY);
      expect(ways[cell(f)], `${at(f)}: ${f.kind} cannot be reached, not even through cubes`).toBeGreaterThan(0);
      expect(level.mines?.some((m) => Math.hypot(m.x - f.x, m.y - f.y) < 1) ?? false, `${at(f)}: ${f.kind} stands on a mine`).toBe(false);
      for (const o of level.foes) if (o !== f) expect(Math.hypot(o.x - f.x, o.y - f.y), `${at(f)}: two enemies in one place`).toBeGreaterThanOrEqual(1);
    }
    for (const m of level.mines ?? []) for (const s of starts) expect(Math.hypot(m.x - s.x, m.y - s.y), `${at(m)}: a mine right beside a start`).toBeGreaterThan(2.6);
  }
});

/** Everybody stands still for two seconds, with different chance */
test.each(all)('nobody is hit in the first two seconds of mission %i', (n) => {
  for (const players of [1, 4])
    for (let seed = 1; seed <= 8; seed++) {
      const level = drawn(n, players)!, seats = Array.from({ length: players }, (_, i) => i), w = createWorld(level, seats, [], seed * 7919);
      w.wits = { ...witsFor(n, 'medium', players) };
      for (const t of w.tanks) if (t.post) expect(watching(w, t), `mission ${n}: ${t.kind} at its post in column ${Math.floor(t.x)}, line ${Math.floor(t.y)} sees a start from there (${POST.sight} tiles)`).toBe(true);
      for (let i = 0; i < 2 / TICK; i++) stepWorld(w, seats.map(still));
      expect(w.tanks.filter((t) => t.seat >= 0 && t.alive), `mission ${n}: an enemy that is awake hits a start`).toHaveLength(players);
    }
});

test.each(all.filter((n) => n % CHAPTER === 0))('the boss of mission %i has room', (n) => {
  const level = drawn(n, 1)!, bosses = level.foes.filter((f) => 'boss' in KINDS[f.kind]), grid = doorsOpen(level);
  expect(bosses.length, `mission ${n}: X is missing`).toBeGreaterThan(0);
  // Over the corners of the tiles: a boss is there if all four around it are free
  const free = (c: number, r: number): boolean => c > 0 && r > 0 && c < COLS && r < ROWS && [0, 1, COLS, COLS + 1].every((d) => grid[(r - 1) * COLS + c - 1 + d] === EMPTY);
  for (const b of bosses) {
    if (!kindOf(b.kind).speed) continue;
    const seen = new Set<string>(), todo = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([c, r]) => [Math.floor(b.x) + c!, Math.floor(b.y) + r!] as const).filter(([c, r]) => free(c, r));
    expect(todo.length, `mission ${n}: the boss stands too narrow`).toBeGreaterThan(0);
    for (let at = todo.pop(); at; at = todo.pop()) {
      const [c, r] = at;
      if (seen.has(`${c},${r}`)) continue;
      seen.add(`${c},${r}`);
      for (const [x, y] of [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]] as const) if (free(x, y)) todo.push([x, y]);
    }
    const close = [...seen].some((k) => { const [c, r] = k.split(',').map(Number); return Math.hypot(c! - level.start.x, r! - level.start.y) < 4; });
    expect(close, `mission ${n}: no way of two tiles leads the boss to the start`).toBe(true);
  }
});

test('no map is like another one, mirrored neither', () => {
  const grids = all.map((n) => drawn(n, 1)!.grid), same = (a: readonly number[], b: readonly number[], f: (c: number, r: number) => number): number => a.filter((v, i) => v !== b[f(i % COLS, Math.floor(i / COLS))]).length;
  grids.forEach((a, i) => grids.slice(i + 1).forEach((b, k) => {
    for (const [h, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const other = same(a, b, (c, r) => (v ? ROWS - 1 - r : r) * COLS + (h ? COLS - 1 - c : c));
      expect(other, `missions ${all[i]} and ${all[i + 1 + k]} are nearly the same`).toBeGreaterThan(25);
    }
  }));
});

test('every drawn mission has its title', () => {
  for (const n of all) expect(texts.missions[n - 1], `mission ${n}`).toBeTruthy();
  for (const c of CHAPTERS) expect(c.length).toBeLessThanOrEqual(CHAPTER);
});

test('after the last mission the maps come again, mirrored and with more and more enemies', () => {
  const foes = (n: number): number => { let sum = 0; for (let s = 1; s <= 30; s++) sum += mission(n, 1, { rng: s * 977 }).foes.length; return sum / 30; };
  expect(foes(60)).toBeGreaterThan(foes(41) + 2);
  for (let s = 1; s <= 40; s++) {
    const level = mission(45, 2, { rng: s }), ways = flow(doorsOpen(level), [level.start]);
    for (const f of level.foes) expect(ways[cell(f)]).toBeGreaterThan(0);
    for (const x of level.starts!) expect(level.grid[cell(x)]).toBe(EMPTY);
  }
});

test('every kind has its time', () => {
  const when = (kind: KindId): number[] => all.filter((n) => drawn(n, 4)!.foes.some((f) => f.kind === kind)), last = (kind: KindId): number => Math.max(...when(kind)), first = (kind: KindId): number => Math.min(...when(kind));
  expect(last('tack')).toBeLessThanOrEqual(5);
  expect(last('crank')).toBeLessThanOrEqual(12);
  expect(when('crank').filter((n) => n > 5).length).toBeLessThan(6);
  expect(last('crumb')).toBeLessThanOrEqual(18);
  for (const kind of ['flea', 'hornet', 'kite', 'toad', 'stag'] as const) expect(first(kind)).toBeGreaterThan(12);
  // From one chapter to the next there is something new
  for (const chapter of [1, 2]) expect(KIND_IDS.filter((k) => !(kindOf(k).boss) && Math.ceil(first(k) / CHAPTER) === chapter + 1).length).toBeGreaterThan(1);
});
test('no mission has the enemies of the one before', () => {
  const mix = (n: number): string => drawn(n, 1)!.foes.map((f) => f.kind).sort().join();
  for (const n of all.slice(1)) expect(mix(n), `mission ${n}`).not.toBe(mix(n - 1));
});
