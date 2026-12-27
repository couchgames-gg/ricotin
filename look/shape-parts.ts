/** Pieces that several of the tanks are put together from. Metres, as in shape-kit.ts. */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { Bin, box, decal, lathe, solid, v } from './shape-kit';
import type { V3 } from './shape-kit';
import { disc, pair, teeth } from './shape-track';
import type { Wheel } from './shape-track';
import type { Piece } from './kit';

/** A thin sheet from one side view point to another: fenders and mud flaps */
export function sheet(a: readonly [number, number], b: readonly [number, number], z0: number, z1: number, t = 0.022): BufferGeometry {
  return solid([
    [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]],
    [[a[0], a[1] - t, z0], [b[0], b[1] - t, z0], [b[0], b[1] - t, z1], [a[0], a[1] - t, z1]],
    ...[z0, z1].map((z) => [[a[0], a[1], z], [b[0], b[1], z], [b[0], b[1] - t, z], [a[0], a[1] - t, z]] as V3[]),
    ...[a, b].map((p) => [[p[0], p[1], z0], [p[0], p[1], z1], [p[0], p[1] - t, z1], [p[0], p[1] - t, z0]] as V3[]),
  ], { bevel: 0 });
}
/** A track guard along the side view points, on both sides */
export function fenders(bin: Bin, line: readonly (readonly [number, number])[], inner: number, outer: number): void {
  bin.both('paint', (s) => line.slice(1).map((b, i) => sheet(line[i]!, b, s * inner, s * outer)));
}

/** The commander's drum or dome with its ring of vision blocks. y: where it stands, top: how high it ends. */
export function cupola(bin: Bin, x: number, z: number, y: number, top: number, r: number, segments: number, blocks: number): void {
  const h = top - y;
  bin.add('paint', lathe([[r * 1.04, y], [r, y + h * 0.66, 0.8], [r * 0.86, y + h * 0.82, 1], [r * 0.66, y + h * 0.86, 0.5], [r * 0.62, top - 0.015, 1], [0, top]], segments, 'y', [x, 0, z]));
  for (let i = 0; i < blocks; i++) {
    const t = (i / blocks) * Math.PI * 2;
    bin.add('dark', box(0, 0, 0, 0.012, h * 0.2, r * 0.42, { bevel: 0 }).rotateY(-t).translate(x + Math.cos(t) * r * 1.015, y + h * 0.45, z + Math.sin(t) * r * 1.015));
  }
}
export function hatch(bin: Bin, x: number, y: number, z: number, r: number, segments: number): void {
  bin.add('paint', lathe([[r, y], [r, y + 0.04, 1], [r * 0.8, y + 0.065, 0.6], [0, y + 0.07]], segments, 'y', [x, 0, z]));
}

/** Rows of louvres over a dark hole in a deck: x from a to b, z from z0 to z1 */
export function grille(bin: Bin, a: number, b: number, z0: number, z1: number, y: number, slats: number): void {
  const x = (a + b) / 2, z = (z0 + z1) / 2, wide = Math.abs(z1 - z0), long = Math.abs(b - a);
  bin.add('dark', box(x, y + 0.006, z, long, 0.012, wide, { bevel: 0 }));
  for (let i = 0; i < slats; i++) bin.add('paint', box(Math.min(a, b) + ((i + 0.5) / slats) * long, y + 0.022, z, 0.045, 0.025, wide, { bevel: 0 }));
}

/** A shovel, a bar and a block of wood lying along x at height y */
export function tools(bin: Bin, x: number, y: number, z: number): void {
  bin.add('wood', box(x, y + 0.025, z, 1.0, 0.045, 0.045, { bevel: 0 }), box(x + 0.15, y + 0.04, z - 0.13, 0.28, 0.08, 0.1));
  bin.add('steel', box(x + 0.6, y + 0.015, z, 0.22, 0.025, 0.18), box(x - 0.1, y + 0.02, z + 0.1, 1.2, 0.035, 0.035, { bevel: 0 }));
}

/** A barrel along x with its bore. muzzle brake: 0 none, 1 with two chambers */
export function barrel(bin: Bin, y: number, from: number, to: number, thick: number, thin: number, segments: number, brake: 0 | 1): void {
  const end = brake ? to - 0.34 : to;
  bin.add('paint', lathe([[thick * 1.35, from], [thick * 1.3, from + 0.3, 0.7], [thick, from + 0.34], [thin, end - 0.08], [thin * 1.15, end - 0.06, 1], [thin * 1.15, end], [thin * 0.55, end, 0.3]], segments, 'x', [0, y, 0]));
  if (brake) {
    const r = thin * 1.9;
    bin.add('paint', lathe([[thin, end], [r, end + 0.02, 1], [r, end + 0.12, 1], [r * 0.55, end + 0.13, 0.3, 0.4], [r * 0.55, end + 0.2, 0.3, 0.4], [r, end + 0.21, 1], [r, to - 0.02, 1], [thin * 0.7, to]], segments, 'x', [0, y, 0]));
  }
  bin.add('dark', lathe([[thin * 0.6, to + 0.001], [0, to - 0.04]], segments, 'x', [0, y, 0]));
}

