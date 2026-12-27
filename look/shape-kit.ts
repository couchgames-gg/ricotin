/**
 * The tools the three tanks are built with. All lengths here are real metres: x forward, y up, z to the right of the tank.
 * shapes.ts scales to tiles at the very end.
 *
 * The masks (see kit.ts) are written while building: r by every primitive along its own edges, b lower for recesses.
 * bake() then adds the dust by height and darkens what is hidden, by short rays through a coarse grid of the whole tank.
 */
import { BufferAttribute, BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { SLOTS } from './kit';
import type { Piece, Slot } from './kit';

export type V3 = readonly [number, number, number];
export const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** bevel: width of the rounded edge. band: how far the wear reaches into a face, 0 for small things. */
export interface Edge {
  bevel?: number;
  band?: number;
  /** How much the edge sticks out, 0 to 1 */
  wear?: number;
  /** Largest edge of a triangle inside a face, so that shade has somewhere to be written */
  grid?: number;
  light?: number;
}
/** One point of a profile that is turned: radius, place on the axis, wear, light */
export type Turn = readonly [r: number, a: number, wear?: number, light?: number];
export type Axis = 'x' | 'y' | 'z';

const UP = new Vector3(0, 1, 0);

/** The light version has no rounded edges and three sided pipes. Set by makeShape before it builds. */
let coarse = false;
export const lighten = (on: boolean): void => { coarse = on; };

/** Collects triangles with their normals and masks */
class Soup {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  /** Turns the triangle so that its front is where its normals point */
  tri(p: readonly Vector3[], n: readonly Vector3[], wear: readonly number[], light: readonly number[]): void {
    const face = p[1]!.clone().sub(p[0]!).cross(p[2]!.clone().sub(p[0]!));
    if (face.lengthSq() < 1e-14) return;
    const out = n[0]!.clone().add(n[1]!).add(n[2]!);
    const order = face.dot(out) >= 0 ? [0, 1, 2] : [0, 2, 1];
    for (const i of order) {
      this.pos.push(p[i]!.x, p[i]!.y, p[i]!.z);
      this.nor.push(n[i]!.x, n[i]!.y, n[i]!.z);
      this.col.push(wear[i]!, 0, light[i]!);
    }
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    return g;
  }
}

/** A point of a flat polygon moved d inwards from both of its edges */
function inset(poly: readonly Vector3[], n: Vector3, d: number): Vector3[] {
  return poly.map((p, i) => {
    const before = poly[(i + poly.length - 1) % poly.length]!, after = poly[(i + 1) % poly.length]!;
    const m1 = n.clone().cross(p.clone().sub(before).normalize()), m2 = n.clone().cross(after.clone().sub(p).normalize());
    return p.clone().addScaledVector(m1.clone().add(m2), d / Math.max(0.3, 1 + m1.dot(m2)));
  });
}
function newell(poly: readonly Vector3[]): Vector3 {
  const n = new Vector3();
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!;
    n.x += (p.y - q.y) * (p.z + q.z);
    n.y += (p.z - q.z) * (p.x + q.x);
    n.z += (p.x - q.x) * (p.y + q.y);
  });
  return n.normalize();
}
const key = (p: Vector3): string => `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;

/**
 * A convex solid from its faces, with chamfered edges whose normals run from one face to the other, so that light
 * sees a rounded edge.
 */
export function solid(faces: readonly (readonly V3[])[], e: Edge = {}): BufferGeometry {
  const polys = faces.map((f) => f.map((p) => v(p[0], p[1], p[2])));
  const middle = new Vector3();
  let count = 0;
  for (const f of polys) for (const p of f) { middle.add(p); count++; }
  middle.divideScalar(count);
  const soup = new Soup(), wear = e.wear ?? 1, light = e.light ?? 1;
  const normals = polys.map((f) => {
    const n = newell(f), c = f.reduce((s, p) => s.add(p), new Vector3()).divideScalar(f.length);
    if (n.dot(c.sub(middle)) >= 0) return n;
    f.reverse();
    return n.negate();
  });
  let shortest = Infinity;
  for (const f of polys) f.forEach((p, i) => { shortest = Math.min(shortest, p.distanceTo(f[(i + 1) % f.length]!)); });
  const bevel = coarse ? 0 : Math.min(e.bevel ?? 0.015, shortest * 0.3), band = coarse ? 0 : Math.min(e.band ?? 0, shortest * 0.3);
  const rim = band > 0 ? wear : wear * 0.45;
  const edges = new Map<string, { a: Vector3; b: Vector3; n: Vector3 }>(), corners = new Map<string, { p: Vector3; n: Vector3 }[]>();
  const tri = (p: Vector3[], n: Vector3, w: number[]): void => soup.tri(p, [n, n, n], w, [light, light, light]);
  // A four cornered face cut into squares of about `size`
  const cut = (q: Vector3[], n: Vector3, size: number): void => {
    const [a, b, c, d] = q as [Vector3, Vector3, Vector3, Vector3];
    const nu = Math.max(1, Math.round(a.distanceTo(b) / size)), nv = Math.max(1, Math.round(b.distanceTo(c) / size));
    const at = (u: number, w: number): Vector3 => a.clone().lerp(b, u).lerp(d.clone().lerp(c, u), w);
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const p = [at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv)];
        tri([p[0]!, p[1]!, p[2]!], n, [0, 0, 0]);
        tri([p[0]!, p[2]!, p[3]!], n, [0, 0, 0]);
      }
  };
  polys.forEach((poly, f) => {
    const n = normals[f]!, outer = bevel > 0 ? inset(poly, n, bevel) : poly, inner = band > 0 ? inset(poly, n, bevel + band) : outer;
    const k = poly.length;
    if (band > 0)
      for (let i = 0; i < k; i++) {
        const j = (i + 1) % k;
        tri([outer[i]!, outer[j]!, inner[j]!], n, [rim, rim, 0]);
        tri([outer[i]!, inner[j]!, inner[i]!], n, [rim, 0, 0]);
      }
    // Only what looks up gets more points: there things stand and throw their shade
    if (e.grid && k === 4 && n.y > 0.7) cut(inner, n, e.grid);
    else
      for (let i = 1; i + 1 < k; i++) {
        const w = band > 0 ? 0 : rim;
        tri([inner[0]!, inner[i]!, inner[i + 1]!], n, [w, w, w]);
      }
    if (bevel <= 0) return;
    for (let i = 0; i < k; i++) {
      const j = (i + 1) % k, a = key(poly[i]!), b = key(poly[j]!), id = a < b ? a + '|' + b : b + '|' + a;
      const mine = a < b ? { a: outer[i]!, b: outer[j]!, n } : { a: outer[j]!, b: outer[i]!, n };
      const other = edges.get(id);
      if (other) {
        soup.tri([mine.a, mine.b, other.b], [n, n, other.n], [rim, rim, rim], [light, light, light]);
        soup.tri([mine.a, other.b, other.a], [n, other.n, other.n], [rim, rim, rim], [light, light, light]);
      } else edges.set(id, mine);
      const list = corners.get(a) ?? [];
      list.push({ p: outer[i]!, n });
      corners.set(a, list);
    }
  });
  for (const list of corners.values()) {
    if (list.length < 3) continue;
    const c = list.reduce((s, q) => s.add(q.p), new Vector3()).divideScalar(list.length);
    const axis = list.reduce((s, q) => s.add(q.n), new Vector3()).normalize();
    const side = list[0]!.p.clone().sub(c).normalize(), other = axis.clone().cross(side);
    const at = (p: Vector3): number => { const d = p.clone().sub(c); return Math.atan2(d.dot(other), d.dot(side)); };
    list.sort((a, b) => at(a.p) - at(b.p));
    for (let i = 1; i + 1 < list.length; i++) {
      const [a, b, d] = [list[0]!, list[i]!, list[i + 1]!];
      soup.tri([a.p, b.p, d.p], [a.n, b.n, d.n], [wear, wear, wear], [light, light, light]);
    }
  }
  return soup.geometry();
}

/** Faces of a solid between two polygons with the same number of corners */
export function between(a: readonly V3[], b: readonly V3[]): V3[][] {
  return [[...a], [...b], ...a.map((p, i) => [p, a[(i + 1) % a.length]!, b[(i + 1) % a.length]!, b[i]!])];
}
/** A side view [x, y] pushed from z0 to z1. Must be convex. */
export function prism(side: readonly (readonly [number, number])[], z0: number, z1: number, e?: Edge): BufferGeometry {
  return solid(between(side.map(([x, y]) => [x, y, z0] as const), side.map(([x, y]) => [x, y, z1] as const)), e);
}
/** A side view [x, y, half width]: the same on both sides, the flanks may lean */
export function wedge(side: readonly (readonly [number, number, number])[], e?: Edge): BufferGeometry {
  return solid(between(side.map(([x, y, w]) => [x, y, -w] as const), side.map(([x, y, w]) => [x, y, w] as const)), e);
}
/** A plan view [x, z] from height y0 to y1; top: the same corners at y1 if the walls lean */
export function slab(plan: readonly (readonly [number, number])[], y0: number, y1: number, e?: Edge, top = plan): BufferGeometry {
  return solid(between(plan.map(([x, z]) => [x, y0, z] as const), top.map(([x, z]) => [x, y1, z] as const)), e);
}
export function box(x: number, y: number, z: number, sx: number, sy: number, sz: number, e: Edge = {}): BufferGeometry {
  const a = sx / 2, b = sy / 2, c = sz / 2;
  return slab([[x - a, z - c], [x + a, z - c], [x + a, z + c], [x - a, z + c]], y - b, y + b, { bevel: Math.min(sx, sy, sz) >= 0.1 && Math.max(sx, sy, sz) >= 0.24 ? 0.015 : 0, ...e });
}

/** A profile turned around an axis through `at`. Sharp corners stay sharp, gentle ones are smooth. */
export function lathe(profile: readonly Turn[], segments: number, axis: Axis, at: V3 = [0, 0, 0], from = 0, sweep = Math.PI * 2): BufferGeometry {
  const soup = new Soup();
  const flat = profile.slice(1).map((q, i) => {
    const p = profile[i]!, dr = q[0] - p[0], da = q[1] - p[1], l = Math.hypot(dr, da) || 1;
    return [da / l, -dr / l] as const;
  });
  const soft = (i: number, j: number): readonly [number, number] => {
    const a = flat[i]!, b = flat[j];
    if (!b || a[0] * b[0] + a[1] * b[1] < 0.75) return a;
    const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y);
    return [x / l, y / l];
  };
  const place = (r: number, a: number, t: number): Vector3 => {
    const c = Math.cos(t) * r, s = Math.sin(t) * r;
    if (axis === 'x') return v(a, c, s);
    if (axis === 'y') return v(c, a, s);
    return v(c, s, a);
  };
  const base = v(at[0], at[1], at[2]), full = sweep >= Math.PI * 2 - 1e-6;
  for (let i = 0; i + 1 < profile.length; i++) {
    const p = profile[i]!, q = profile[i + 1]!, n0 = soft(i, i - 1), n1 = soft(i, i + 1);
    for (let k = 0; k < segments; k++) {
      const t0 = from + (k / segments) * sweep, t1 = from + ((k + 1) / segments) * sweep;
      const P = [place(p[0], p[1], t0), place(q[0], q[1], t0), place(q[0], q[1], t1), place(p[0], p[1], t1)].map((x) => x.add(base));
      const N = [place(n0[0], n0[1], t0), place(n1[0], n1[1], t0), place(n1[0], n1[1], t1), place(n0[0], n0[1], t1)];
      const W = [p[2] ?? 0, q[2] ?? 0, q[2] ?? 0, p[2] ?? 0], L = [p[3] ?? 1, q[3] ?? 1, q[3] ?? 1, p[3] ?? 1];
      for (const c of [[0, 1, 2], [0, 2, 3]] as const) soup.tri(c.map((j) => P[j]!), c.map((j) => N[j]!), c.map((j) => W[j]!), c.map((j) => L[j]!));
    }
  }
  if (!full)
    for (const [t, side] of [[from, -1], [from + sweep, 1]] as const) {
      const n = place(1, 0, t + (side * Math.PI) / 2), pts = profile.map((p) => place(p[0], p[1], t).add(base));
      for (let i = 1; i + 1 < pts.length; i++) soup.tri([pts[0]!, pts[i]!, pts[i + 1]!], [n, n, n], [0.4, 0.4, 0.4], [1, 1, 1]);
    }
  return soup.geometry();
}

/** A round bar from a to b, closed at both ends */
export function rod(a: V3, b: V3, r: number, segments = 5, r1 = r, wear = 0.5): BufferGeometry {
  const from = v(...a), way = v(...b).sub(from), l = way.length();
  const g = lathe([[0, 0, wear], [r, 0, wear], [r1, l, wear], [0, l, wear]], segments, 'y');
  return g.applyMatrix4(new Matrix4().compose(from, new Quaternion().setFromUnitVectors(UP, way.normalize()), v(1, 1, 1)));
}
/** A bent bar through the points, with flat ends */
export function pipe(points: readonly V3[], r: number, round = 4, wear = 0.6): BufferGeometry {
  const segments = coarse ? 3 : round;
  const soup = new Soup(), pts = points.map((p) => v(...p));
  const rings = pts.map((p, i) => {
    const way = pts[Math.min(i + 1, pts.length - 1)]!.clone().sub(pts[Math.max(i - 1, 0)]!).normalize();
    const q = new Quaternion().setFromUnitVectors(UP, way);
    return Array.from({ length: segments }, (_, k) => {
      const t = (k / segments) * Math.PI * 2, n = v(Math.cos(t), 0, Math.sin(t)).applyQuaternion(q);
      return { p: p.clone().addScaledVector(n, r), n };
    });
  });
  const w = [wear, wear, wear], l = [1, 1, 1];
  for (let i = 0; i + 1 < rings.length; i++)
    for (let k = 0; k < segments; k++) {
      const a = rings[i]![k]!, b = rings[i]![(k + 1) % segments]!, c = rings[i + 1]![(k + 1) % segments]!, d = rings[i + 1]![k]!;
      soup.tri([a.p, b.p, c.p], [a.n, b.n, c.n], w, l);
      soup.tri([a.p, c.p, d.p], [a.n, c.n, d.n], w, l);
    }
  return soup.geometry();
}

/** A skin over closed rings with the same number of points, lowest first, with a lid on the last. For cast turrets. */
export function skin(rings: readonly { at: readonly V3[]; wear: number }[], e: { lid?: boolean; floor?: boolean; crease?: number } = {}): BufferGeometry {
  const soup = new Soup();
  const pts = rings.map((r) => r.at.map((p) => v(...p)));
  const tri = (p: Vector3[], w: number[], away: Vector3): void => {
    const n = p[1]!.clone().sub(p[0]!).cross(p[2]!.clone().sub(p[0]!)).normalize();
    if (n.dot(away) < 0) n.negate();
    soup.tri(p, [n, n, n], w, [1, 1, 1]);
  };
  const middle = (ring: Vector3[]): Vector3 => ring.reduce((s, p) => s.add(p), new Vector3()).divideScalar(ring.length);
  for (let i = 0; i + 1 < pts.length; i++) {
    const lo = pts[i]!, hi = pts[i + 1]!, c = middle(lo).lerp(middle(hi), 0.5), w0 = rings[i]!.wear, w1 = rings[i + 1]!.wear;
    for (let k = 0; k < lo.length; k++) {
      const j = (k + 1) % lo.length, away = lo[k]!.clone().add(hi[j]!).multiplyScalar(0.5).sub(c);
      // A ring that is pulled far in is the edge of the roof: its faces look up
      if (lo[k]!.distanceTo(hi[k]!) > Math.abs(hi[k]!.y - lo[k]!.y) * 1.5) away.set(away.x * 0.1, 1, away.z * 0.1);
      tri([lo[k]!, lo[j]!, hi[j]!], [w0, w0, w1], away);
      tri([lo[k]!, hi[j]!, hi[k]!], [w0, w1, w1], away);
    }
  }
  const close = (i: number, up: number): void => {
    const ring = pts[i]!, c = middle(ring), away = v(0, up, 0);
    const half = ring.map((p) => p.clone().lerp(c, 0.5));
    ring.forEach((p, k) => {
      const j = (k + 1) % ring.length;
      tri([p, ring[j]!, half[j]!], [0.2, 0.2, 0], away);
      tri([p, half[j]!, half[k]!], [0.2, 0, 0], away);
      tri([half[k]!, half[j]!, c], [0, 0, 0], away);
    });
  };
  if (e.lid !== false) close(pts.length - 1, 1);
  if (e.floor) close(0, -1);
  const g = soup.geometry(), out = toCreasedNormals(g, e.crease ?? 0.7);
  if (out !== g) g.dispose();
  return out;
}

/** Lists of geometry per slot */
export class Bin {
  private readonly lists = new Map<Slot, BufferGeometry[]>();
  add(slot: Slot, ...g: BufferGeometry[]): void {
    const list = this.lists.get(slot) ?? [];
    list.push(...g);
    this.lists.set(slot, list);
  }
  /** Adds everything twice, the second time mirrored to the other side of the tank */
  both(slot: Slot, make: (side: 1 | -1) => BufferGeometry | BufferGeometry[]): void {
    for (const side of [1, -1] as const) this.add(slot, ...[make(side)].flat());
  }
  piece(): Piece {
    const out: Piece = {};
    for (const slot of SLOTS) {
      const list = this.lists.get(slot);
      if (!list?.length) continue;
      out[slot] = mergeGeometries(list)!;
      list.forEach((g) => g.dispose());
    }
    this.lists.clear();
    return out;
  }
}

const CELL = 0.06;
/** Which cells of a grid have some surface in them */
export class Shade {
  private readonly filled = new Set<number>();
  private index(x: number, y: number, z: number): number {
    return (Math.floor(x / CELL) + 512) + (Math.floor(y / CELL) + 512) * 1024 + (Math.floor(z / CELL) + 512) * 1048576;
  }
  add(piece: Piece, dx = 0, dy = 0, dz = 0): void {
    for (const [slot, g] of Object.entries(piece)) {
      if (slot === 'decal') continue;
      const p = (g as BufferGeometry).getAttribute('position').array as Float32Array;
      for (let i = 0; i < p.length; i += 9) {
        const ux = p[i + 3]! - p[i]!, uy = p[i + 4]! - p[i + 1]!, uz = p[i + 5]! - p[i + 2]!;
        const wx = p[i + 6]! - p[i]!, wy = p[i + 7]! - p[i + 1]!, wz = p[i + 8]! - p[i + 2]!;
        const long = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, wx * wx + wy * wy + wz * wz));
        // Things thinner than a cell throw no shade
        const area = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
        if (area < 0.0008) continue;
        const n = Math.min(60, Math.ceil(long / (CELL * 0.8)));
        for (let a = 0; a <= n; a++)
          for (let b = 0; a + b <= n; b++)
            this.filled.add(this.index(p[i]! + (ux * a + wx * b) / n + dx, p[i + 1]! + (uy * a + wy * b) / n + dy, p[i + 2]! + (uz * a + wz * b) / n + dz));
      }
    }
  }
  /** 1 open to the sky, towards 0.25 deep in a corner */
  private light(px: number, py: number, pz: number, nx: number, ny: number, nz: number): number {
    const up = Math.abs(ny) < 0.9;
    let tx = up ? nz : 0, ty = up ? 0 : -nz, tz = up ? -nx : ny;
    const l = Math.hypot(tx, ty, tz);
    tx /= l; ty /= l; tz /= l;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    let lost = 0, all = 0;
    for (let k = 0; k < 9; k++) {
      const turn = k * 2.4, out = k === 0 ? 0 : k < 4 ? 0.65 : 0.92, along = Math.sqrt(1 - out * out);
      const c = Math.cos(turn) * out, s = Math.sin(turn) * out;
      const dx = nx * along + tx * c + bx * s, dy = ny * along + ty * c + by * s, dz = nz * along + tz * c + bz * s;
      // What looks down sees less anyway
      const weight = dy < -0.3 ? 0.5 : 1;
      all += weight;
      for (let t = 0.1; t < 0.62; t += 0.065) {
        const x = px + nx * 0.05 + dx * t, y = py + ny * 0.05 + dy * t, z = pz + nz * 0.05 + dz * t;
        if (y < 0 || this.filled.has(this.index(x, y, z))) {
          lost += weight * (1 - t);
          break;
        }
      }
    }
    return Math.max(0.2, 1 - (lost / all) * 1.15);
  }
  /**
   * Writes dust and shade into the masks of a piece that sits at dx/dy/dz of the tank, scales it from metres
   * and lays the textures on. What moves (wheels, links) gets no rays and the dust of one `height` all over,
   * so that nothing in its masks turns with it.
   */
  bake(piece: Piece, scale: number, dx = 0, dy = 0, dz = 0, height?: number): void {
    const seen = new Map<string, number>();
    for (const [slot, geometry] of Object.entries(piece)) {
      const g = geometry as BufferGeometry, p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color');
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
        const low = Math.max(0, Math.min(1, (1.45 - (height ?? y + dy)) / 1.25));
        const dust = Math.min(1, low ** 1.4 + (ny > 0.85 && height === undefined ? 0.12 : 0));
        let light = c.getZ(i);
        if (height === undefined && slot !== 'decal') {
          const id = `${Math.round(x * 50)},${Math.round(y * 50)},${Math.round(z * 50)},${Math.round(nx * 2)},${Math.round(ny * 2)},${Math.round(nz * 2)}`;
          let seenHere = seen.get(id);
          if (seenHere === undefined) seen.set(id, (seenHere = this.light(x + dx, y + dy, z + dz, nx, ny, nz)));
          light *= seenHere;
        }
        c.setXYZ(i, c.getX(i), dust, light);
      }
      if (slot !== 'decal') {
        const uv = new Float32Array(p.count * 2);
        // Box projection by the way each triangle looks
        for (let i = 0; i < p.count; i += 3) {
          const ax = Math.abs(n.getX(i) + n.getX(i + 1) + n.getX(i + 2)), ay = Math.abs(n.getY(i) + n.getY(i + 1) + n.getY(i + 2));
          const az = Math.abs(n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2));
          for (let j = i; j < i + 3; j++) {
            const x = p.getX(j) * scale, y = p.getY(j) * scale, z = p.getZ(j) * scale;
            if (ay >= ax && ay >= az) uv.set([x, z], j * 2);
            else if (ax >= az) uv.set([z, y], j * 2);
            else uv.set([x, y], j * 2);
          }
        }
        g.setAttribute('uv', new BufferAttribute(uv, 2));
      }
      g.scale(scale, scale, scale);
    }
  }
}

/**
 * A sheet for a number or a sign: `at(s, t)` gives the surface point for s to the right of who looks at it and t up,
 * both 0 to 1. half 0 takes the left half of the texture (the number), half 1 the right one (the sign).
 */
export function decal(half: 0 | 1, at: (s: number, t: number) => Vector3, normal: Vector3, columns = 1, rows = 1): BufferGeometry {
  const soup = new Soup(), uv: number[] = [];
  const lift = normal.clone().multiplyScalar(0.008);
  for (let i = 0; i < columns * rows; i++) {
    const s0 = (i % columns) / columns, s1 = s0 + 1 / columns, t0 = Math.floor(i / columns) / rows, t1 = t0 + 1 / rows;
    for (const tri of [[[s0, t0], [s1, t0], [s1, t1]], [[s0, t0], [s1, t1], [s0, t1]]] as const) {
      // With s to the viewer's right and t up the corners already turn the right way, so their order stays
      const before = soup.pos.length;
      soup.tri(tri.map(([s, t]) => at(s, t).add(lift)), [normal, normal, normal], [0, 0, 0], [1, 1, 1]);
      if (soup.pos.length > before) for (const [s, t] of tri) uv.push((half + s) / 2, t);
    }
  }
  const g = soup.geometry();
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  return g;
}
