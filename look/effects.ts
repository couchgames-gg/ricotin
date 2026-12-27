/**
 * In place of scene/effects.ts for the realistic looks: tank shells, anti-tank mines, track prints, aim, what every event shows and what stays.
 * Everything is a miniature: smoke like cotton wool, parts of plastic or painted metal, no people.
 */
import { Color, DynamicDrawUsage, Group, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, type BufferGeometry, type Material } from 'three';
import { BODY, KIND_IDS, MINE } from '../core/content';
import type { Frame, TankFrame } from '../core/frame';
import { BOOK, cellAt, COLS, EMPTY, INK, ROWS, SUGAR, type Grid } from '../core/map';
import type { Event, EventName } from '../core/world';
import { HEIGHT, type Around, type MakePart, type Moment, type Part } from '../scene/parts';
import * as solid from './effects-geo';
import { DASH, DOT, FACING, FLASH, FLAT, PUFF, RING, SCORCH, SCRATCH, PENCIL, SOFT, Sprites, STREAK, TREAD, WALL, WAX } from './effects-sprites';
import type { LookId, TankId } from './kit';
import { makeShape } from './shapes';
import { ENEMY_TANKS, SIZE } from './tanks';

/** How high shells and the aim are: about the height of the guns */
const FLY = 0.37;
/** Room in the pools. On weak devices half of it is used. */
const BITS = 700, EXTRA = 420, TRACKS = 4200, STAINS = 140, SHELLS = 128, MINES = 48, FIRES = 12;
/** Strokes of grease pencil on the map, two for a cross, and places where a shell has just bounced */
const CROSSES = 64, BOUNCES = 16;
const CHIPS = 220, CLODS = 140, WHEELS = 48, LINKS = 64, HATCHES = 24, TURRETS = 16;
/** Way between two prints of a track, and seconds they stay */
const PRINT = 0.11, FADE = 18;

const FIRE = ['#fff0a8', '#ffab32', '#f0601c'], SPARK = ['#fffbe0', '#ffdc6a', '#ff9a30'];
/** Sparks that are still seen on light paper */
const HOT = ['#ff6a00', '#ffa012', '#d84800'];
/** Grease pencil for the cross, lead for the enemies' way, and fresh wood */
const RED = '#c4170c', LEAD = '#4a4844', FRESH = '#ffe2ac';
/** Plastic of the three tanks */
const PAINT: Record<TankId, string> = { sherman: '#59602f', t34: '#415636', tiger: '#a8905a' };

interface Look {
  smoke: readonly string[];
  /** The thin smoke behind a shell */
  trail: string;
  dark: readonly string[];
  ground: readonly string[];
  /** What flies out of a wall and out of broken sugar, in the diorama sandbags */
  wall: readonly string[];
  wallDust: readonly string[];
  sugar: readonly string[];
  sugarDust: readonly string[];
  earth: readonly string[];
  track: string;
  trackAlpha: number;
  scorch: string;
  /** Seconds a wreck burns */
  burn: number;
  /** How far a mine sinks into the ground */
  sunk: number;
  rough: number;
}
const LOOKS: Record<LookId, Look> = {
  // The map table of a planning room: paper, blocks of hardwood, stacks of light wooden cubes
  table: {
    smoke: ['#f4f1ea', '#ddd8ce'], trail: '#8f897d', dark: ['#8a857e', '#a8a29a', '#c4beb4'], ground: ['#d8ceb4', '#c9bea0'],
    wall: ['#d9a560', '#a8692f', '#f0cd92'], wallDust: ['#e6cfa6', '#d4b888'], sugar: ['#e8c48a', '#d9ae6e', '#f0d4a2', '#cfa062'], sugarDust: ['#eeddba', '#e0c998'],
    earth: ['#6b5a40', '#8a7654'], track: LEAD, trackAlpha: 0.55, scorch: '#1c1108', burn: 1.6, sunk: 0, rough: 0.55,
  },
  kit: {
    smoke: ['#eeebe4', '#d8d5cf'], trail: '#dcd9d3', dark: ['#5a5757', '#77737a', '#94909a'], ground: ['#b7b39c', '#c9c4ae'],
    wall: ['#efe4c8', '#d8c8a4', '#8c2f2a', '#f4ecd8'], wallDust: ['#e8dfc8', '#cfc4a8'], sugar: ['#ffffff', '#eef2fb', '#dfe6f2'], sugarDust: ['#ffffff', '#e4e9f4'],
    earth: ['#2f4a43', '#54594a', '#3c3c36', '#7b765e'], track: '#c8c3a4', trackAlpha: 0.22, scorch: '#0e0c0a', burn: 2.2, sunk: 0, rough: 0.45,
  },
  diorama: {
    smoke: ['#d9d2c6', '#beb6a8'], trail: '#77706a', dark: ['#35302c', '#514a44', '#6e665e'], ground: ['#9c805a', '#b59a70'],
    wall: ['#a4503a', '#8a3f30', '#c07a55', '#d9cdb8'], wallDust: ['#b98a70', '#cbb9a4'], sugar: ['#a8905f', '#8f7a50', '#c4ad7c'], sugarDust: ['#c9b283', '#b39c70'],
    earth: ['#59422a', '#6e5438', '#3f2f1f', '#8a7050'], track: '#2e2012', trackAlpha: 0.47, scorch: '#0c0805', burn: 5, sunk: 0.035, rough: 0.82,
  },
};

interface Bit {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  age: number; life: number; w: number; h: number; grow: number; angle: number; spin: number;
  shape: number; r: number; g: number; b: number; a: number; add: number; turned: number;
  drag: number; fall: number; rise: number;
  /** A circle that opens: w is how far it gets */
  opens: boolean;
}
interface Junk {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number; sx: number; sy: number; sz: number;
  w: number; h: number; d: number; lies: number; rests: boolean;
}
interface Fire { x: number; z: number; age: number; life: number; next: number }

