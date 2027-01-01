/**
 * Which country the paper map on the table shows: every mission and every map of a battle has its own. Only numbers, setting-table-map.ts
 * draws them. All of it comes from the number of the mission or the name of the map and from what never changes on it, walls and ink,
 * so everybody sees the same one, whenever they come in.
 *
 * A chapter is a region. What is drawn fits what stands there: roads take the passages, a lake lies where the ink is and the river runs
 * through it, houses stand around the blocks, the hills rise below them.
 */
import { ARENAS, arena } from '../core/arenas';
import { drawn } from '../core/campaign/index';
import type { Frame } from '../core/frame';
import { BOOK, COLS, INK, ROWS } from '../core/map';
import { regionOf, type Region } from './plain';
import { fbm, hash, noise, smooth } from './setting-util';

export type Way = readonly (readonly [x: number, y: number])[];
/** A rectangle with its middle at x, y, turned. tone: 0 to 1, which of the colours it has */
export interface Lot { x: number; y: number; w: number; h: number; turn: number; tone: number }
export interface Land {
  key: string;
  region: Region;
  seed: number;
  /** How high the land is, in lines of height */
  high: (x: number, y: number) => number;
  /** Rivers and brooks, the main one first */
  water: { way: Way; width: number }[];
  /** Tiles with ink: there is a lake */
  lake: readonly number[];
  /** A closed line around the sea, or nothing */
  sea: Way | null;
  roads: Way[];
  paths: Way[];
  rail: Way | null;
  woods: { x: number; y: number; r: number }[];
  houses: Lot[];
  /** Fields of farmers, or the blocks of a city */
  lots: Lot[];
  /** Places with their height written next to them */
  peaks: { x: number; y: number; high: number }[];
}

/** By map of a battle: where a place with such a name lies */
const ARENA_REGION: Record<string, Region> = {
  Crossroads: 'farm', 'Four yards': 'coast', Hedgerows: 'farm', 'Mill pond': 'river', Market: 'coast', Bridgehead: 'river', Orchard: 'farm', Spokes: 'coast',
  Lanes: 'coast', Citadel: 'winter', Sandbanks: 'river', Ramparts: 'winter', Pinwheel: 'farm', River: 'river', Serpentine: 'winter', 'Edge of town': 'farm',
  Colonnade: 'coast', Strongroom: 'winter', Staircase: 'winter', Lakes: 'river', Zipper: 'winter', Billiards: 'farm', 'Timber yard': 'river', 'Two halls': 'coast',
};

const SIZE = COLS * ROWS;
const at = (x: number, y: number): number => Math.floor(y) * COLS + Math.floor(x);
const inside = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < COLS && r < ROWS;

/** Which map a frame asks for. null: the one that lies there stays, as on the empty table of the last lap. */
export function landKey(f: Pick<Frame, 'phase' | 'mission' | 'battle'>): string | null {
  if (f.battle) return f.battle.map;
  return f.phase === 'finale' || f.mission < 1 ? null : String(f.mission);
}
/** What stands on a map for as long as it is played. Beyond the drawn missions only the frame knows it. */
function ground(key: string, grid?: string): readonly number[] | null {
  const n = ARENAS.findIndex((a) => a.name === key);
  if (n >= 0) return arena(n).grid;
  return drawn(Number(key), 1)?.grid ?? (grid ? Array.from(grid, Number) : null);
}
/** grid: as in a frame, needed beyond the drawn missions. null without it. */
export function landOf(key: string, grid?: string): Land | null {
  const tiles = ground(key, grid);
  if (!tiles) return null;
  const arenaAt = ARENAS.findIndex((a) => a.name === key), seed = arenaAt < 0 ? Number(key) : 1000 + arenaAt;
  const region = ARENA_REGION[key] ?? regionOf(seed);
  // Cubes do not count: they can be gone when somebody comes in
  return survey(key, region, seed, tiles.map((t) => (t === BOOK || t === INK ? t : 0)));
}

