/** The missions: drawn ones out of campaign/, the twenty old plans where nothing is drawn yet, and what comes after the last one. */
import { CHAPTER, drawn, drawnMissions } from './campaign/index';
import { ENDLESS_RUN, KINDS, LATE, MIXED, RUN, type KindId } from './content';
import { BOOK, COLS, EMPTY, INK, ROWS, SUGAR, flow, lineBetween, type Grid } from './map';
import { pick, range, type Dice } from './rng';

export interface Spot { x: number; y: number }
/** post: it waits until it sees somebody */
export interface Foe extends Spot { kind: KindId; post?: boolean }
/** starts: a place for each of four, two camps of two on the drawn maps, missing in the old plans, where places() finds them. mines: those that lie there from the start. */
export interface Level { grid: Grid; start: Spot; foes: Foe[]; starts?: Spot[]; mines?: Spot[] }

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

/** One of the plans of the first campaign, for tests: n starts at 1 */
export const plan = (n: number): Level => build(PLANS[n - 1]!);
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
    .filter((c) => c.d > 0 && !level.grid[c.i] && Math.hypot(level.start.x - c.x, level.start.y - c.y) >= 10 && taken.every((t) => Math.hypot(t.x - c.x, t.y - c.y) >= 2)
      // Nobody is shot at before they have moved
      && (level.starts ?? []).every((t) => Math.hypot(t.x - c.x, t.y - c.y) >= 8 && lineBetween(level.grid, t, c) !== 'nothing') && !level.mines?.some((m) => Math.hypot(m.x - c.x, m.y - c.y) < 1));
  if (!free.length) return null;
  const { x, y } = pick(dice, free);
  return { x, y };
};

/** For a mission that is not drawn yet: an old desk and a new mix, more and nastier the further it goes */
function mixed(n: number, dice: Dice): Level {
  const level = build(PLANS[Math.floor(range(dice, 2, PLANS.length))]!), t = (n - PLANS.length) / (RUN.last - PLANS.length);
  const count = Math.min(6, 4 + Math.floor(t * 2.5));
  level.foes = [];
  for (let i = 0; i < count; i++) {
    const at = far(level, dice, level.foes);
    if (at) level.foes.push({ kind: MIXED[Math.min(MIXED.length - 1, Math.floor(range(dice, 1 + t * 3, 6.5 + t * 2.5)))]!, ...at });
  }
  return level;
}

/** After the last mission that is drawn: a map of the later chapters without a boss, mirrored, with others at the places of its enemies and more of them */
function again(n: number, players: number, dice: Dice): Level | null {
  const maps = drawnMissions().filter((m) => m > CHAPTER && m % CHAPTER);
  if (!maps.length) return null;
  const level = drawn(pick(dice, maps), players)!, on = n - RUN.fixed;
  if (range(dice, 0, 1) < 0.5) flip(level, true);
  if (range(dice, 0, 1) < 0.5) flip(level, false);
  const mildest = Math.min(LATE.length - 3, on * ENDLESS_RUN.per), kind = (): KindId => LATE[Math.floor(range(dice, mildest, LATE.length))]!;
  for (const f of level.foes) if (f.kind !== 'supply') f.kind = kind();
  const least = ENDLESS_RUN.foes[Math.min(players, ENDLESS_RUN.foes.length) - 1]! + Math.floor(on / ENDLESS_RUN.more);
  for (let left = Math.min(ENDLESS_RUN.most, least) - level.foes.length; left > 0; left--) {
    const at = far(level, dice, level.foes);
    if (at) level.foes.push({ kind: kind(), post: true, ...at });
  }
  return level;
}
/** Left and right or top and bottom change places */
function flip(level: Level, sides: boolean): void {
  const grid = level.grid.slice();
  for (let i = 0; i < grid.length; i++) {
    const c = i % COLS, r = Math.floor(i / COLS);
    level.grid[sides ? r * COLS + COLS - 1 - c : (ROWS - 1 - r) * COLS + c] = grid[i]!;
  }
  // start is one of starts
  for (const at of new Set<Spot>([level.start, ...(level.starts ?? []), ...level.foes, ...(level.mines ?? [])])) {
    if (sides) at.x = COLS - at.x;
    else at.y = ROWS - at.y;
  }
}

/** n starts at 1. More than two players meet more enemies. */
export function mission(n: number, players: number, dice: Dice): Level {
  const own = n > RUN.fixed ? again(n, players, dice) : drawn(n, players);
  if (own) return own;
  const level = n <= PLANS.length ? build(PLANS[n - 1]!) : mixed(n, dice);
  const kinds = level.foes.map((f) => f.kind);
  for (let i = 0; i < Math.floor((players - 1) / 2); i++) {
    const at = far(level, dice, level.foes);
    if (at) level.foes.push({ kind: pick(dice, kinds), ...at });
  }
  return level;
}
export const hasBoss = (level: Level): boolean => level.foes.some((f) => 'boss' in KINDS[f.kind]);