/** A flat wall of a turret on the right side: its rear and front corner below, then above */
export type Wall = readonly [rearLow: V3, frontLow: V3, rearHigh: V3, frontHigh: V3];
/** The wall between two corners of a plan that leans from low to high */
export function wallOf(rear: number, front: number, low: readonly (readonly [number, number])[], high: readonly (readonly [number, number])[], y0: number, y1: number): Wall {
  const at = (p: readonly (readonly [number, number])[], i: number, y: number): V3 => [p[i]![0], y, p[i]![1]];
  return [at(low, rear, y0), at(low, front, y0), at(high, rear, y1), at(high, front, y1)];
}
/**
 * The number (half 0 of the sheet) or the small flag (half 1) on a wall and on its twin on the left side.
 * along: from the rear corner 0 to the front corner 1. up: 0 to 1 of the wall. height in metres.
 */
export function onWall(bin: Bin, half: 0 | 1, wall: Wall, along: number, up: number, height: number): void {
  const [a, b, c, e] = wall.map((p) => v(...p)) as [Vector3, Vector3, Vector3, Vector3];
  const long = a.clone().lerp(c, up).distanceTo(b.clone().lerp(e, up)), tall = a.clone().lerp(b, along).distanceTo(c.clone().lerp(e, along));
  const wide = height * (half ? 1.5 : 1);
  const out = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  if (out.z < 0) out.negate();
  for (const s of [1, -1]) {
    bin.add('decal', decal(half, (u, t) => {
      const k = along + s * (u - 0.5) * (wide / long), high = up + (t - 0.5) * (height / tall);
      const p = a.clone().lerp(b, k).lerp(c.clone().lerp(e, k), high);
      return p.setZ(p.z * s);
    }, v(out.x, out.y, out.z * s), 2));
  }
}

/** Where the large flag lies on the rear deck: x from and to, half its width */
export type Deck = readonly [x0: number, x1: number, half: number];

/**
 * The air recognition panel: a sheet laid over whatever is on the deck, the top of the flag towards the front.
 * Its heights are those of the highest surface of the hull below each point.
 */