/** How much of `what` is around each corner of the tiles, 0 to 1, soft */
function near(tiles: readonly number[], what: number): (x: number, y: number) => number {
  const wide = COLS + 1, sum = new Float32Array(wide * (ROWS + 1));
  for (let r = 0; r <= ROWS; r++)
    for (let c = 0; c <= COLS; c++) {
      let all = 0, have = 0;
      for (let y = r - 2; y < r + 2; y++) for (let x = c - 2; x < c + 2; x++) {
        const k = (x === c - 2 || x === c + 1 ? 1 : 3) * (y === r - 2 || y === r + 1 ? 1 : 3);
        all += k;
        if (inside(x, y) && tiles[y * COLS + x] === what) have += k;
      }
      sum[r * wide + c] = have / all;
    }
  return (x, y) => {
    const c = Math.max(0, Math.min(COLS - 1, Math.floor(x))), r = Math.max(0, Math.min(ROWS - 1, Math.floor(y))), u = smooth(0, 1, x - c), v = smooth(0, 1, y - r);
    const top = sum[r * wide + c]! * (1 - u) + sum[r * wide + c + 1]! * u, low = sum[(r + 1) * wide + c]! * (1 - u) + sum[(r + 1) * wide + c + 1]! * u;
    return top * (1 - v) + low * v;
  };
}

/** The cheapest way over the tiles, as places in the grid */
function route(from: number, to: number, cost: (i: number) => number): number[] {
  const best = new Float32Array(SIZE).fill(Infinity), back = new Int16Array(SIZE).fill(-1), done = new Uint8Array(SIZE);
  best[from] = 0;
  for (;;) {
    let i = -1;
    for (let k = 0; k < SIZE; k++) if (!done[k] && best[k]! < Infinity && (i < 0 || best[k]! < best[i]!)) i = k;
    if (i < 0 || i === to) break;
    done[i] = 1;
    const c = i % COLS, r = Math.floor(i / COLS);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || !inside(c + dx, r + dy)) continue;
      const k = (r + dy) * COLS + c + dx, slant = dx !== 0 && dy !== 0;
      // Not across the corner of something
      const price = slant ? 1.42 * Math.max(cost(k), cost(r * COLS + c + dx), cost((r + dy) * COLS + c)) : cost(k);
      if (best[i]! + price >= best[k]!) continue;
      best[k] = best[i]! + price;
      back[k] = i;
    }
  }
  const way: number[] = [];
  for (let i = to; i >= 0; i = back[i]!) way.push(i);
  return way.reverse();
}
/** Tiles as a soft line, which runs off the sheet where it begins or ends at an edge */
function soften(tiles: readonly number[], sway: (x: number, y: number) => readonly [number, number]): Way {
  let way = tiles.map((i): [number, number] => { const x = (i % COLS) + 0.5, y = Math.floor(i / COLS) + 0.5, [dx, dy] = sway(x, y); return [x + dx, y + dy]; });
  const off = (i: number): [number, number][] => {
    const [x, y] = way[i < 0 ? way.length - 1 : 0]!, tile = tiles[i < 0 ? tiles.length - 1 : 0]!, c = tile % COLS, r = Math.floor(tile / COLS);
    const ways = ([[c === 0, -0.4, y], [c === COLS - 1, COLS + 0.4, y], [r === 0, x, -0.4], [r === ROWS - 1, x, ROWS + 0.4]] as const).filter(([at]) => at);
    return ways[0] ? [[ways[0][1], ways[0][2]]] : [];
  };
  way = [...off(0), ...way, ...off(-1)];
  for (let pass = 0; pass < 2; pass++) way = way.map((p, i) => { const a = way[i - 1], b = way[i + 1]; return a && b ? [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4] : p; });
  return way.filter((_, i) => i % 2 === 0 || i === way.length - 1);
}

