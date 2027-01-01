/** Shared tools of both settings: chance by place, noise, textures computed in code, a geometry collector and the field wrapper */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DataTexture, EquirectangularReflectionMapping, Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter,
  Matrix4, Mesh, Object3D, RepeatWrapping, SRGBColorSpace, Vector3, type Material, type Texture,
} from 'three';
import { COLS, ROWS, SUGAR } from '../core/map';
import type { Frame } from '../core/frame';
import type { Around, Part } from '../scene/parts';

/** 0 to 1, always the same for the same numbers */
export function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul((c | 0) + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const LATTICE = 256;
let lattice: Float32Array | null = null;
/** Smooth value noise, 0 to 1. It repeats after `period` steps in both directions, which must divide 256. */
export function noise(x: number, y: number, period = LATTICE): number {
  if (!lattice) {
    lattice = new Float32Array(LATTICE * LATTICE);
    for (let i = 0; i < lattice.length; i++) lattice[i] = hash(i, 7);
  }
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, m = period - 1;
  const x0 = xi & m, x1 = (xi + 1) & m, y0 = (yi & m) * LATTICE, y1 = ((yi + 1) & m) * LATTICE;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = lattice[y0 + x0]!, b = lattice[y0 + x1]!, c = lattice[y1 + x0]!, d = lattice[y1 + x1]!;
  return a + (b - a) * u + (c - a + (a - b + d - c) * u) * v;
}
export function fbm(x: number, y: number, octaves: number, period = LATTICE): number {
  let sum = 0, size = 0.5;
  for (let i = 0; i < octaves; i++, size /= 2) {
    const f = 1 << i;
    sum += size * noise(x * f, y * f, Math.min(LATTICE, period * f));
  }
  return sum / (1 - size * 2);
}
export const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
export const smooth = (lo: number, hi: number, v: number): number => { const t = clamp((v - lo) / (hi - lo)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export type Rgb = readonly [number, number, number];
export const rgb = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
export const blend = (out: [number, number, number], to: Rgb, t: number): void => {
  out[0] += (to[0] - out[0]) * t; out[1] += (to[1] - out[1]) * t; out[2] += (to[2] - out[2]) * t;
};

/** Everything a setting has to give back in the end */
export class Kept {
  private readonly all: { dispose(): void }[] = [];
  keep<T extends { dispose(): void }>(t: T): T { this.all.push(t); return t; }
  dispose(): void { this.all.forEach((t) => t.dispose()); this.all.length = 0; }
}

function finish<T extends Texture>(t: T, colour: boolean, repeat: boolean): T {
  if (colour) t.colorSpace = SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
/** A texture from pixels. Row 0 is at v = 0. */
export function dataTexture(data: Uint8Array, w: number, h: number, colour: boolean, repeat = false): DataTexture {
  const t = new DataTexture(data, w, h);
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  return finish(t, colour, repeat);
}
/** Fills a picture pixel by pixel */
export function pixels(w: number, h: number, colour: boolean, repeat: boolean, at: (x: number, y: number, out: [number, number, number]) => void): DataTexture {
  const data = new Uint8Array(w * h * 4), out: [number, number, number] = [0, 0, 0];
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 4) {
      at(x, y, out);
      data[i] = clamp(out[0], 0, 255); data[i + 1] = clamp(out[1], 0, 255); data[i + 2] = clamp(out[2], 0, 255); data[i + 3] = 255;
    }
  return dataTexture(data, w, h, colour, repeat);
}
/** A normal map from heights, which wrap around at the edges. strength: slope for a height step of 1 between two pixels. */
export function normalMap(height: Float32Array, w: number, h: number, strength: number): DataTexture {
  return pixels(w, h, false, true, (x, y, out) => {
    const dx = (height[y * w + ((x + 1) % w)]! - height[y * w + ((x + w - 1) % w)]!) * strength;
    const dy = (height[((y + 1) % h) * w + x]! - height[((y + h - 1) % h) * w + x]!) * strength;
    const l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
    out[0] = 127.5 - dx * l; out[1] = 127.5 - dy * l; out[2] = 127.5 + l;
  });
}
export function heights(w: number, h: number, at: (x: number, y: number) => number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = at(x, y);
  return out;
}

export function sheet(w: number, h: number): { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return { canvas, g: canvas.getContext('2d')! };
}
export const canvasTexture = (canvas: HTMLCanvasElement, repeat = false): CanvasTexture => finish(new CanvasTexture(canvas), true, repeat);

/** What shiny things mirror: a sky or a room as one small picture all around. up: -1 straight down to 1 straight up, round: 0 to 1 */
export function surroundings(at: (round: number, up: number, out: [number, number, number]) => void): DataTexture {
  const w = 128, h = 64;
  const t = pixels(w, h, true, false, (x, y, out) => at(x / w, (y / (h - 1)) * 2 - 1, out));
  t.mapping = EquirectangularReflectionMapping;
  return t;
}

export type P = readonly [number, number, number];
/** Collects triangles with normal, uv and colour into one geometry */
export class Geo {
  private readonly at: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];

  get triangles(): number { return this.at.length / 9; }

  point(p: P, n: P, u: number, v: number, c: Color): void {
    this.at.push(p[0], p[1], p[2]); this.normals.push(n[0], n[1], n[2]); this.uvs.push(u, v); this.colors.push(c.r, c.g, c.b);
  }
  /** A flat rectangle a, b, c, d, counter-clockwise seen from the side the normal points to */
  quad(a: P, b: P, c: P, d: P, n: P, uv: (p: P) => readonly [number, number], color: Color, low = color): void {
    for (const p of [a, b, c, a, c, d]) this.point(p, n, ...uv(p), p === a || p === b ? low : color);
  }
  /** Takes over a geometry of three.js, moved by m, in one colour, and frees it. edge: the colour of everything that faces no axis, rounded edges. */
  add(source: BufferGeometry, m: Matrix4 | null, color: Color, uvScale = 1, edge = color): void {
    const g = source.index ? source.toNonIndexed() : source;
    if (m) g.applyMatrix4(m);
    const at = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv');
    for (let i = 0; i < at.count; i++) {
      this.at.push(at.getX(i), at.getY(i), at.getZ(i));
      this.normals.push(n.getX(i), n.getY(i), n.getZ(i));
      this.uvs.push(uv ? uv.getX(i) * uvScale : 0, uv ? uv.getY(i) * uvScale : 0);
      const c = Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))) < 0.93 ? edge : color;
      this.colors.push(c.r, c.g, c.b);
    }
    if (g !== source) source.dispose();
    g.dispose();
  }
  build(): BufferGeometry {
    const g = new BufferGeometry(), put = (name: string, list: number[], size: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(list), size));
    put('position', this.at, 3); put('normal', this.normals, 3); put('uv', this.uvs, 2); put('color', this.colors, 3);
    return g;
  }
}
/**
 * A white picture and a level normal map of one pixel. A material without them would need a shader program of its own, with
 * them it shares that of a textured one and looks the same. Geometry without uv reads the one pixel.
 */