/** An InstancedMesh with its colours in place, so that nothing is compiled anew later */
function many(geometry: BufferGeometry, material: Material, room: number, name: string): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, room), white = new Color(1, 1, 1);
  for (let i = 0; i < room; i++) mesh.setColorAt(i, white);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.count = 0;
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return mesh;
}

/** Things that are thrown, bounce and then lie there */
class Heap {
  private readonly all: Junk[];
  private next = 0;
  private readonly o = new Object3D();
  constructor(readonly mesh: InstancedMesh, private readonly cells: () => Grid) {
    this.all = Array.from({ length: mesh.instanceMatrix.count }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, sx: 0, sy: 0, sz: 0, w: 1, h: 1, d: 1, lies: 0, rests: true }));
  }
  clear(): void { this.mesh.count = 0; this.next = 0; }
  /** lies: how high its middle is when it lies flat */
  throw(cap: number, x: number, y: number, z: number, speed: number, up: number, w: number, h: number, d: number, lies: number, color: Color): void {
    if (this.next >= cap) this.next = 0;
    const i = this.next++, j = this.all[i]!, a = Math.random() * 6.283, v = speed * (0.35 + Math.random() * 0.65), spin = (): number => (Math.random() - 0.5) * 20;
    j.x = x; j.y = y; j.z = z; j.vx = Math.cos(a) * v; j.vz = Math.sin(a) * v; j.vy = up * (0.6 + Math.random() * 0.4);
    j.rx = spin(); j.ry = spin(); j.rz = spin(); j.sx = spin(); j.sy = spin(); j.sz = spin();
    j.w = w; j.h = h; j.d = d; j.lies = lies; j.rests = false;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    this.mesh.setColorAt(i, color);
    this.mesh.instanceColor!.needsUpdate = true;
    this.place(i, j);
  }
  private place(i: number, j: Junk): void {
    const o = this.o;
    o.position.set(j.x, j.y, j.z); o.rotation.set(j.rx, j.ry, j.rz); o.scale.set(j.w, j.h, j.d);
    o.updateMatrix();
    this.mesh.setMatrixAt(i, o.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  update(dt: number): void {
    if (dt <= 0) return;
    const grid = this.cells();
    for (let i = 0; i < this.mesh.count; i++) {
      const j = this.all[i]!;
      if (j.rests) continue;
      j.vy -= 12 * dt;
      const px = j.x, pz = j.z;
      j.x += j.vx * dt; j.y += j.vy * dt; j.z += j.vz * dt;
      j.rx += j.sx * dt; j.ry += j.sy * dt; j.rz += j.sz * dt;
      const c = cellAt(grid, j.x, j.z), high = c === BOOK || c === SUGAR ? HEIGHT : 0;
      // Against a wall from the side it falls back
      if (high && j.y < high - 0.12) { j.x = px; j.z = pz; j.vx *= -0.4; j.vz *= -0.4; }
      const floor = (high && j.y >= high - 0.12 ? high : 0) + j.lies;
      if (j.y < floor && j.vy < 0) {
        j.y = floor;
        j.vy *= -0.38; j.vx *= 0.5; j.vz *= 0.5; j.sx *= 0.45; j.sy *= 0.45; j.sz *= 0.45;
        if (j.vy < 0.6) { j.rests = true; j.rx = 0; j.rz = 0; }
      }
      this.place(i, j);
    }
  }
}

/** What is known about the three tanks, asked once when it is first needed */
const sizes = new Map<TankId, { trackAt: number; wide: number; muzzle: number; turretAt: number }>();
function sizeOf(id: TankId) {
  let found = sizes.get(id);
  if (found) return found;
  const s = makeShape(id);
  let wide = 0.09;
  const pieces = [s.hull, s.turret, s.gun, s.link, ...s.wheels.map((w) => w.piece)];
  for (const g of Object.values(s.link)) {
    g.computeBoundingBox();
    wide = g.boundingBox!.max.z - g.boundingBox!.min.z;
  }
  for (const piece of pieces) for (const g of Object.values(piece)) g.dispose();
  // The tanks on the table are drawn smaller than their shapes
  sizes.set(id, (found = { trackAt: s.trackAt * SIZE, wide: wide * SIZE, muzzle: s.muzzle * SIZE, turretAt: s.turretAt * SIZE }));
  return found;
}

/** tankOf: which tank a Pose.who drives, as in look/tanks.ts. Without it the players count as Sherman. */
export function createLookEffects(look: LookId, tankOf: (who: number) => TankId = (who) => (who < 0 ? 'sherman' : ENEMY_TANKS[KIND_IDS[who]!])): MakePart {
  return (around: Around): Part => create(LOOKS[look], look !== 'diorama', look === 'table', tankOf, around);
}

function create(style: Look, kit: boolean, table: boolean, tankOf: (who: number) => TankId, around: Around): Part {
  const group = new Group();
  const marks = new Sprites(STAINS + CROSSES + TRACKS, 'marks', 1), bits = new Sprites(BITS + EXTRA, 'bits', 3);
  // Shells are drawn after the smoke, so that nothing hides them
  const baked = new MeshBasicMaterial({ vertexColors: true, transparent: true });
  const plastic = new MeshStandardMaterial({ vertexColors: true, roughness: style.rough, metalness: kit ? 0.05 : 0.2 });
  const rubble = new MeshStandardMaterial({ roughness: style.rough, metalness: 0.05, flatShading: true });
  const steel = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2, emissive: kit ? '#0c0d08' : '#14150d' });
  const shells = many(solid.shell(), baked, SHELLS, 'shells'), mines = many(solid.mine(), steel, MINES, 'mines');
  shells.renderOrder = 4;
  shells.receiveShadow = false;
  let tiles: Grid = [], gridText = '';
  const cells = (): Grid => tiles;
  const heap = (g: BufferGeometry, m: Material, room: number, name: string): Heap => new Heap(many(g, m, room, name), cells);
  const chips = heap(solid.chip(), rubble, CHIPS, 'chips'), clods = table ? heap(solid.cube(), rubble, CLODS, 'cubes') : heap(solid.clod(), rubble, CLODS, 'clods');
  const wheels = heap(solid.wheel(), plastic, WHEELS, 'wheels'), links = heap(solid.links(), plastic, LINKS, 'links');
  const hatches = heap(solid.hatch(), plastic, HATCHES, 'hatches'), turrets = heap(solid.turret(), plastic, TURRETS, 'turrets');
  const heaps = [chips, clods, wheels, links, hatches, turrets];
  const casting = [turrets.mesh, wheels.mesh, links.mesh];
  if (table) casting.push(clods.mesh);
  group.add(marks.mesh, mines, ...heaps.map((h) => h.mesh), bits.mesh, shells);

  // Colours in the linear space the shaders want, each made once
  const known = new Map<string, Color>();
  const paint = (hex: string): Color => {
    let c = known.get(hex);
    if (!c) known.set(hex, (c = new Color(hex)));
    return c;
  };
  const few = (n: number): number => (around.low() ? Math.ceil(n / 2) : n);
  const any = (list: readonly string[]): string => list[Math.floor(Math.random() * list.length)]!;
  const between = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);

  // ---- short lived shapes

  const pool: Bit[] = Array.from({ length: BITS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 1, life: 0, w: 0, h: 0, grow: 0, angle: 0, spin: 0, shape: 0, r: 0, g: 0, b: 0, a: 0, add: 0, turned: 0, drag: 0, fall: 0, rise: 0, opens: false }));
  let oldest = 0, used = 0;
  function bit(x: number, y: number, z: number, size: number, life: number, color: string, shape: number): Bit {
    if (oldest >= few(BITS)) oldest = 0;
    const p = pool[oldest++]!, c = paint(color);
    used = Math.max(used, oldest);
    p.x = x; p.y = y; p.z = z; p.vx = 0; p.vy = 0; p.vz = 0; p.age = 0; p.life = life; p.w = size; p.h = size; p.grow = 0; p.angle = 0; p.spin = 0;
    p.shape = shape; p.r = c.r; p.g = c.g; p.b = c.b; p.a = 1; p.add = 0; p.turned = FACING; p.drag = 3; p.fall = 0; p.rise = 0; p.opens = false;
    return p;
  }
  interface Spray { speed: number; life: number; size: number; colors: readonly string[]; grow?: number; up?: number; y?: number; alpha?: number; rise?: number; glow?: boolean }
  /** Little balls of cotton wool */
  function puffs(n: number, x: number, z: number, o: Spray): void {
    for (let i = 0, count = few(n); i < count; i++) {
      const a = Math.random() * 6.283, v = o.speed * between(0.2, 1);
      const p = bit(x + Math.cos(a) * 0.05, o.y ?? FLY, z + Math.sin(a) * 0.05, o.size * between(0.65, 1.2), o.life * between(0.65, 1), o.colors[i % o.colors.length]!, PUFF);
      p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.vy = (o.up ?? 0.3) * Math.random();
      p.grow = o.grow ?? 0.2; p.a = o.alpha ?? 0.85; p.rise = o.rise ?? 0.1; p.angle = Math.random() * 6.283; p.spin = between(-0.8, 0.8);
      if (o.glow) p.add = 0.55;
    }
  }
  /** Bright lines that fly and fall */
  function sparks(n: number, x: number, y: number, z: number, speed: number, life: number): void {
    const colors = table ? HOT : SPARK;
    for (let i = 0, count = few(n); i < count; i++) {
      const a = Math.random() * 6.283, v = speed * between(0.35, 1);
      const p = bit(x, y, z, 0.03, life * between(0.6, 1.3), colors[i % colors.length]!, DOT);
      p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.vy = Math.random() * 2.5; p.fall = 9;
      p.w = 0.05 + v * 0.025; p.h = table ? 0.024 : 0.018; p.add = table ? 0.1 : 0.5;
    }
  }
  /** Light without a lamp: a bright patch on the ground */
  function glow(x: number, z: number, size: number, life: number, color: string, strength: number): void {
    const p = bit(x, 0.045, z, size, life, color, SOFT);
    p.add = 1; p.turned = FLAT; p.a = strength;
  }
  function flash(x: number, y: number, z: number, size: number, life: number): void {
    const out = bit(x, Math.max(y, size * 0.5), z, size, life, '#ff9020', FLASH);
    out.add = 0.55; out.angle = Math.random() * 6.283;
    const core = bit(x, Math.max(y, size * 0.5) + 0.01, z, size * 0.55, life * 0.8, '#ffe9a0', FLASH);
    core.add = 0.7; core.angle = Math.random() * 6.283;
  }

  // ---- what stays

  let clock = 0, stain = 0, print = 0, cross = 0;
  function mark(i: number, x: number, y: number, z: number, w: number, h: number, angle: number, shape: number, color: string, a: number, turned: number, life: number): void {
    const c = paint(color);
    marks.set(i, x, y, z, w, h, angle, shape, c.r, c.g, c.b, a, 0, turned, clock, life);
    marks.count = Math.max(marks.count, i + 1);
    marks.upload(i);
  }
  function stained(x: number, z: number, w: number, h: number, angle: number, shape: number, color: string, a: number, y = 0.011, turned = FLAT): void {
    mark(stain, x, y, z, w, h, angle, shape, color, a, turned, 0);
    stain = (stain + 1) % few(STAINS);
  }
  /** A burnt spot with a few rays around it */
  function scorch(x: number, z: number, size: number, rays: number): void {
    stained(x, z, size, size, Math.random() * 6.283, SCORCH, style.scorch, 0.82);
    stained(x, z, size * 0.55, size * 0.55, Math.random() * 6.283, SCORCH, style.scorch, 0.7, 0.012);
    for (let i = 0, n = few(rays); i < n; i++) {
      const a = Math.random() * 6.283, d = size * between(0.55, 0.9);
      stained(x + Math.cos(a) * d, z + Math.sin(a) * d, between(0.14, 0.3), between(0.04, 0.09), a, SCORCH, style.scorch, 0.7, 0.013);
    }
  }

  /** Where a tank was destroyed somebody strikes it out in red grease pencil */
  function strikeOut(x: number, z: number): void {
    const turned = between(-0.12, 0.12);
    for (let i = 0; i < 2; i++) {
      mark(STAINS + cross, x + between(-0.03, 0.03), 0.014, z + between(-0.03, 0.03), 0.52, 0.062, (i ? -0.785 : 0.785) + turned, WAX, RED, 0.95, FLAT, 0);
      cross = (cross + 1) % CROSSES;
    }
  }

  interface Trail { x: number; z: number; lx: number; lz: number; rx: number; rz: number }
  const trails = new Map<number, Trail>(), who = new Map<number, number>(), places = new Map<number, { x: number; z: number; hull: number; horn: number }>();
  function prints(x0: number, z0: number, x1: number, z1: number, wide: number): void {
    const d = Math.hypot(x1 - x0, z1 - z0);
    if (print >= few(TRACKS)) print = 0;
    mark(STAINS + CROSSES + print++, (x0 + x1) / 2, 0.008, (z0 + z1) / 2, d / 2 + 0.004, wide * 0.72, Math.atan2(z1 - z0, x1 - x0), TREAD, style.track, style.trackAlpha, FLAT, FADE);
  }
  /** On the map table somebody draws the way instead: one fine line, in the colour of the player, lead for the others */
  function line(x0: number, z0: number, x1: number, z1: number, w: number): void {
    const colors = around.colors(), own = w < 0 ? colors[(-1 - w) % colors.length] : undefined;
    if (print >= few(TRACKS)) print = 0;
    mark(STAINS + CROSSES + print++, (x0 + x1) / 2, 0.008, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + 0.003, 0.016, Math.atan2(z1 - z0, x1 - x0), PENCIL, own ?? style.track, own ? 0.72 : style.trackAlpha, FLAT, FADE);
  }
  /** Both tracks leave their print, also those of a tank that nobody sees */
  function drive([id, w, x, z, hull]: TankFrame): void {
    const size = sizeOf(tankOf(w)), apart = table ? 0 : size.trackAt, ox = -Math.sin(hull) * apart, oz = Math.cos(hull) * apart;
    let s = trails.get(id);
    if (!s || Math.hypot(x - s.x, z - s.z) > 1) {
      trails.set(id, { x, z, lx: x - ox, lz: z - oz, rx: x + ox, rz: z + oz });
      return;
    }
    s.x = x; s.z = z;
    // Each track for itself: in a turn the outer one goes further
    const step = around.low() ? PRINT * 2 : PRINT;
    if (table) {
      if (Math.hypot(x - s.lx, z - s.lz) >= step) { line(s.lx, s.lz, x, z, w); s.lx = x; s.lz = z; }
      return;
    }
    if (Math.hypot(x - ox - s.lx, z - oz - s.lz) >= step) { prints(s.lx, s.lz, x - ox, z - oz, size.wide); s.lx = x - ox; s.lz = z - oz; }
    if (Math.hypot(x + ox - s.rx, z + oz - s.rz) >= step) { prints(s.rx, s.rz, x + ox, z + oz, size.wide); s.rx = x + ox; s.rz = z + oz; }
  }

  // ---- events

  const tone = new Color();
  function scatter(into: Heap, room: number, n: number, x: number, z: number, speed: number, up: number, size: number, flat: number, colors: readonly string[]): void {
    for (let i = 0, count = few(n); i < count; i++) {
      const s = size * between(0.6, 1.4), h = s * flat;
      into.throw(few(room), x + between(-0.15, 0.15), 0.25, z + between(-0.15, 0.15), speed, up, s, h, s * between(0.6, 1.2), h * 0.5, tone.set(colors[i % colors.length]!));
    }
  }
  /** Parts of the tank itself, in their own shape */
  function part(into: Heap, room: number, n: number, x: number, z: number, speed: number, up: number, lies: number, color: string): void {
    for (let i = 0, count = few(n); i < count; i++) into.throw(few(room), x, 0.3 * SIZE, z, speed, up, SIZE, SIZE, SIZE, lies * SIZE, tone.set(color));
  }

  /** The wall a shell has just hit: its face, and how it runs */
  function face(x: number, z: number): { x: number; z: number; run: number; what: number } | null {
    let found: { x: number; z: number; run: number; what: number } | null = null, best = 0.25;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const cx = x + dx * 0.24, cz = z + dz * 0.24, what = cellAt(tiles, cx, cz);
      if (what === EMPTY || what === INK) continue;
      const edge = dx ? (dx > 0 ? Math.floor(cx) : Math.ceil(cx)) : dz > 0 ? Math.floor(cz) : Math.ceil(cz), far = Math.abs(edge - (dx ? x : z));
      if (far >= best) continue;
      best = far;
      const outside = cx < 0 || cz < 0 || cx >= COLS || cz >= ROWS;
      found = { x: dx ? edge - dx * 0.045 : x, z: dz ? edge - dz * 0.045 : z, run: dx ? Math.PI / 2 : 0, what: outside ? EMPTY : what };
    }
    return found;
  }
  /** Where a shell goes into or off a wall: sparks, a scar and some of what the wall is made of */
  function strike(x: number, z: number, hard: boolean): void {
    if (table) { wood(x, z, hard); return; }
    const wall = face(x, z);
    flash(x, FLY, z, hard ? 0.2 : 0.15, 0.09);
    sparks(hard ? 9 : 4, x, FLY, z, hard ? 3.5 : 2.2, 0.2);
    if (!wall) { puffs(3, x, z, { speed: 0.8, life: 0.45, size: 0.09, colors: style.smoke }); return; }
    const soft = wall.what === SUGAR, dust = soft ? style.sugarDust : style.wallDust;
    puffs(hard ? 4 : 7, wall.x, wall.z, { speed: 0.9, life: 0.55, size: 0.09, colors: dust, grow: 0.2 });
    scatter(chips, CHIPS, hard ? 3 : 7, wall.x, wall.z, 1.6, 2.2, soft ? 0.035 : 0.045, kit && !soft ? 0.2 : 0.7, soft ? style.sugar : style.wall);
    if (wall.what === EMPTY || (soft && !kit)) return;
    stained(wall.x, wall.z, 0.12, 0.1, wall.run, SCRATCH, hard ? '#1c1612' : '#0e0b09', 0.85, FLY, WALL);
  }

  /** Where a shell has just come off a wall: the way in and the way out, drawn faintly for a moment */
  const bounces = Array.from({ length: BOUNCES }, () => ({ x: 0, z: 0, in: 0, out: 0, age: 1 }));
  const flights = new Map<number, number>();
  let bounced = 0;
  function watch(frame: Frame): void {
    for (const [id, x, z, angle] of frame.shells) {
      const was = flights.get(id);
      flights.set(id, angle);
      if (was === undefined || Math.abs(was - angle) < 0.02) continue;
      const b = bounces[bounced]!;
      bounced = (bounced + 1) % BOUNCES;
      b.x = x; b.z = z; b.in = was; b.out = angle; b.age = 0;
    }
  }
  /** A shell on wood: a short clear spark, a ring that says where, a light dent and a chip or two */
  function wood(x: number, z: number, hard: boolean): void {
    const wall = face(x, z), big = hard ? 1 : 0.7;
    flash(x, FLY, z, 0.27 * big, 0.14);
    // Towards the camera along its line of sight: the same place in the picture, and the block does not cut it off
    const ring = bit(x, FLY + 0.42, z + 0.242, 0.32 * big, 0.42, '#ff9a08', RING);
    ring.opens = true; ring.a = 0.92;
    sparks(hard ? 9 : 4, x, FLY, z, 3.2 * big, 0.22);
    if (!wall) { puffs(3, x, z, { speed: 0.7, life: 0.4, size: 0.07, colors: style.smoke }); return; }
    const soft = wall.what === SUGAR;
    puffs(hard ? 2 : 4, wall.x, wall.z, { speed: 0.7, life: 0.45, size: 0.065, colors: style.wallDust, grow: 0.14, alpha: 0.75 });
    scatter(chips, CHIPS, hard ? 3 : 4, wall.x, wall.z, 1.5, 2.2, 0.05, 0.3, soft ? style.sugar : style.wall);
    if (wall.what !== EMPTY) stained(wall.x, wall.z, 0.11, 0.09, wall.run, SCRATCH, hard ? FRESH : '#3a2414', 0.95, FLY, WALL);
  }
  function bounceUp(dt: number): void {
    for (const b of bounces) {
      if (b.age >= 0.7) continue;
      b.age += dt;
      const fade = 0.75 * Math.min(1, Math.max(0, (0.7 - b.age) * 3));
      // The way out grows with the shell
      const out = Math.min(0.75, 0.08 + b.age * 5), into = 0.75;
      now(b.x - (Math.cos(b.in) * into) / 2, FLY - 0.02, b.z - (Math.sin(b.in) * into) / 2, into / 2, 0.032, b.in, STREAK, path, fade, 0, FLAT);
      now(b.x + (Math.cos(b.out) * out) / 2, FLY - 0.02, b.z + (Math.sin(b.out) * out) / 2, out / 2, 0.032, b.out + Math.PI, STREAK, path, fade, 0, FLAT);
    }
  }

  const fires: Fire[] = Array.from({ length: FIRES }, () => ({ x: 0, z: 0, age: 1, life: 0, next: 0 }));
  let fire = 0;
  function burn(x: number, z: number, life: number): void {
    const f = fires[fire]!;
    fire = (fire + 1) % FIRES;
    f.x = x; f.z = z; f.age = 0; f.life = life; f.next = 0.1;
  }

  function fired(id: number, x: number, z: number, quick: boolean): void {
    const t = places.get(id);
    let mx = x, mz = z, a = t?.horn ?? 0;
    if (t) {
      const size = sizeOf(tankOf(who.get(id) ?? -1));
      mx = t.x + Math.cos(t.hull) * size.turretAt + Math.cos(a) * size.muzzle;
      mz = t.z + Math.sin(t.hull) * size.turretAt + Math.sin(a) * size.muzzle;
    }
    const big = quick ? 1.3 : 1, c = Math.cos(a), q = Math.sin(a);
    flash(mx + c * 0.1, FLY, mz + q * 0.1, 0.26 * big, 0.09);
    glow(mx, mz, 0.8 * big, 0.12, '#ffb060', 0.4);
    // Cotton wool to the front and to both sides of the muzzle
    for (let i = 0, n = few(8); i < n; i++) {
      const to = a + (i < 3 ? (i % 2 ? 1.5 : -1.5) : between(-0.3, 0.3)), v = i < 3 ? between(0.5, 1) : between(0.6, 2.4) * big;
      const p = bit(mx, FLY, mz, between(0.05, 0.085) * big, between(0.35, 0.65), any(style.smoke), PUFF);
      p.vx = Math.cos(to) * v; p.vz = Math.sin(to) * v; p.grow = 0.18; p.a = 0.8; p.drag = 4.5; p.rise = 0.12; p.angle = Math.random() * 6.283;
    }
    // The blast raises a little dust in front of the tank
    puffs(4, mx + c * 0.12, mz + q * 0.12, { speed: 0.9, life: 0.7, size: 0.09, colors: style.ground, alpha: kit ? 0.4 : 0.6, y: 0.07, up: 0.1, rise: 0 });
  }

  /** On the map a mine goes off small: cotton wool, scorched paper, and a circle that says how far it reaches */
  function blast(x: number, z: number): void {
    flash(x, 0.4, z, 0.8, 0.16);
    glow(x, z, MINE.blast * 0.6, 0.3, '#ff9030', 0.25);
    const ring = bit(x, 0.06, z, MINE.blast, 0.75, '#e8861c', RING);
    ring.opens = true; ring.turned = FLAT; ring.a = 0.72;
    puffs(9, x, z, { speed: 1.8, life: 0.35, size: 0.15, colors: FIRE, grow: 0.2, glow: true, y: 0.2, up: 1 });
    puffs(14, x, z, { speed: 2.2, life: 1.2, size: 0.17, colors: style.smoke, grow: 0.18, up: 0.8, rise: 0.25, y: 0.2, alpha: 0.85 });
    puffs(5, x, z, { speed: 1, life: 1.4, size: 0.14, colors: style.dark, grow: 0.15, up: 0.8, rise: 0.3, alpha: 0.6 });
    sparks(12, x, 0.2, z, 4.5, 0.3);
    scatter(chips, CHIPS, 9, x, z, 2.8, 3.4, 0.06, 0.25, ['#4c5238', '#59603f', '#e6dcc0']);
    stained(x, z, 0.95, 0.95, Math.random() * 6.283, SCORCH, '#7a4a1c', 0.55, 0.01);
    scorch(x, z, 0.55, 8);
  }

  /** The stack flies apart: cubes that tumble and stay where they fall */
  function stackApart(x: number, z: number): void {
    for (let i = 0, n = few(13); i < n; i++) {
      // Smaller than those still stacked, so that loose ones are not taken for a wall
      const s = between(0.15, 0.18);
      clods.throw(few(CLODS), x + between(-0.3, 0.3), between(0.15, 0.5), z + between(-0.3, 0.3), 2.2, 3.4, s, s, s, s / 2, tone.set(any(style.sugar)));
    }
  }

  const show: Record<EventName, (x: number, z: number, id: number) => void> = {
    shot: (x, z, id) => fired(id, x, z, false),
    dart: (x, z, id) => fired(id, x, z, true),
    bounce: (x, z) => strike(x, z, true),
    puff: (x, z, id) => {
      // Two shells that meet do so in the air
      if (id < 0) { flash(x, FLY, z, 0.3, 0.1); sparks(14, x, FLY, z, 3.5, 0.25); puffs(6, x, z, { speed: 0.9, life: 0.55, size: 0.1, colors: style.smoke }); return; }
      strike(x, z, false);
    },
    crumble: (x, z) => {
      puffs(10, x, z, { speed: 1.3, life: 0.9, size: 0.17, colors: style.sugarDust, grow: 0.25, y: 0.4, alpha: 0.8 });
      if (table) { stackApart(x, z); return; }
      if (kit) {
        scatter(chips, CHIPS, 14, x, z, 2, 3.2, 0.09, 0.9, style.sugar);
        scatter(chips, CHIPS, 8, x, z, 2.4, 3, 0.04, 1, style.sugar);
      } else {
        // Burst sandbags and the sand out of them
        scatter(clods, CLODS, 6, x, z, 1.8, 3.4, 0.17, 0.5, style.sugar);
        scatter(clods, CLODS, 12, x, z, 2.4, 3, 0.045, 0.8, style.sugarDust);
      }
      stained(x, z, 0.55, 0.55, Math.random() * 6.283, SCORCH, kit ? '#f2f4fa' : '#b49c6c', kit ? 0.45 : 0.8, 0.01);
    },
    boom: (x, z) => {
      around.shake(0.35);
      if (table) { blast(x, z); return; }
      flash(x, 0.5, z, 1.5, 0.15);
      flash(x + 0.25, 0.45, z - 0.15, 0.8, 0.24);
      flash(x - 0.2, 0.6, z + 0.2, 0.7, 0.3);
      glow(x, z, MINE.blast * 0.85, 0.4, '#ff9030', 0.45);
      // Exactly as far as it kills
      const ring = bit(x, 0.06, z, MINE.blast, 0.75, '#ffe4a0', RING);
      ring.opens = true; ring.turned = FLAT; ring.add = 0.15;
      puffs(20, x, z, { speed: 3.4, life: 0.6, size: 0.24, colors: FIRE, grow: 0.3, glow: true, y: 0.22, up: 1.6 });
      puffs(12, x, z, { speed: 1.7, life: 1.5, size: 0.22, colors: style.dark, grow: 0.22, up: 1.2, alpha: 0.8, rise: 0.35, y: 0.25 });
      puffs(14, x, z, { speed: 4.5, life: 0.7, size: 0.14, colors: style.ground, alpha: 0.65, y: 0.08, up: 0.2, rise: 0 });
      sparks(22, x, 0.2, z, 6, 0.4);
      scatter(clods, CLODS, 18, x, z, 3.2, 4.2, 0.08, 0.7, style.earth);
      scatter(chips, CHIPS, 6, x, z, 3.6, 4.6, 0.09, 0.2, ['#4c5238', '#59603f', '#2b2d24']);
      scorch(x, z, 0.85, 12);
      burn(x, z, style.burn * 0.3);
    },
    dead: (x, z, id) => {
      const w = who.get(id) ?? -1, tank = tankOf(w), green = PAINT[tank];
      around.shake(0.25);
      flash(x, 0.45, z, 0.95, 0.13);
      glow(x, z, 1.7, 0.35, '#ff9030', 0.6);
      puffs(kit ? 7 : 12, x, z, { speed: 2, life: 0.4, size: 0.16, colors: FIRE, grow: 0.25, glow: true, y: 0.3, up: 1.2 });
      puffs(8, x, z, { speed: 1.1, life: 1.3, size: 0.17, colors: kit ? style.smoke : style.dark, grow: 0.2, up: 0.9, rise: 0.3, alpha: 0.7 });
      sparks(14, x, FLY, z, 4.5, 0.35);
      // It comes apart along its parts
      part(turrets, TURRETS, 1, x, z, 1.1, 3.8, 0.07, green);
      part(wheels, WHEELS, 5, x, z, 2.3, 3.2, 0.022, green);
      part(links, LINKS, 5, x, z, 2, 2.8, 0.012, kit ? '#35342f' : '#3d3229');
      part(hatches, HATCHES, 2, x, z, 2.4, 4.2, 0.012, green);
      scatter(chips, CHIPS, 9, x, z, 2.6, 3.8, 0.11 * SIZE, 0.18, [green, green, kit ? green : '#2a241c']);
      if (table) { scorch(x, z, BODY * 0.8, 3); strikeOut(x, z); } else scorch(x, z, BODY * 1.35, kit ? 6 : 10);
      // The burning goes on, in the kit only a thin thread of it
      burn(x, z, style.burn);
    },
    mine: (x, z) => puffs(5, x, z, { speed: 0.7, life: 0.5, size: 0.08, colors: style.ground, y: 0.06, alpha: 0.6 }),
    go: () => {}, clear: () => {}, down: () => {}, life: () => {},
  };
  const happen = ([name, x, z, id]: Event): void => show[name](x, z, id);

  // ---- per picture

  const o = new Object3D(), white = paint('#ffffff');
  let at = 0, trail = 0;
  /** A shape for this picture only */
  function now(x: number, y: number, z: number, w: number, h: number, angle: number, shape: number, color: Color, a: number, add: number, turned: number): void {
    if (at >= bits.room) return;
    bits.set(at++, x, y, z, w, h, angle, shape, color.r, color.g, color.b, a, add, turned);
  }
  const shade = paint('#000000'), ember = paint('#ff8420'), hot = paint('#ffc030'), warn = paint('#ff2a10'), pale = paint('#ffd070'), soil = paint(kit ? '#0a1210' : '#3a2a18'), flame = paint('#ff7a18'), path = paint('#c2560c');

  function fireUp(dt: number, time: number): void {
    for (let i = 0; i < FIRES; i++) {
      const f = fires[i]!;
      if (f.age >= f.life) continue;
      f.age += dt;
      f.next -= dt;
      const left = Math.max(0, 1 - f.age / f.life);
      if (f.next <= 0 && left > 0) {
        f.next += around.low() ? 0.22 : 0.11;
        const p = bit(f.x + between(-0.1, 0.1), 0.2, f.z + between(-0.1, 0.1), between(0.08, 0.12) * (0.7 + left * 0.5), between(1.1, 1.7), any(kit ? style.smoke : style.dark), PUFF);
        p.vx = between(0.02, 0.2); p.vz = between(-0.18, 0); p.vy = 0.45; p.rise = 0.15; p.drag = 0.6; p.grow = 0.11; p.a = (kit ? 0.6 : 0.7) * Math.min(1, left * 2.5); p.angle = Math.random() * 6.283; p.spin = between(-0.5, 0.5);
      }
      // A few small flames, only in the diorama
      if (kit || left < 0.15) continue;
      for (let k = 0; k < 3; k++) {
        const flick = Math.sin(time * (17 + k * 5) + i * 3 + k * 2);
        const size = (0.09 + 0.03 * flick) * Math.min(1, left * 2);
        now(f.x + Math.cos(k * 2.1 + i) * 0.14 + flick * 0.012, 0.16 + size * 0.5, f.z + Math.sin(k * 2.1 + i) * 0.11, size * 0.75, size * 1.25, flick * 0.25, FLASH, k ? flame : hot, 0.95, 0.5, FACING);
      }
      now(f.x, 0.035, f.z, 0.6, 0.6, 0, SOFT, ember, 0.3 * Math.min(1, left * 2), 1, FLAT);
    }
  }

  function mineUp(m: Moment): void {
    const list = m.frame.mines, n = Math.min(MINES, list.length);
    for (let i = 0; i < n; i++) {
      const [id, x, z, about] = list[i]!, on = !!about && Math.sin(m.time * 24) > 0;
      o.position.set(x, -style.sunk, z); o.rotation.set(0, id * 2.4, 0); o.scale.setScalar(on ? 1.1 : 1);
      o.updateMatrix();
      mines.setMatrixAt(i, o.matrix);
      mines.setColorAt(i, on ? tone.setRGB(6, 1.4, 0.8) : white);
      // Dug in: turned up earth around it. On the mat: only its shadow.
      if (kit) now(x + 0.07, 0.009, z + 0.05, 0.34, 0.34, 0, SOFT, shade, 0.6, 0, FLAT);
      else now(x, 0.009, z, 0.43, 0.41, id * 1.7, SCORCH, soil, 0.85, 0, FLAT);
      if (!about) continue;
      // It is about to go off
      const beat = (m.time * 1.9) % 1;
      now(x, 0.05, z, 0.3 + beat * 0.45, 0.3 + beat * 0.45, 0, RING, warn, 0.9 * (1 - beat), 0, FLAT);
      now(x, 0.16, z, on ? 0.45 : 0.28, on ? 0.45 : 0.28, 0, SOFT, warn, on ? 0.85 : 0.35, 0.55, FACING);
      if (on) now(x, 0.19, z, 0.12, 0.12, 0, FLASH, pale, 1, 0.5, FACING);
    }
    mines.count = n;
    mines.instanceMatrix.needsUpdate = true;
    mines.instanceColor!.needsUpdate = true;
  }

  function shellUp(m: Moment): void {
    const list = m.frame.shells, before = m.prev.shells;
    let n = 0;
    trail += m.dt * (around.low() ? 20 : 40);
    const smoke = trail >= 1;
    trail %= 1;
    for (let i = 0; i < list.length && n < SHELLS; i++) {
      const s = list[i]!, [id, , , angle, quick] = s;
      let old = s;
      for (let j = 0; j < before.length; j++) if (before[j]![0] === id) { old = before[j]!; break; }
      const x = old[1] + (s[1] - old[1]) * m.k, z = old[2] + (s[2] - old[2]) * m.k, c = Math.cos(angle), q = Math.sin(angle);
      o.position.set(x, FLY, z); o.rotation.set(0, -angle, 0); o.scale.setScalar(1);
      o.updateMatrix();
      shells.setMatrixAt(n++, o.matrix);
      now(x + 0.08, 0.014, z + 0.07, 0.24, 0.11, angle, SOFT, shade, 0.5, 0, FLAT);
      // The tracer at the back. The quick ones burn brightly and leave a long line.
      const long = quick ? 0.55 : 0.2, back = 0.18 + long;
      now(x - c * back, FLY - 0.006, z - q * back, long, quick ? 0.085 : 0.055, angle, STREAK, quick ? warn : ember, quick ? 1 : 0.85, quick ? 0.25 : 0.15, FLAT);
      const glowing = quick ? 0.2 + 0.03 * Math.sin(m.time * 60 + id) : 0.1;
      now(x - c * 0.24, FLY, z - q * 0.24, glowing, glowing, 0, SOFT, quick ? hot : ember, quick ? 0.95 : 0.75, 0.55, FACING);
      if (!smoke) continue;
      const far = quick ? 0.75 : 0.34;
      const p = bit(x - c * far, FLY, z - q * far, 0.045, quick ? 0.55 : 0.38, style.trail, PUFF);
      p.grow = 0.16; p.a = 0.5; p.rise = 0.08; p.angle = Math.random() * 6.283;
    }
    shells.count = n;
    shells.instanceMatrix.needsUpdate = true;
  }

  function aimUp(m: Moment): void {
    const allowed = around.aims(), colors = around.colors();
    for (const t of m.poses) {
      const seat = -1 - t.who;
      if (t.who >= 0 || (allowed && !allowed.has(seat))) continue;
      const color = paint(colors[seat % colors.length] ?? '#ffffff'), c = Math.cos(t.horn), q = Math.sin(t.horn), from = sizeOf(tankOf(t.who)).muzzle + 0.22;
      for (let i = 0; i < 9; i++) {
        const d = from + i * 0.34;
        now(t.x + c * d, FLY, t.z + q * d, table ? 0.12 : 0.11, table ? 0.05 : 0.038, t.horn, table ? WAX : DASH, color, 0.95 - i * 0.07, 0, FLAT);
      }
    }
  }

  function live(dt: number): void {
    for (let i = 0; i < used; i++) {
      const p = pool[i]!;
      if (p.age >= p.life) continue;
      p.age += dt;
      if (p.age >= p.life) continue;
      const slow = Math.max(0, 1 - p.drag * dt);
      p.x += p.vx * dt; p.y = Math.max(0.03, p.y + p.vy * dt); p.z += p.vz * dt;
      p.vx *= slow; p.vz *= slow; p.vy = p.vy * slow + (p.rise - p.fall) * dt;
      p.angle += p.spin * dt;
      const t = p.age / p.life;
      let w = p.w + p.grow * p.age, h = p.h + p.grow * p.age, angle = p.angle;
      if (p.opens) w = h = p.w * (1 - (1 - Math.min(1, p.age / 0.28)) ** 3);
      // A spark points where it flies, as the camera sees it
      if (p.fall) angle = Math.atan2(p.vy * 0.5 - p.vz * 0.87, p.vx);
      if (at >= bits.room) return;
      bits.set(at++, p.x, p.y, p.z, w, h, angle, p.shape, p.r, p.g, p.b, p.a * Math.min(1, (1 - t) * (p.opens ? 2.6 : 1.8)), p.add, p.turned);
    }
  }

  function clear(): void {
    for (const p of pool) p.life = 0;
    for (const f of fires) f.life = 0;
    oldest = used = stain = print = fire = cross = bounced = 0;
    for (const b of bounces) b.age = 1;
    flights.clear();
    marks.count = 0; bits.count = 0; shells.count = 0; mines.count = 0;
    trails.clear(); who.clear(); places.clear();
    for (const h of heaps) h.clear();
  }

  return {
    group,
    push(frame: Frame, clean: boolean): void {
      if (clean) clear();
      if (frame.grid !== gridText) { gridText = frame.grid; tiles = Array.from(gridText, Number); }
      // Who is who and where stays known: a destroyed tank is not in its own frame any more
      for (const t of frame.tanks) {
        who.set(t[0], t[1]);
        let p = places.get(t[0]);
        if (!p) places.set(t[0], (p = { x: 0, z: 0, hull: 0, horn: 0 }));
        p.x = t[2]; p.z = t[3]; p.hull = t[4]; p.horn = t[5];
        drive(t);
      }
      if (table) watch(frame);
      for (const e of frame.events) happen(e);
    },
    update(m: Moment): void {
      at = 0;
      clock += m.dt;
      marks.clock = clock;
      live(m.dt);
      bounceUp(m.dt);
      fireUp(m.dt, m.time);
      mineUp(m);
      // Tracers and aim come last: they lie on top of all smoke
      shellUp(m);
      aimUp(m);
      bits.count = at;
      bits.upload();
      for (const h of heaps) h.update(m.dt);
      for (const mesh of casting) mesh.castShadow = !around.low();
    },
    dispose(): void {
      for (const mesh of [shells, mines, ...heaps.map((h) => h.mesh)]) { mesh.geometry.dispose(); mesh.dispose(); }
      for (const material of [baked, plastic, rubble, steel]) material.dispose();
      marks.dispose(); bits.dispose();
      group.clear();
    },
  };
}