/** Cuts a turned rectangle over the whole land into lots, each between least and twice that */
function parcels(seed: number, least: number, gap: number): Lot[] {
  const out: Lot[] = [], turn = (hash(seed, 41) - 0.5) * 0.5, cos = Math.cos(turn), sin = Math.sin(turn);
  let n = 0;
  const cut = (x0: number, y0: number, x1: number, y1: number): void => {
    const w = x1 - x0, h = y1 - y0, long = Math.max(w, h), k = ++n;
    if (long > least * 1.9 || (long > least * 1.35 && hash(seed, k, 42) < 0.5)) {
      const t = 0.36 + hash(seed, k, 43) * 0.28;
      if (w > h) { cut(x0, y0, x0 + w * t, y1); cut(x0 + w * t, y0, x1, y1); return; }
      cut(x0, y0, x1, y0 + h * t); cut(x0, y0 + h * t, x1, y1);
      return;
    }
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2;
    out.push({ x: COLS / 2 + x * cos - y * sin, y: ROWS / 2 + x * sin + y * cos, w: w - gap, h: h - gap, turn, tone: hash(seed, k, 44) });
  };
  cut(-COLS * 0.66, -ROWS * 0.8, COLS * 0.66, ROWS * 0.8);
  return out.filter((l) => l.x > -2 && l.y > -2 && l.x < COLS + 2 && l.y < ROWS + 2);
}

/** What makes the regions different. hills, rise: how high the land is by itself, and below the blocks; villages: how many blocks have houses around them */
const MAKE: Record<Region, { hills: number; rise: number; river: number; woods: number; villages: number; roads: number; rail: number; peaks: number }> = {
  farm: { hills: 9, rise: 3, river: 0.14, woods: 4, villages: 3, roads: 2, rail: 0.5, peaks: 2 },
  river: { hills: 6, rise: 3, river: 0.95, woods: 4, villages: 2, roads: 1, rail: 0.25, peaks: 1 },
  winter: { hills: 26, rise: 9, river: 0.12, woods: 5, villages: 1, roads: 1, rail: 0, peaks: 5 },
  coast: { hills: 5, rise: 2, river: 0.3, woods: 0, villages: 9, roads: 2, rail: 1, peaks: 1 },
};

