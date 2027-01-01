import { expect, test } from 'vitest';
import { of } from '../app/texts';
import { ARENAS, TEAM_MOST, arena, type Arena } from '../core/arenas';
import { BATTLE_LIMITS } from '../core/battle';
import { BODY, SHELL } from '../core/content';
import { BOOK, COLS, INK, ROWS, flow, fly, stopsShell, stopsTank } from '../core/map';
import { muzzle, tank } from '../core/world';

const all = ARENAS.map((p, i) => [p.name, i] as const);
const MOST = BATTLE_LIMITS.seats[1];
/** So many tanks can be at a place when that many teams are there */
const room = (teams: number): number => Math.min(TEAM_MOST, MOST - teams + 1);
/** Every two places that are taken together, each pair once, with how many tanks can be there */
const against = (a: Arena): [string, string, number][] => {
  const out = new Map<string, [string, string, number]>();
  for (const teams of [2, 3, 4]) for (const set of a.sets[teams]!) for (const p of set) for (const q of set) if (p !== q && !out.has(p + q)) out.set(p + q, [p, q, room(teams)]);
  return [...out.values()];
};

test('there are 24 maps, each with a name of its own in both languages, and no two are alike', () => {
  expect(ARENAS).toHaveLength(24);
  for (const t of [of('de'), of('en')]) {
    expect(t.mapIds).toEqual(ARENAS.map((p) => p.name));
    expect(new Set(t.maps).size).toBe(ARENAS.length);
  }
  expect(new Set(all.map(([, i]) => arena(i).grid.join(''))).size).toBe(ARENAS.length);
});

test.each(all)('%s: is drawn whole, and is like itself mirrored or turned', (_, i) => {
  const rows = ARENAS[i]!.map.trim().split('\n'), { grid } = arena(i);
  expect(rows).toHaveLength(ROWS);
  for (const r of rows) expect(r).toMatch(new RegExp(`^[.#+~A-DGH]{${COLS}}$`));
  const same = (way: (c: number, r: number) => number): boolean => grid.every((g, n) => g === grid[way(n % COLS, Math.floor(n / COLS))]);
  expect(same((c, r) => (ROWS - 1 - r) * COLS + COLS - 1 - c) || same((c, r) => r * COLS + COLS - 1 - c)).toBe(true);
});

test.each(all)('%s: there is room for every team at every place, and for two teams it looks the same to both', (_, i) => {
  const { starts, sets, grid } = arena(i);
  for (const teams of [2, 3, 4]) {
    expect(sets[teams]!.length).toBeGreaterThan(0);
    for (const set of sets[teams]!) {
      expect(new Set(set).size).toBe(teams);
      for (const p of set) expect(starts[p]!.length, `${p} of ${teams}`).toBeGreaterThanOrEqual(room(teams));
      const spots = set.flatMap((p) => starts[p]!.slice(0, room(teams)).map(({ x, y }) => `${x},${y}`));
      expect(new Set(spots).size).toBe(spots.length);
    }
  }
  const way = ([p, q]: string[]): number => flow(grid, [starts[q!]![0]!])[Math.floor(starts[p!]![0]!.y) * COLS + Math.floor(starts[p!]![0]!.x)]!;
  for (const [p, q] of sets[2]!) expect(way([p!, q!])).toBe(way([q!, p!]));
  // Two teams do not always start at the same two places
  expect(sets[2]!.length).toBeGreaterThan(1);
});

test.each(all)('%s: everything can be reached without blowing anything up, and nowhere is there only one way out', (_, i) => {
  const { grid, starts } = arena(i), dist = flow(grid, [starts.A![0]!]), wrong: string[] = [];
  for (const p of Object.values(starts).flat()) {
    expect(stopsTank(grid, p.x, p.y)).toBe(false);
    expect(dist[Math.floor(p.y) * COLS + Math.floor(p.x)]).toBeGreaterThanOrEqual(0);
  }
  const drives = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < COLS && r < ROWS && grid[r * COLS + c] !== BOOK && grid[r * COLS + c] !== INK;
  grid.forEach((what, n) => {
    const c = n % COLS, r = Math.floor(n / COLS);
    if (!what && dist[n]! < 0) wrong.push(`shut in at ${c},${r}`);
    if (!what && [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([x, y]) => drives(c + x!, r + y!)).length < 2) wrong.push(`a dead end at ${c},${r}`);
  });
  expect(wrong).toEqual([]);
});

test.each(all)('%s: there is cover everywhere, and walls to shoot off', (_, i) => {
  const { grid } = arena(i), walls = grid.filter((g) => g === BOOK).length;
  expect(walls).toBeGreaterThanOrEqual(24);
  // From no place on the field one sees most of it
  let most = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (stopsTank(grid, c + 0.5, r + 0.5)) continue;
    const seen = new Set<number>();
    for (let k = 0; k < 120; k++) {
      const a = (k / 120) * Math.PI * 2;
      for (let d = 0.5; ; d += 0.5) {
        const x = c + 0.5 + Math.cos(a) * d, y = r + 0.5 + Math.sin(a) * d;
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS || stopsShell(grid, x, y)) break;
        seen.add(Math.floor(y) * COLS + Math.floor(x));
      }
    }
    most = Math.max(most, seen.size);
  }
  expect(most / grid.length).toBeLessThan(0.65);
});

test.each(all)('%s: nobody is hit from a start without a bounce', (_, i) => {
  const a = arena(i), { grid, starts } = a, hits: string[] = [];
  for (const [p, q, tanks] of against(a)) {
    const foes = starts[q]!.slice(0, tanks);
    for (const from of starts[p]!.slice(0, tanks))
      for (let k = 0; k < 720; k++) {
        const angle = (k / 720) * Math.PI * 2, at = muzzle(grid, tank(0, 0, null, from.x, from.y, angle), angle);
        if (!at) continue;
        const s = { ...at, vx: Math.cos(angle), vy: Math.sin(angle) };
        while (!fly(grid, s, 0.1, SHELL)) {
          const got = foes.find((f) => (f.x - s.x) ** 2 + (f.y - s.y) ** 2 < (BODY + SHELL) ** 2);
          if (got) { hits.push(`${p} ${from.x},${from.y} > ${q} ${got.x},${got.y}`); break; }
        }
      }
  }
  expect([...new Set(hits)]).toEqual([]);
}, 30_000);
