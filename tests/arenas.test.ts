import { expect, test } from 'vitest';
import { ARENAS, CORNERS, TEAM_MOST, arena } from '../core/arenas';
import { BODY, SHELL } from '../core/content';
import { COLS, ROWS, flow, fly, stopsTank } from '../core/map';
import { muzzle, tank } from '../core/world';

const all = ARENAS.map((p, i) => [p.name, i] as const);

test('there are at least ten maps with names of their own', () => {
  expect(ARENAS.length).toBeGreaterThanOrEqual(10);
  expect(new Set(ARENAS.map((p) => p.name)).size).toBe(ARENAS.length);
});

test.each(all)('%s: all four corners are alike', (_, i) => {
  const { grid, starts } = arena(i);
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      expect(grid[r * COLS + COLS - 1 - c]).toBe(grid[r * COLS + c]);
      expect(grid[(ROWS - 1 - r) * COLS + c]).toBe(grid[r * COLS + c]);
    }
  expect(starts).toHaveLength(CORNERS);
  starts.forEach((places, corner) => {
    expect(places).toHaveLength(TEAM_MOST);
    expect(places).toEqual(starts[0]!.map(({ x, y }) => ({ x: corner % 2 ? COLS - x : x, y: corner > 1 ? ROWS - y : y })));
  });
});

test.each(all)('%s: every start is reached without blowing anything up', (_, i) => {
  const { grid, starts } = arena(i), dist = flow(grid, [starts[0]![0]!]);
  for (const p of starts.flat()) {
    expect(stopsTank(grid, p.x, p.y)).toBe(false);
    expect(dist[Math.floor(p.y) * COLS + Math.floor(p.x)]).toBeGreaterThanOrEqual(0);
  }
});

// Every corner is the mirror of the first, so shooting from the first is enough
test.each(all)('%s: nobody is hit from a start without a bounce', (_, i) => {
  const { grid, starts } = arena(i), foes = starts.slice(1).flat(), hits: string[] = [];
  for (const from of starts[0]!)
    for (let k = 0; k < 900; k++) {
      const a = (k / 900) * Math.PI * 2, at = muzzle(grid, tank(0, 0, null, from.x, from.y, a), a);
      if (!at) continue;
      const s = { ...at, vx: Math.cos(a), vy: Math.sin(a) };
      while (!fly(grid, s, 0.1, SHELL)) {
        const got = foes.find((f) => (f.x - s.x) ** 2 + (f.y - s.y) ** 2 < (BODY + SHELL) ** 2);
        if (got) { hits.push(`${from.x},${from.y} > ${got.x},${got.y}`); break; }
      }
    }
  expect(hits).toEqual([]);
});
