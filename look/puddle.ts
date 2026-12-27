/**
 * The shore of spilled ink: every group of INK tiles that share a side is one puddle. Its outline follows the edges of the tiles
 * with round corners and a wavering edge, and reaches under whatever stands next to it. Only numbers, the picture is made of
 * it in setting-table-geo.ts.
 */
import { BOOK, COLS, INK, ROWS, SUGAR } from '../core/map';
import { hash, mix, noise, smooth } from './setting-util';

/** One point of a shore. nx, nz: away from the ink. */
export interface Point { x: number; z: number; nx: number; nz: number }
/** A closed line. Round the outside it turns one way (positive area in x and z), round a hole the other. */
export type Shore = Point[];
export interface Puddle {
  /** The tiles, as places in the grid */
  cells: number[];
  /** The outside first, then the holes */
  shores: Shore[];
  /** Where the light can lie, as places in the outside: the middles of the wide corners, without any of those the open sides */
  bends: number[];
}

/** How far the ink runs under a block or a stack, so that no paper shows between them */
export const UNDER = 0.06;
/** Radius of the corners: of open ink that sticks out or goes in, and at something that stands there */
const OUT = 0.5, NOOK = 0.24, TIGHT = 0.18;
/** How wide the slope at the edge is */
export const SHOULDER = 0.135;
/** Points along one tile, and around one corner */
const STEPS = 8, ARC = 8;

interface Side {
  x: number; z: number;
  /** Direction, one tile long */
  dx: number; dz: number;
  wall: boolean;
}

const at = (grid: string, c: number, r: number): number => (c < 0 || r < 0 || c >= COLS || r >= ROWS ? 0 : Number(grid[r * COLS + c]));
const stands = (what: number): boolean => what === BOOK || what === SUGAR;

function groups(grid: string): number[][] {
  const seen = new Set<number>(), out: number[][] = [];
  for (let start = 0; start < COLS * ROWS; start++) {
    if (Number(grid[start]) !== INK || seen.has(start)) continue;
    const cells = [start];
    seen.add(start);
    for (let head = 0; head < cells.length; head++) {
      const c = cells[head]! % COLS, r = Math.floor(cells[head]! / COLS);
      for (const [x, y] of [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]] as const) {
        const i = y * COLS + x;
        if (at(grid, x, y) !== INK || seen.has(i)) continue;
        seen.add(i);
        cells.push(i);
      }
    }
    out.push(cells);
  }
  return out;
}

/** The unit edges between a group and everything else, joined to closed lines with the ink on the same hand */
function walk(grid: string, cells: readonly number[]): Side[][] {
  const from = new Map<string, Side[]>(), all: Side[] = [];
  for (const i of cells) {
    const c = i % COLS, r = Math.floor(i / COLS);
    for (const [nc, nr, x, z, dx, dz] of [[c, r - 1, c, r, 1, 0], [c + 1, r, c + 1, r, 0, 1], [c, r + 1, c + 1, r + 1, -1, 0], [c - 1, r, c, r + 1, 0, -1]] as const) {
      const what = at(grid, nc, nr);
      if (what === INK) continue;
      const side = { x, z, dx, dz, wall: stands(what) }, key = `${x},${z}`;
      all.push(side);
      from.set(key, [...(from.get(key) ?? []), side]);
    }
  }
  const used = new Set<Side>(), lines: Side[][] = [];
  for (const first of all) {
    const line: Side[] = [];
    for (let side = first; !used.has(side); ) {
      used.add(side);
      line.push(side);
      const next = from.get(`${side.x + side.dx},${side.z + side.dz}`)!;
      // Where two tiles of the group only touch at a corner, stay with the own one
      side = next.length === 1 ? next[0]! : next.find((n) => side.dx * n.dz - side.dz * n.dx > 0)!;
    }
    if (line.length) lines.push(line);
  }
  return lines;
}

