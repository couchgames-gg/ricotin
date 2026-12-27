/**
 * The maps of battles. Only the top left quarter is written down and mirrored both ways, so all four corners are the same.
 * Rectangles as "column,row,width,height" within columns 0 to 10 and rows 0 to 7.
 */
import { places, type Spot } from './levels';
import { BOOK, COLS, EMPTY, INK, ROWS, SUGAR, type Grid } from './map';

interface Plan { name: string; books: string; sugar?: string; ink?: string }
export const ARENAS: readonly Plan[] = [
  { name: 'Crossroads', books: '7,0,1,4;0,5,4,1;9,6,2,2;5,3,1,2' },
  { name: 'Four yards', books: '6,0,1,5;0,5,5,1;9,4,2,1;8,7,1,1;10,7,1,1' },
  { name: 'Hedgerows', books: '6,0,1,4;0,5,6,1;9,2,1,4;10,7,1,1;9,6,1,1' },
  { name: 'Mill pond', books: '6,0,1,4;0,5,4,1;6,4,1,1;10,7,1,1', ink: '8,5,2,3;10,5,1,2', sugar: '8,3,3,1;6,6,1,2' },
  { name: 'Market', books: '5,0,2,3;0,5,3,2;8,5,2,2', sugar: '5,3,2,1;3,5,1,2;10,0,1,3' },
  { name: 'Bridgehead', books: '7,0,1,5;0,6,6,1;10,5,1,3', ink: '10,0,1,3', sugar: '5,4,1,1' },
  { name: 'Orchard', books: '5,1,1,2;7,3,1,2;3,4,2,1;9,0,1,2;1,6,2,1;9,6,1,2', sugar: '5,0,1,1;0,4,1,1;5,4,1,1' },
  { name: 'Spokes', books: '5,0,1,3;0,4,3,1;5,4,2,1;8,5,1,3;9,2,2,1;10,3,1,1;3,6,2,1' },
  { name: 'Lanes', books: '6,0,1,3;6,5,1,3;0,5,4,1;9,2,1,4;10,7,1,1', sugar: '6,3,1,1' },
  { name: 'Citadel', books: '8,4,3,1;8,5,1,2;6,0,1,3;0,5,4,1', sugar: '6,3,1,1;4,5,1,1' },
  { name: 'Sandbanks', books: '8,0,1,3;0,6,4,1;6,4,3,1;10,3,1,1', sugar: '6,0,1,2;5,5,1,1;10,6,1,2', ink: '9,4,2,1' },
  { name: 'Ramparts', books: '5,0,1,4;0,5,5,1;9,3,1,5;8,3,1,1' },
];

export const CORNERS = 4;
/** The most that one team can be */
export const TEAM_MOST = 7;
export interface Arena { name: string; grid: Grid; /** By corner: top left, top right, bottom left, bottom right */ starts: Spot[][] }

export function arena(index: number): Arena {
  const plan = ARENAS[index]!, grid: Grid = new Array<number>(COLS * ROWS).fill(EMPTY);
  for (const [what, list] of [[BOOK, plan.books], [SUGAR, plan.sugar], [INK, plan.ink]] as const)
    for (const box of list?.split(';') ?? []) {
      const [c, r, w, h] = box.split(',').map(Number) as [number, number, number, number];
      for (let y = r; y < r + h; y++)
        for (let x = c; x < c + w; x++)
          for (const col of [x, COLS - 1 - x]) for (const row of [y, ROWS - 1 - y]) grid[row * COLS + col] = what;
    }
  const corner = places(grid, { x: 1.5, y: 1.5 }, TEAM_MOST, 1.2);
  const starts = Array.from({ length: CORNERS }, (_, i) => corner.map(({ x, y }) => ({ x: i % 2 ? COLS - x : x, y: i > 1 ? ROWS - y : y })));
  return { name: plan.name, grid, starts };
}