export function deckFlag(hull: Piece, [x0, x1, half]: Deck, full: boolean): BufferGeometry {
  const across = full ? 8 : 6, along = full ? 5 : 4;
  const tris: Float32Array[] = [];
  for (const [slot, g] of Object.entries(hull)) if (slot !== 'decal') tris.push((g as BufferGeometry).getAttribute('position').array as Float32Array);
  // Only what lies under the flag: there are thousands of triangles and hundreds of points
  const under: number[][] = [];
  for (const p of tris)
    for (let i = 0; i < p.length; i += 9) {
      const xs = [p[i]!, p[i + 3]!, p[i + 6]!], zs = [p[i + 2]!, p[i + 5]!, p[i + 8]!];
      if (Math.max(...xs) < x0 - 0.2 || Math.min(...xs) > x1 + 0.2 || Math.max(...zs) < -half - 0.2 || Math.min(...zs) > half + 0.2) continue;
      under.push(Array.from(p.subarray(i, i + 9)));
    }
  const height = (x: number, z: number): number => {
    let top = 0;
    for (const p of under) {
      const ax = p[0]!, az = p[2]!, bx = p[3]! - ax, bz = p[5]! - az, cx = p[6]! - ax, cz = p[8]! - az;
      const det = bx * cz - cx * bz;
      if (Math.abs(det) < 1e-9) continue;
      const s = ((x - ax) * cz - cx * (z - az)) / det, t = (bx * (z - az) - (x - ax) * bz) / det;
      if (s < 0 || t < 0 || s + t > 1) continue;
      top = Math.max(top, p[1]! + s * (p[4]! - p[1]!) + t * (p[7]! - p[1]!));
    }
    return top;
  };
  const dx = (x1 - x0) / along, dz = (2 * half) / across;
  const points: Vector3[] = [];
  for (let j = 0; j <= along; j++)
    for (let i = 0; i <= across; i++) {
      const x = x0 + j * dx, z = -half + i * dz;
      let y = 0;
      for (const a of [-0.35, 0, 0.35]) for (const b of [-0.35, 0, 0.35]) y = Math.max(y, height(x + a * dx, z + b * dz));
      points.push(v(x, y + 0.025, z));
    }
  const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [];
  const push = (i: number, j: number, n: Vector3): void => {
    const p = points[j * (across + 1) + i]!;
    pos.push(p.x, p.y, p.z);
    nor.push(n.x, n.y, n.z);
    col.push(0, 0, 1);
    uv.push(0.5 + i / across / 2, j / along);
  };
  for (let j = 0; j < along; j++)
    for (let i = 0; i < across; i++)
      for (const corners of [[[0, 0], [1, 1], [0, 1]], [[0, 0], [1, 0], [1, 1]]] as const) {
        const [a, b, c] = corners.map(([p, q]) => points[(j + q) * (across + 1) + i + p]!) as [Vector3, Vector3, Vector3];
        const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
        const order = n.y < 0 ? [0, 2, 1] : [0, 1, 2];
        if (n.y < 0) n.negate();
        for (const k of order) push(i + corners[k]![0], j + corners[k]![1], n);
      }
  const g = new BufferGeometry();
  for (const [name, data, size] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['uv', uv, 2]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
  return g;
}

export interface Running {
  trackAt: number;
  /** Road wheels: x, y. Where they overlap, the second row is given as inner and sits closer to the hull. */
  road: { r: number; at: readonly (readonly [number, number])[]; inner?: readonly (readonly [number, number])[]; wide: number; z: number; face: readonly (readonly [number, number])[]; bolts: number; segments: number };
  sprocket: { x: number; y: number; r: number; teeth: number; wide: number };
  idler: { x: number; y: number; r: number; spokes: number };
  rollers?: { y: number; r: number; x: readonly number[] };
}

/** Road wheels first, as the tests and the reduced model expect, then sprocket, idler and return rollers */
export function runningGear(e: Running, full: boolean): Wheel[] {
  const { road, sprocket, idler, rollers, trackAt } = e;
  const seg = full ? road.segments : Math.max(7, road.segments - 3);
  const wheel = (z: number, segments: number, bolts: number) => (): Piece => {
    const bin = new Bin();
    disc(bin, road.r, z, road.wide, Math.min(0.055, road.r * 0.2), road.face, segments, bolts, 0.5);
    return bin.piece();
  };
  const drive = (): Piece => {
    const bin = new Bin(), r = sprocket.r;
    teeth(bin, sprocket.teeth, r - 0.05, r + 0.012, sprocket.wide / 2, 0.04, full ? 12 : 9);
    bin.add('steel', lathe([[0.09, -sprocket.wide / 2], [0.09, sprocket.wide / 2 + 0.02], [0, sprocket.wide / 2 + 0.02]], 7, 'z'));
    bin.add('paint', lathe([[r * 0.8, sprocket.wide / 2 + 0.02, 1], [r * 0.45, sprocket.wide / 2 - 0.01, 0.3, 0.7], [r * 0.3, sprocket.wide / 2 + 0.05, 1], [0, sprocket.wide / 2 + 0.08]], full ? 12 : 8, 'z'));
    return bin.piece();
  };
  const tension = (): Piece => {
    const bin = new Bin(), r = idler.r, segments = full ? 12 : 8;
    bin.add('paint', lathe([[r * 0.8, 0.02], [r, 0.04, 0.8], [r, 0.11, 1], [r * 0.82, 0.12]], segments, 'z'));
    for (let i = 0; i < idler.spokes; i++) bin.add('paint', box(r * 0.45, 0, 0.08, r * 0.75, r * 0.16, 0.04, { bevel: 0 }).rotateZ((i / idler.spokes) * Math.PI * 2));
    bin.add('paint', lathe([[r * 0.28, 0.02], [r * 0.24, 0.13, 1], [0, 0.15]], 7, 'z'));
    return bin.piece();
  };
  const roller = (): Piece => {
    const bin = new Bin(), r = rollers!.r;
    bin.add('rubber', lathe([[r * 0.7, -0.08], [r, -0.07, 0.5], [r, 0.07, 0.5], [r * 0.7, 0.08]], 8, 'z'));
    bin.add('paint', lathe([[r * 0.7, 0.08, 1], [r * 0.2, 0.07], [0, 0.1]], 6, 'z'));
    return bin.piece();
  };
  return [
    ...pair(wheel(road.z, seg, full ? road.bolts : 0), road.r, road.at, trackAt),
    ...(road.inner ? pair(wheel(road.z * 0.35, Math.max(6, seg - 3), 0), road.r, road.inner, trackAt) : []),
    ...pair(drive, sprocket.r, [[sprocket.x, sprocket.y]], trackAt),
    ...pair(tension, idler.r, [[idler.x, idler.y]], trackAt),
    ...(rollers ? pair(roller, rollers.r, rollers.x.map((x) => [x, rollers.y] as const), trackAt) : []),
  ];
}
/** A wheel as the track goes around it, with half a link */
export const around = (x: number, y: number, r: number): { x: number; y: number; r: number } => ({ x, y, r: r + 0.025 });