export const blank = (): DataTexture => dataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, true);
export const level = (): DataTexture => dataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, false);

const UP = new Vector3(0, 1, 0);
/** A move to x, y, z after a turn around the upright axis */
export const place = (x: number, y: number, z: number, turn = 0): Matrix4 => new Matrix4().makeRotationAxis(UP, turn).setPosition(x, y, z);

export function solid<T extends Mesh>(mesh: T, name: string, group: Object3D, cast = true, receive = true): T {
  mesh.name = name;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  mesh.matrixAutoUpdate = false;
  group.add(mesh);
  return mesh;
}
/** A mesh whose geometry is made anew for every desk */
export function refill(mesh: Mesh, geo: Geo): void {
  mesh.geometry.dispose();
  mesh.geometry = geo.build();
  mesh.visible = geo.triangles > 0;
}

/** One thing on every tile of sugar. When one is blown away, all others stay as they are. */
export class Stacks {
  readonly mesh: InstancedMesh;
  private tiles: number[] = [];
  private readonly m = new Matrix4();
  private readonly shade = new Color();

  /** turns: how many quarter turns a stack can have. vary: how much darker some are. */
  constructor(geometry: BufferGeometry, material: Material, private readonly turns: number, private readonly vary: number) {
    this.mesh = new InstancedMesh(geometry, material, COLS * ROWS);
    // It reaches over the whole field anyway, and what is in it changes
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }
  private put(slot: number, tile: number): void {
    const turn = Math.floor(hash(tile, 3) * this.turns) * (Math.PI / 2);
    this.mesh.setMatrixAt(slot, this.m.makeRotationY(turn).setPosition((tile % COLS) + 0.5, 0, Math.floor(tile / COLS) + 0.5));
    this.mesh.setColorAt(slot, this.shade.setScalar(1 - hash(tile, 9) * this.vary));
  }
  private changed(): void {
    this.mesh.count = this.tiles.length;
    this.mesh.visible = this.tiles.length > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  fill(grid: string): void {
    this.tiles = [];
    for (let i = 0; i < grid.length; i++) if (Number(grid[i]) === SUGAR) this.tiles.push(i);
    this.tiles.forEach((tile, slot) => this.put(slot, tile));
    this.changed();
  }
  remove(grid: string): void {
    for (let slot = this.tiles.length - 1; slot >= 0; slot--) {
      if (grid[this.tiles[slot]!] !== '0') continue;
      const last = this.tiles.pop()!;
      if (slot < this.tiles.length) this.put(slot, (this.tiles[slot] = last));
    }
    this.changed();
  }
}

export interface Field {
  /** Everything that depends on the grid */
  build(grid: string): void;
  /** Only sugar is gone */
  remove(grid: string): void;
  low(low: boolean): void;
  /** Every frame, before anything is built */
  push?(frame: Frame): void;
  /** Every picture */
  update?(): void;
}
/** Is there less sugar than before, and nothing else different? */
function onlyGone(was: string, now: string): boolean {
  if (was.length !== now.length) return false;
  for (let i = 0; i < now.length; i++) if (now[i] !== was[i] && !(Number(was[i]) === SUGAR && now[i] === '0')) return false;
  return true;
}
export function fieldPart(around: Around, make: (group: Group, kept: Kept) => Field): Part {
  const group = new Group(), kept = new Kept(), field = make(group, kept);
  group.matrixAutoUpdate = false;
  let low = around.low(), grid = '';
  field.low(low);
  return {
    group,
    push(frame, clean) {
      field.push?.(frame);
      const next = frame.grid;
      if (!clean && next === grid) return;
      if (!clean && onlyGone(grid, next)) field.remove(next);
      else field.build(next);
      grid = next;
    },
    update() {
      field.update?.();
      if (around.low() === low) return;
      low = !low;
      field.low(low);
    },
    dispose() {
      group.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        ([] as Material[]).concat(o.material).forEach((m) => m.dispose());
        if (o instanceof InstancedMesh) o.dispose();
      });
      kept.dispose();
      group.clear();
    },
  };
}
