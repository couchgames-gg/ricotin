/** The pieces that are laid on the map: blocks of hardwood with bevelled edges, stacks of small cubes and puddles of ink */
import { BufferGeometry, Color, ShapeUtils, Vector2 } from 'three';
import { COLS, ROWS } from '../core/map';
import { puddleOutlines, SHOULDER, type Point, type Puddle } from './puddle';
import { boxesOf } from './setting-boxes';
import { HEIGHT } from '../scene/parts';
import { Geo, hash, type P } from './setting-util';

const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** A flat facet of three or four corners, turned so that it looks away from the inside of its piece. uv by the two axes it lies in. */
function facet(geo: Geo, at: readonly P[], inside: P, color: Color, uv: (p: P, n: P) => readonly [number, number]): void {
  const a = sub(at[1]!, at[0]!), b = sub(at[2]!, at[0]!);
  let n: P = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const out = sub(at[0]!, inside), away = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0, l = (away ? 1 : -1) / Math.hypot(...n);
  n = [n[0] * l, n[1] * l, n[2] * l];
  const corners = away ? at : [...at].reverse();
  for (let i = 1; i < corners.length - 1; i++) for (const p of [corners[0]!, corners[i]!, corners[i + 1]!]) geo.point(p, n, ...uv(p, n), color);
}

/**
 * A block without a bottom whose top edges, and upright edges if asked for, are bevelled by b. The grain of its picture runs along x, or along z.
 * worn: the colour of the bevels, which catch the light.
 */
export function bevelled(geo: Geo, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, b: number, color: Color, worn = color, deep = false, upright = true, shift = 0): void {
  const inside: P = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], c = upright ? b : 0, yb = y1 - b;
  const uv = (p: P, n: P): readonly [number, number] => {
    const along = deep ? p[2] : p[0], across = deep ? p[0] : p[2];
    if (Math.abs(n[1]) > 0.5) return [along / 3 + shift, across / 1.2 + shift];
    return [(Math.abs(n[0]) > 0.5 ? p[2] : p[0]) / 3 + shift, p[1] / 1.2 + shift];
  };
  const face = (color: Color, ...at: P[]): void => facet(geo, at, inside, color, uv);
  face(color, [x0 + b, y1, z0 + b], [x1 - b, y1, z0 + b], [x1 - b, y1, z1 - b], [x0 + b, y1, z1 - b]);
  face(color, [x0 + c, y0, z1], [x1 - c, y0, z1], [x1 - c, yb, z1], [x0 + c, yb, z1]);
  face(color, [x0 + c, y0, z0], [x1 - c, y0, z0], [x1 - c, yb, z0], [x0 + c, yb, z0]);
  face(color, [x0, y0, z0 + c], [x0, y0, z1 - c], [x0, yb, z1 - c], [x0, yb, z0 + c]);
  face(color, [x1, y0, z0 + c], [x1, y0, z1 - c], [x1, yb, z1 - c], [x1, yb, z0 + c]);
  face(worn, [x0 + c, yb, z1], [x1 - c, yb, z1], [x1 - b, y1, z1 - b], [x0 + b, y1, z1 - b]);
  face(worn, [x0 + c, yb, z0], [x1 - c, yb, z0], [x1 - b, y1, z0 + b], [x0 + b, y1, z0 + b]);
  face(worn, [x0, yb, z0 + c], [x0, yb, z1 - c], [x0 + b, y1, z1 - b], [x0 + b, y1, z0 + b]);
  face(worn, [x1, yb, z0 + c], [x1, yb, z1 - c], [x1 - b, y1, z1 - b], [x1 - b, y1, z0 + b]);
  if (!upright) return;
  for (const [x, z, dx, dz] of [[x0, z0, 1, 1], [x1, z0, -1, 1], [x0, z1, 1, -1], [x1, z1, -1, -1]] as const) {
    face(worn, [x, y0, z + dz * b], [x + dx * b, y0, z], [x + dx * b, yb, z], [x, yb, z + dz * b]);
    face(worn, [x, yb, z + dz * b], [x + dx * b, yb, z], [x + dx * b, y1, z + dz * b]);
  }
}

