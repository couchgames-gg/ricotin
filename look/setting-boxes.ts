import { COLS, ROWS, SUGAR } from '../core/map';

export interface Box { c: number; r: number; w: number; h: number; what: number }
/** Puts tiles of the same kind together, so that five of them are one block. Stacks stay single. */
export function boxesOf(grid: string): Box[] {
  const used = new Set<number>(), out: Box[] = [];
  const is = (c: number, r: number, what: number) => c < COLS && r < ROWS && Number(grid[r * COLS + c]) === what && !used.has(r * COLS + c);
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const what = Number(grid[r * COLS + c]);
      if (!what || used.has(r * COLS + c)) continue;
      let w = 1, h = 1;
      if (what !== SUGAR) {
        while (is(c + w, r, what)) w++;
        const row = () => Array.from({ length: w }, (_, i) => is(c + i, r + h, what)).every(Boolean);
        while (row()) h++;
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) used.add((r + y) * COLS + c + x);
      out.push({ c, r, w, h, what });
    }
  return out;
}