/** How far the edge of open ink wavers at this place, never more than 0.09 */
const sway = (x: number, z: number): number => (noise(x * 1.7 + 5, z * 1.7 + 1) - 0.5) * 0.13 + (noise(x * 4.6 + 11, z * 4.6 + 3) - 0.5) * 0.045;

/** One closed line with round corners */
function shore(line: readonly Side[], bends: number[], flats: number[]): Shore {
  const out: Shore = [], count = line.length;
  const sideAt = (i: number): Side => line[(i + count) % count]!;
  /** 1: the ink sticks out at the start of side i, -1: it goes in, 0: straight on */
  const turn = (i: number): number => { const a = sideAt(i - 1), b = sideAt(i); return a.dx * b.dz - a.dz * b.dx; };
  const radius = (i: number): number => {
    const t = turn(i);
    if (!t) return 0;
    if (sideAt(i - 1).wall || sideAt(i).wall) return TIGHT;
    return t > 0 ? OUT - hash(sideAt(i).x, sideAt(i).z) * 0.14 : NOOK;
  };
  const put = (x: number, z: number, nx: number, nz: number, o: number): void => { out.push({ x: x + nx * o, z: z + nz * o, nx, nz }); };
  const off = (wall: boolean, x: number, z: number): number => (wall ? UNDER : sway(x, z));
  for (let i = 0; i < count; i++) {
    const a = sideAt(i - 1), b = sideAt(i), t = turn(i), r = radius(i), end = radius(i + 1);
    // Outward is to the other hand than the ink
    const nx = b.dz, nz = -b.dx;
    if (t) {
      const cx = b.x - a.dx * r - a.dz * r * t, cz = b.z - a.dz * r + a.dx * r * t, start = Math.atan2(-a.dx, a.dz);
      if (t > 0 && r > TIGHT) bends.push(out.length + ARC / 2);
      for (let k = 0; k <= ARC; k++) {
        const s = k / ARC, angle = start + (t * s * Math.PI) / 2, mx = Math.cos(angle), mz = Math.sin(angle);
        const x = cx + mx * r * t, z = cz + mz * r * t;
        const o = mix(off(a.wall, x, z), off(b.wall, x, z), smooth(0, 1, s));
        // A tight corner that sticks out must not be pulled in so far that the rings of the shoulder cross
        put(x, z, mx, mz, t > 0 ? Math.max(o, SHOULDER - r) : o);
      }
    } else put(b.x, b.z, nx, nz, off(a.wall || b.wall, b.x, b.z));
    const length = 1 - r - end, steps = Math.max(1, Math.round(length * STEPS));
    if (!b.wall) flats.push(out.length + Math.floor(steps / 2));
    for (let k = 1; k < steps; k++) {
      const u = r + (length * k) / steps, x = b.x + b.dx * u, z = b.z + b.dz * u;
      let o = off(b.wall, x, z);
      // Next to something that stands there the open edge comes out to meet it
      if (!b.wall && !t && a.wall) o = mix(UNDER, o, smooth(0, 0.35, u));
      if (!b.wall && !turn(i + 1) && sideAt(i + 1).wall) o = mix(UNDER, o, smooth(0, 0.35, 1 - u));
      put(x, z, nx, nz, o);
    }
  }
  return out;
}

/** Twice the area inside, negative round a hole */
export function area(line: Shore): number {
  return line.reduce((sum, p, i) => { const q = line[(i + 1) % line.length]!; return sum + p.x * q.z - q.x * p.z; }, 0);
}

export function puddleOutlines(grid: string): Puddle[] {
  return groups(grid).map((cells) => {
    const made = walk(grid, cells).map((line) => { const bends: number[] = [], flats: number[] = []; return { line: shore(line, bends, flats), bends, flats }; });
    made.sort((a, b) => area(b.line) - area(a.line));
    const outside = made[0]!;
    return { cells, shores: made.map((m) => m.line), bends: outside.bends.length ? outside.bends : outside.flats };
  });
}