/** How far a block stays inside its tiles */
const IN = 0.012;

/** The blocks of one desk, and the strip of brass let into the top of each */
export function blocks(grid: string, what: number, wood: Geo, brass: Geo): void {
  const white = new Color(1, 1, 1), worn = new Color(1.7, 1.55, 1.4), gold = new Color('#d9ae5c');
  for (const box of boxesOf(grid).filter((b) => b.what === what)) {
    const x0 = box.c + IN, x1 = box.c + box.w - IN, z0 = box.r + IN, z1 = box.r + box.h - IN, deep = box.h > box.w;
    const shade = white.clone().multiplyScalar(0.86 + hash(box.c, box.r) * 0.28);
    bevelled(wood, x0, x1, 0, HEIGHT, z0, z1, 0.055, shade, shade.clone().multiply(worn), deep, true, hash(box.c, box.r, 2));
    // A thin line of brass along the middle, set in a little from the ends, with a dot at each
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, half = (deep ? z1 - z0 : x1 - x0) / 2 - 0.24, y = HEIGHT + 0.0015;
    const strip = (a0: number, a1: number, wide: number): void => {
      const [ax, bx, az, bz] = deep ? [mx - wide, mx + wide, mz + a0, mz + a1] : [mx + a0, mx + a1, mz - wide, mz + wide];
      brass.quad([ax, y, bz], [bx, y, bz], [bx, y, az], [ax, y, az], [0, 1, 0], () => [0, 0], gold);
    };
    strip(-half + 0.09, half - 0.09, 0.022);
    for (const end of [-half, half - 0.05]) strip(end, end + 0.05, 0.045);
  }
}

/** The stack of one tile: two layers of three by three small cubes, piled by hand and none quite straight */
export function cubes(): BufferGeometry {
  const geo = new Geo(), tones = ['#ffffff', '#e2cca4', '#fdf3de', '#cfae80', '#f3e0bc'];
  for (let layer = 0, k = 0; layer < 2; layer++)
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++, k++) {
        const top = layer === 1;
        // The middle one below is never seen
        if (!top && i === 1 && j === 1) continue;
        // The lower ones reach the edge of the tile, the upper ones sit a little back and more askew
        const wide = top ? 0.284 : 0.312, step = top ? 0.318 : 0.326, high = top ? 0.262 + (hash(k, 4) - 0.5) * 0.04 : 0.272;
        const turn = (hash(k, 3) - 0.5) * (top ? 0.3 : 0.05);
        const x = (i - 1) * step + (hash(k, 1) - 0.5) * (top ? 0.024 : 0.006), z = (j - 1) * step + (hash(k, 2) - 0.5) * (top ? 0.024 : 0.006);
        const color = new Color(tones[Math.floor(hash(k, 5) * tones.length)]!);
        if (!top) color.multiplyScalar(0.82);
        const one = new Geo(), h = wide / 2, white = new Color(1, 1, 1);
        bevelled(one, -h, h, 0, high, -h, h, 0.03, white, white, hash(k, 6) < 0.5, false, hash(k, 7));
        const g = one.build();
        g.rotateY(turn);
        g.translate(x, top ? 0.272 : 0, z);
        // Geo.add gives everything one colour, which is what such a cube wants, and frees it
        geo.add(g, null, color);
      }
  return geo.build();
}

/** Height and distance from the edge of the rings of a puddle, from the shore inwards */
const RINGS = [[0, 0.004], [0.042, 0.028], [0.08, 0.037], [SHOULDER, 0.04]] as const;