function survey(key: string, region: Region, seed: number, tiles: readonly number[]): Land {
  const make = MAKE[region], chance = (a: number, b = 0): number => hash(seed, a, b), ox = chance(1) * 200, oy = chance(2) * 200;
  const walls = near(tiles, BOOK), wet = near(tiles, INK), lake = tiles.flatMap((t, i) => (t === INK ? [i] : []));
  const high = (x: number, y: number): number => 9 + fbm(x * 0.17 + ox, y * 0.17 + oy, 3) * make.hills + walls(x, y) * make.rise - wet(x, y) * 4;
  const bend = region === 'river' ? 1.5 : 0.7, sway = (x: number, y: number): readonly [number, number] => [(noise(x * 0.9 + ox, y * 0.9) - 0.5) * bend, (noise(x * 0.9, y * 0.9 + oy) - 0.5) * bend];

  const shore = region === 'coast' ? coast(seed, tiles) : null, isSea = (x: number, y: number): boolean => !!shore?.wet(x, y);
  const taken = new Uint8Array(SIZE);
  const mark = (way: readonly number[], what: number): void => way.forEach((i) => { taken[i] = what; });
  /** A tile at an edge: free, and by chance */
  const gate = (side: 'left' | 'right' | 'top' | 'bottom', salt: number): number => {
    const flat = side === 'top' || side === 'bottom', count = flat ? COLS : ROWS;
    let best = 0, most = -1;
    for (let k = 1; k < count - 1; k++) {
      const i = { left: k * COLS, right: k * COLS + COLS - 1, top: k, bottom: (ROWS - 1) * COLS + k }[side];
      const score = chance(salt, k) + (tiles[i] === BOOK ? 0 : 1) + (isSea((i % COLS) + 0.5, Math.floor(i / COLS) + 0.5) ? 0 : 1) + (Math.min(k, count - 1 - k) > 2 ? 0.4 : 0);
      if (score > most) { most = score; best = i; }
    }
    return best;
  };
  const across = chance(3) < 0.5;
  const ends = (flip: boolean, salt: number): [number, number] => (flip ? [gate('left', salt), gate('right', salt + 1)] : [gate('top', salt), gate('bottom', salt + 1)]);

  const water: Land['water'] = [];
  const flows = (i: number): number => {
    if (tiles[i] === INK) return 0.15;
    return (tiles[i] === BOOK ? 5 : 0.6) + noise((i % COLS) * 0.5 + oy, Math.floor(i / COLS) * 0.5 + ox) * 3;
  };
  const middle = lake.length ? lake[Math.floor(lake.length / 2)]! : null;
  if (region !== 'coast' || lake.length) {
    const [a, b] = ends(across, 11), way = middle === null ? route(a, b, flows) : [...route(a, middle, flows), ...route(middle, b, flows).slice(1)];
    mark(way, 2);
    water.push({ way: soften(way, sway), width: make.river });
    // A brook that comes in from the side
    if (region !== 'coast') {
      const into = way[Math.floor(way.length * (0.35 + chance(13) * 0.3))]!, brook = route(gate(across ? (chance(14) < 0.5 ? 'top' : 'bottom') : chance(14) < 0.5 ? 'left' : 'right', 15), into, flows);
      water.push({ way: soften(brook, sway), width: region === 'river' ? 0.2 : 0.06 });
      // The lowland has arms that leave the river, wind about and come back to it
      if (region === 'river') for (const [n, [from, to]] of [[0.05, 0.45], [0.55, 0.95]].entries()) {
        const a = way[Math.floor(way.length * from!)]!, b = way[Math.floor(way.length * to!)]!;
        const arm = route(a, b, (i) => (tiles[i] === BOOK ? 5 : 0.5) + (taken[i] === 2 ? 6 : 0) + noise((i % COLS) * 0.8 + oy, Math.floor(i / COLS) * 0.8 + n * 31) * 2);
        water.push({ way: soften(arm, sway), width: 0.26 });
      }
    }
  }

  const drive = (i: number): number => {
    if (taken[i] === 1) return 0.55;
    if (tiles[i] === BOOK) return 9;
    if (tiles[i] === INK) return 7;
    if (isSea((i % COLS) + 0.5, Math.floor(i / COLS) + 0.5)) return 8;
    return (taken[i] === 2 ? 2.2 : 1) + noise((i % COLS) * 0.6 + ox, Math.floor(i / COLS) * 0.6 + oy) * 0.9;
  };
  const small = (x: number, y: number): readonly [number, number] => { const [dx, dy] = sway(x, y); return [dx * 0.5, dy * 0.5]; };
  const roads: Way[] = [], on: number[] = [];
  for (let n = 0; n < make.roads; n++) {
    const way = route(...ends(n % 2 ? across : !across, 21 + n * 2), drive);
    mark(way, 1);
    on.push(...way);
    roads.push(soften(way, small));
  }
  const paths = [0, 1].map((n) => {
    const way = route(on[Math.floor(chance(27, n) * on.length)]!, gate(chance(28, n) < 0.5 ? 'top' : 'bottom', 29 + n), (i) => drive(i) + (taken[i] === 1 ? 1 : 0));
    return soften(way, small);
  });
  const rail = chance(31) < make.rail ? soften(route(...ends(!across, 33), (i) => 1 + (tiles[i] === BOOK ? 2 : 0) + (taken[i] === 1 ? 3 : 0) + (isSea((i % COLS) + 0.5, Math.floor(i / COLS) + 0.5) ? 9 : 0)), small) : null;

  // Houses stand in the free tiles around some of the blocks, close to them and not in the road
  const beside = tiles.flatMap((t, i) => (t !== BOOK ? [] : [i])), seats = Array.from({ length: Math.min(make.villages, beside.length) }, (_, n) => beside[Math.floor(chance(51, n) * beside.length)]!);
  const houses: Lot[] = [];
  tiles.forEach((t, i) => {
    const c = i % COLS, r = Math.floor(i / COLS);
    if (t || taken[i] || isSea(c + 0.5, r + 0.5)) return;
    const far = Math.min(99, ...seats.map((s) => Math.hypot((s % COLS) - c, Math.floor(s / COLS) - r)));
    if (far > 3.4) return;
    for (const [n, [dx, dy]] of ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).entries()) {
      if (!inside(c + dx, r + dy) || tiles[(r + dy) * COLS + c + dx] !== BOOK) continue;
      for (const side of [-0.25, 0.25]) {
        if (chance(53 + n, i * 2 + (side > 0 ? 1 : 0)) < 0.3 + far * 0.12) continue;
        const long = 0.2 + chance(57, i + n) * 0.14, deep = 0.15 + chance(58, i + n) * 0.06, off = 0.24 + chance(59, i + n) * 0.1;
        houses.push({ x: c + 0.5 + dx * off + Math.abs(dy) * side, y: r + 0.5 + dy * off + Math.abs(dx) * side, w: dx ? deep : long, h: dx ? long : deep, turn: (chance(60, i + n) - 0.5) * 0.3, tone: chance(61, i + n) });
      }
    }
  });

  const woods: Land['woods'] = [];
  for (let n = 0; n < 60 && woods.length < make.woods; n++) {
    const x = 1 + chance(71, n) * (COLS - 2), y = 1 + chance(72, n) * (ROWS - 2), r = 1 + chance(73, n) * 1.1;
    if (taken[at(x, y)] || wet(x, y) > 0.05 || walls(x, y) > 0.5 || woods.some((w) => Math.hypot(w.x - x, w.y - y) < w.r + r + 1.2)) continue;
    woods.push({ x, y, r });
  }
  const peaks: Land['peaks'] = [];
  for (let n = 0; n < 200 && peaks.length < make.peaks; n++) {
    const x = 1 + chance(81, n) * (COLS - 3), y = 1 + chance(82, n) * (ROWS - 2), h = high(x, y), limit = 1 - n / 200;
    if (tiles[at(x, y)] || tiles[at(x + 0.8, y)] || taken[at(x, y)] || isSea(x, y) || (h - 9) / make.hills < limit * 0.8 || peaks.some((p) => Math.hypot(p.x - x, p.y - y) < 4)) continue;
    peaks.push({ x, y, high: Math.round(h * (region === 'winter' ? 70 : 9)) + Math.floor(chance(83, n) * 9) });
  }
  const lots = { farm: () => parcels(seed, 2.5, 0.05), river: () => [], winter: () => [], coast: () => parcels(seed, 1.9, 0.17).filter((l) => !isSea(l.x, l.y)) }[region]();
  return { key, region, seed, high, water, lake, sea: shore?.line ?? null, roads, paths, rail, woods, houses, lots, peaks };
}

