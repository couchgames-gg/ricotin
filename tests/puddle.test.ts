import { describe, expect, it } from 'vitest';
import { ARENAS, arena } from '../core/arenas';
import { BOOK, COLS, EMPTY, INK, ROWS } from '../core/map';
import { area, puddleOutlines, UNDER, type Shore } from '../look/puddle';
import { puddles } from '../look/setting-table-geo';

/** A grid from rows: # ink, B a block, everything else is free. Placed with its top left tile at 2,2. */
function grid(...rows: string[]): string {
  const g = new Array<number>(COLS * ROWS).fill(EMPTY);
  rows.forEach((row, r) => [...row].forEach((ch, c) => { g[(r + 2) * COLS + c + 2] = ch === '#' ? INK : ch === 'B' ? BOOK : EMPTY; }));
  return g.join('');
}
function inside(shores: readonly Shore[], x: number, z: number): boolean {
  let hit = false;
  for (const line of shores)
    line.forEach((p, i) => {
      const q = line[(i + 1) % line.length]!;
      if (p.z > z !== q.z > z && x < p.x + ((z - p.z) / (q.z - p.z)) * (q.x - p.x)) hit = !hit;
    });
  return hit;
}
const covered = (g: string, x: number, z: number): boolean => puddleOutlines(g).some((p) => inside(p.shores, x, z));
/** Every free spot well inside or well outside of the ink agrees with the tiles */
function agrees(g: string): void {
  const ink = (x: number, z: number): boolean => Number(g[Math.floor(z) * COLS + Math.floor(x)]) === INK;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      // The middles of the four sides of every tile, 0.1 inwards of them
      for (const [x, z] of [[c + 0.5, r + 0.1], [c + 0.5, r + 0.9], [c + 0.1, r + 0.5], [c + 0.9, r + 0.5], [c + 0.5, r + 0.5]] as const) {
        if (g[r * COLS + c] === String(BOOK)) continue;
        expect([x, z, covered(g, x, z)]).toEqual([x, z, ink(x, z)]);
      }
}

describe('outline of the ink', () => {
  it('rounds one tile', () => {
    const g = grid('#'), [one, ...rest] = puddleOutlines(g);
    expect(rest).toHaveLength(0);
    expect(one!.shores).toHaveLength(1);
    expect(area(one!.shores[0]!)).toBeGreaterThan(0);
    expect(covered(g, 2.04, 2.04)).toBe(false);
    agrees(g);
  });
  it('joins a row to one puddle without gaps', () => {
    const g = grid('####');
    expect(puddleOutlines(g)).toHaveLength(1);
    for (let x = 2.3; x < 5.7; x += 0.05) expect(covered(g, x, 2.5)).toBe(true);
    agrees(g);
  });
  it('rounds the inner corner of an L', () => {
    const g = grid('#..', '#..', '###');
    expect(puddleOutlines(g)).toHaveLength(1);
    expect(puddleOutlines(g)[0]!.shores).toHaveLength(1);
    // Ink has run into the corner, but not far
    expect(covered(g, 3.05, 3.95)).toBe(true);
    expect(covered(g, 3.15, 3.85)).toBe(false);
    agrees(g);
  });
  it('leaves a hole for a block and reaches under it', () => {
    const g = grid('###', '#B#', '###'), [one] = puddleOutlines(g);
    expect(one!.shores).toHaveLength(2);
    expect(area(one!.shores[1]!)).toBeLessThan(0);
    expect(covered(g, 3.5, 3.5)).toBe(false);
    for (const [x, z] of [[3.02, 3.5], [3.98, 3.5], [3.5, 3.02], [3.5, 3.98], [3.05, 3.05]] as const) expect(covered(g, x, z)).toBe(true);
    agrees(g);
  });
  it('keeps two groups apart that only touch at a corner', () => {
    const g = grid('#.', '.#');
    expect(puddleOutlines(g)).toHaveLength(2);
    expect(covered(g, 3, 3)).toBe(false);
    agrees(g);
  });
  it('stays in one piece round a pinch', () => {
    const g = grid('###', '#.#', '##.'), [one, ...rest] = puddleOutlines(g);
    expect(rest).toHaveLength(0);
    // The free tiles touch at a corner, so one line goes round the outside and into the middle
    expect(one!.shores).toHaveLength(1);
    agrees(g);
  });
  it('runs under a wall next to it, also where the wall ends', () => {
    const g = grid('B..', '###');
    for (let x = 2.15; x < 3; x += 0.05) expect(covered(g, x, 3 - UNDER / 2)).toBe(true);
    agrees(g);
  });
  it('gives the same picture every time and stays cheap on every map', () => {
    for (let i = 0; i < ARENAS.length; i++) {
      const g = arena(i).grid.join(''), made = puddles(g);
      expect(made.build().getAttribute('position').array).toEqual(puddles(g).build().getAttribute('position').array);
      expect(made.triangles).toBeLessThan(6000);
      agrees(g);
    }
  });
});