/** Spilled ink over every group of INK tiles: flat with a round shoulder, a wavering edge, and the lamp shining in it */
export function puddles(grid: string): Geo {
  const geo = new Geo(), ink = new Color('#171a2e'), thin = new Color('#4a5282'), shine = new Color('#8d9bd4');
  const uv = () => [0, 0] as const;
  /** A flat piece seen from above */
  const flat = (at: readonly P[], color: Color): void => facet(geo, at, [at[0]![0], -1, at[0]![2]], color, uv);
  const pulled = (p: Point, inset: number, y: number): P => [p.x - p.nx * inset, y, p.z - p.nz * inset];
  for (const puddle of puddleOutlines(grid)) {
    const rings = RINGS.map(([inset, y]) => puddle.shores.map((shore) => shore.map((p) => pulled(p, inset, y))));
    for (let k = 0; k < RINGS.length - 1; k++)
      rings[k]!.forEach((a, s) => {
        const c = rings[k + 1]![s]!, color = k === 0 ? thin : ink;
        for (let i = 0; i < a.length; i++) {
          const j = (i + 1) % a.length;
          flat([a[i]!, a[j]!, c[j]!], color);
          flat([a[i]!, c[j]!, c[i]!], color);
        }
      });
    // The level middle, with the holes left out
    const inner = rings[RINGS.length - 1]!, flatOf = (line: P[]) => line.map((p) => new Vector2(p[0], p[2])), all = inner.flat();
    for (const [a, b, c] of ShapeUtils.triangulateShape(flatOf(inner[0]!), inner.slice(1).map(flatOf))) flat([all[a!]!, all[b!]!, all[c!]!], ink);
    drops(grid, puddle, (x, z, size) => {
      const at = (i: number): P => {
        const a = (i / 7) * Math.PI * 2, r = size * (0.8 + hash(i, Math.round(x * 100), Math.round(z * 100)) * 0.4);
        return [x + Math.cos(a) * r, 0.006, z + Math.sin(a) * r];
      };
      for (let i = 0; i < 7; i++) flat([[x, 0.007, z], at(i), at((i + 1) % 7)], thin);
    });
    // The lamp as a streak along the shore that faces it, and a dab after it. A large puddle has a second, fainter one.
    const shore = puddle.shores[0]!, lit = [...puddle.bends].sort((a, b) => shore[a]!.x + shore[a]!.z - shore[b]!.x - shore[b]!.z);
    const streak = (from: number, to: number, wide: number): void => {
      const count = shore.length, point = (i: number, s: number): P => {
        const w = s * wide * Math.sin((Math.PI * (i - from + 0.5)) / (to - from + 1));
        return pulled(shore[((i % count) + count) % count]!, 0.17 + w, 0.0415);
      };
      for (let i = from; i < to; i++) flat([point(i, -1), point(i + 1, -1), point(i + 1, 1), point(i, 1)], shine);
    };
    const first = lit[0] ?? 0;
    streak(first - 7, first + 6, 0.042);
    streak(first + 9, first + 12, 0.032);
    if (puddle.cells.length >= 6 && lit.length > 1) streak(lit[lit.length - 1]! - 4, lit[lit.length - 1]! + 4, 0.024);
  }
  return geo;
}

/** A few drops that flew out: flat on the paper, only on empty tiles, never on anything that stands there */
function drops(grid: string, puddle: Puddle, drop: (x: number, z: number, size: number) => void): void {
  const free = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < COLS && z < ROWS && grid[Math.floor(z) * COLS + Math.floor(x)] === '0';
  for (const shore of puddle.shores)
    for (let i = 0; i < shore.length; i += 9) {
      const p = shore[i]!, key = puddle.cells[0]!;
      if (hash(i, key, 1) > 0.45) continue;
      const out = 0.08 + hash(i, key, 2) * 0.2, along = (hash(i, key, 3) - 0.5) * 0.3, size = 0.018 + hash(i, key, 4) ** 2 * 0.045;
      const x = p.x + p.nx * out - p.nz * along, z = p.z + p.nz * out + p.nx * along;
      if ([[-size, -size], [size, -size], [-size, size], [size, size]].every(([dx, dz]) => free(x + dx!, z + dz!))) drop(x, z, size);
    }
}
