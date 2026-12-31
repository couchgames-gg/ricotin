import { expect, test } from 'vitest';
import { RUN } from '../core/content';
import { mission, places } from '../core/levels';
import { EMPTY, SUGAR, flow, stopsTank, COLS } from '../core/map';

const all = Array.from({ length: RUN.last }, (_, i) => i + 1);
test.each([1, 2, 4, 8])('every mission can be played by %i', (players) => {
  for (const n of all) {
    const level = mission(n, players, { rng: n * 77 }), way = flow(level.grid.map((c) => (c === SUGAR ? EMPTY : c)), [level.start]);
    expect(level.foes.length, `mission ${n}`).toBeGreaterThan(0);
    expect(places(level.grid, level.start, players)).toHaveLength(players);
    for (const f of level.foes) {
      expect(stopsTank(level.grid, f.x, f.y), `mission ${n}: ${f.kind} stands in something`).toBe(false);
      expect(Math.hypot(f.x - level.start.x, f.y - level.start.y), `mission ${n}`).toBeGreaterThan(5);
      // No stalemate: everybody can be walked up to, through cubes as well
      expect(way[Math.floor(f.y) * COLS + Math.floor(f.x)], `mission ${n}: ${f.kind} is walled in`).toBeGreaterThan(0);
    }
    expect(way.filter((d) => d >= 0).length).toBeGreaterThan(40);
  }
});