/** The sea along one side of the sheet: the one with the most ink near it, otherwise by chance */
function coast(seed: number, tiles: readonly number[]): { line: Way; wet: (x: number, y: number) => boolean } {
  const sides = ['left', 'right', 'top', 'bottom'] as const;
  const score = sides.map((side, n) => hash(seed, 91, n) * 3 + tiles.reduce((sum, t, i) => {
    if (!t) return sum;
    const x = (i % COLS) / COLS, y = Math.floor(i / COLS) / ROWS, d = { left: x, right: 1 - x, top: y, bottom: 1 - y }[side];
    return d > 0.3 ? sum : sum + (t === INK ? 0.3 : -0.05);
  }, 0));
  const side = sides[score.indexOf(Math.max(...score))]!, flat = side === 'top' || side === 'bottom', long = flat ? COLS : ROWS, deep = flat ? 2.6 : 3.8;
  const reach = (k: number): number => deep * (0.45 + noise(k * 0.24 + seed * 7.3, seed * 3.1) * 1.15) + (noise(k * 0.9 + seed * 5.1, 9) - 0.5) * 0.7;
  const put = (k: number, d: number): [number, number] => ({ left: [d, k], right: [COLS - d, k], top: [k, d], bottom: [k, ROWS - d] } as const)[side].slice() as [number, number];
  const line: [number, number][] = [put(-1, -1)];
  for (let k = -1; k <= long + 1; k += 0.4) line.push(put(k, reach(k)));
  line.push(put(long + 1, -1));
  return { line, wet: (x, y) => { const [k, d] = { left: [y, x], right: [y, COLS - x], top: [x, y], bottom: [x, ROWS - y] }[side] as [number, number]; return d < reach(k); } };
}
