/** Twenty desks of our own, and how the missions after them are mixed. */
import { KIND_IDS, RUN, type KindId } from './content';
import { BOOK, COLS, EMPTY, INK, ROWS, SUGAR, flow, type Grid } from './map';
import { pick, range, type Dice } from './rng';

export interface Spot { x: number; y: number }
export interface Foe extends Spot { kind: KindId }
export interface Level { grid: Grid; start: Spot; foes: Foe[] }

/** Rectangles as "column,row,width,height", enemies as "kind column,row" */
interface Plan { books: string; sugar?: string; ink?: string; start: string; foes: string }
const PLANS: readonly Plan[] = [
  { books: '10,4,1,7', start: '3,7', foes: 'tack 18,7' },
  { books: '7,3,1,5;14,7,1,5', start: '2,11', foes: 'crank 18,3' },
  { books: '5,5,4,1;13,9,4,1', sugar: '10,6,2,3', start: '2,7', foes: 'tack 18,2;crank 18,11' },
  { books: '10,0,1,4;10,11,1,4', sugar: '10,5,1,5', start: '3,7', foes: 'crumb 17,7;tack 19,2' },
  { books: '4,3,3,1;15,11,3,1;4,11,3,1;15,3,3,1', ink: '10,6,2,3', start: '2,7', foes: 'crank 18,2;crank 18,12;tack 19,7' },
  { books: '8,2,1,4;8,9,1,4;14,5,1,5', start: '2,7', foes: 'needle 18,7;tack 18,2' },
  { books: '6,4,10,1;6,10,10,1', sugar: '10,5,2,5', start: '2,7', foes: 'needle 19,3;crank 19,11;crank 13,13' },
  { books: '5,7,5,1;12,7,5,1', ink: '10,2,2,3;10,10,2,3', start: '2,3', foes: 'trio 18,4;tack 18,11;crank 14,12' },
  { books: '4,4,1,7;17,4,1,7;8,7,6,1', sugar: '8,3,6,1;8,11,6,1', start: '2,7', foes: 'trio 19,7;crumb 15,2;crumb 15,12' },
  { books: '7,0,1,6;7,9,1,6;14,3,1,9', start: '2,7', foes: 'trio 18,7;needle 19,2;crank 18,12;tack 11,1' },
  { books: '6,3,1,9;11,3,6,1;11,11,6,1', start: '2,7', foes: 'prism 18,7;crank 14,7' },
  { books: '5,2,1,4;5,9,1,4;10,5,2,1;10,9,2,1;16,2,1,4;16,9,1,4', ink: '10,6,2,3', start: '2,7', foes: 'prism 19,2;prism 19,12;crumb 14,7' },
  { books: '10,6,2,3', sugar: '7,3,2,2;7,10,2,2;13,3,2,2;13,10,2,2', start: '2,7', foes: 'hornet 18,7;crank 18,2' },
  { books: '4,5,6,1;12,9,6,1;10,5,1,5', start: '2,12', foes: 'trio 18,3;trio 18,12;needle 14,2' },
  { books: '3,3,1,9;18,3,1,9;7,5,3,1;12,5,3,1;7,9,3,1;12,9,3,1', ink: '10,0,2,3;10,12,2,3', start: '1,7', foes: 'hornet 15,7;trio 20,3;prism 20,12' },
  { books: '7,2,1,5;14,8,1,5', sugar: '10,5,2,5', start: '2,11', foes: 'moth 18,4;crank 18,11' },
  { books: '5,0,1,5;5,10,1,5;10,3,1,9;15,0,1,5;15,10,1,5', start: '2,7', foes: 'prism 19,1;hornet 18,7;needle 19,13' },
  { books: '7,6,1,3;14,6,1,3', sugar: '10,6,2,3', ink: '7,3,8,1;7,11,8,1', start: '2,7', foes: 'hornet 18,7;moth 19,2;trio 19,12;crumb 16,9' },
  { books: '4,4,3,1;4,10,3,1;9,2,1,4;9,9,1,4;12,2,1,4;12,9,1,4;15,4,3,1;15,10,3,1', start: '2,7', foes: 'hornet 19,7;hornet 19,2;prism 19,12;moth 16,7' },
  { books: '6,3,2,2;6,10,2,2;14,3,2,2;14,10,2,2', sugar: '10,3,2,2;10,10,2,2', ink: '10,7,2,1', start: '2,7', foes: 'stag 18,7;trio 19,2;trio 19,12;moth 17,5' },
];

const spot = (s: string): Spot => { const [c, r] = s.split(',').map(Number); return { x: c! + 0.5, y: r! + 0.5 }; };
function build(p: Plan): Level {
  const grid: Grid = new Array<number>(COLS * ROWS).fill(EMPTY);
  for (const [what, list] of [[BOOK, p.books], [SUGAR, p.sugar], [INK, p.ink]] as const)
    for (const box of list?.split(';') ?? []) {
      const [c, r, w, h] = box.split(',').map(Number) as [number, number, number, number];
      for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) grid[y * COLS + x] = what;
    }
  return { grid, start: spot(p.start), foes: p.foes.split(';').map((f) => { const [kind, at] = f.split(' ') as [KindId, string]; return { kind, ...spot(at) }; }) };
}

/** Free places, the closest to the start first, none next to another */
export function places(grid: Grid, from: Spot, count: number, apart = 1.4): Spot[] {
  const dist = flow(grid, [from]), found: Spot[] = [from];
  const cells = dist.map((d, i) => ({ d, x: (i % COLS) + 0.5, y: Math.floor(i / COLS) + 0.5 })).filter((c) => c.d > 0).sort((a, b) => a.d - b.d);
  for (const { x, y } of cells) {
    if (found.length >= count) break;
    if (found.every((f) => Math.hypot(f.x - x, f.y - y) >= apart)) found.push({ x, y });
  }
  return found;
}

const far = (level: Level, dice: Dice, taken: readonly Spot[]): Spot | null => {
  // Reachable without blowing anything up, or a desk could end in a stalemate
  const dist = flow(level.grid, [level.start]);
  const free = dist.map((d, i) => ({ d, i, x: (i % COLS) + 0.5, y: Math.floor(i / COLS) + 0.5 }))
    .filter((c) => c.d > 0 && !level.grid[c.i] && Math.hypot(level.start.x - c.x, level.start.y - c.y) >= 10 && taken.every((t) => Math.hypot(t.x - c.x, t.y - c.y) >= 2));
  if (!free.length) return null;
  const { x, y } = pick(dice, free);
  return { x, y };
};

/** After the fixed missions: a known desk and a new mix, more and nastier the further it goes */
function mixed(n: number, dice: Dice): Level {
  const level = build(PLANS[Math.floor(range(dice, 2, PLANS.length))]!), t = (n - RUN.fixed) / (RUN.last - RUN.fixed);
  const count = Math.min(6, 4 + Math.floor(t * 2.5));
  level.foes = [];
  for (let i = 0; i < count; i++) {
    const at = far(level, dice, level.foes);
    if (at) level.foes.push({ kind: KIND_IDS[Math.min(KIND_IDS.length - 1, Math.floor(range(dice, 1 + t * 3, 6.5 + t * 2.5)))]!, ...at });
  }
  return level;
}

/** n starts at 1. More than two players meet more enemies. */
export function mission(n: number, players: number, dice: Dice): Level {
  const level = n <= PLANS.length ? build(PLANS[n - 1]!) : mixed(n, dice);
  const kinds = level.foes.map((f) => f.kind);
  for (let i = 0; i < Math.floor((players - 1) / 2); i++) {
    const at = far(level, dice, level.foes);
    if (at) level.foes.push({ kind: pick(dice, kinds), ...at });
  }
  return level;
}
