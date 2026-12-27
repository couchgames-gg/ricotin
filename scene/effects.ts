/** Everything in the 3D picture that is neither beetle nor desk: shells, mines, aim, what every event shows and what stays on the desk. */
import { Color, DoubleSide, Group, InstancedMesh, DynamicDrawUsage, MeshBasicMaterial, MeshLambertMaterial, BoxGeometry, Object3D, type BufferGeometry, type Material } from 'three';
import { KIND_IDS, KINDS, MINE } from '../core/content';
import type { Frame, TankFrame } from '../core/frame';
import { cellAt, BOOK, SUGAR } from '../core/map';
import type { Event, EventName } from '../core/world';
import { cap, dart, key, pellet, spring } from './effects-geo';
import { BEAD, BOX, CROSS, DOT, FLASH, RING, SOFT, Sprites } from './effects-sprites';
import { HEIGHT, type MakePart, type Moment } from './parts';

/** How high shells fly */
const FLY = 0.25;
const TIN = '#c9ced6', BRASS = '#e6c15a', WHITE = '#f4f6fb';
const FIRE = ['#fff2b0', '#ffb43c', '#ff6a2a'], SMOKE = ['#d9dde6', '#aeb4c2'], SPARK = ['#ffffff', '#fff0a0', '#ffc24a'], DUST = ['#8a8290', '#6a6472'];
/** Room in the pools. On weak devices half of it is used. */
const BITS = 640, EXTRA = 320, FEET = 2400, STAINS = 80, SHELLS = 128, MINES = 48, CHIPS = 160, LEFT = 32;

interface Bit {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  age: number; life: number; w: number; h: number; grow: number; angle: number;
  shape: number; r: number; g: number; b: number; a: number; add: number; flat: number;
  drag: number; fall: number;
  /** A circle that opens: w is how far it gets */
  opens: boolean;
}
interface Junk {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number; sx: number; sy: number; sz: number;
  w: number; h: number; d: number; rests: boolean;
}

/** An InstancedMesh with its colours in place, so that nothing is compiled anew later */
function many(geometry: BufferGeometry, material: Material, room: number, name: string): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, room), white = new Color(1, 1, 1);
  for (let i = 0; i < room; i++) mesh.setColorAt(i, white);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.count = 0;
  mesh.name = name;
  mesh.frustumCulled = false;
  return mesh;
}

/** Things that are thrown, bounce and then lie there */
class Heap {
  private readonly all: Junk[];
  private next = 0;
  private grid = '';
  private readonly o = new Object3D();
  constructor(readonly mesh: InstancedMesh) {
    this.all = Array.from({ length: mesh.instanceMatrix.count }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, sx: 0, sy: 0, sz: 0, w: 1, h: 1, d: 1, rests: true }));
  }
  clear(): void { this.mesh.count = 0; this.next = 0; }
  ground(grid: string): void { this.grid = grid; }
  throw(cap: number, x: number, y: number, z: number, speed: number, up: number, w: number, h: number, d: number, color: Color): void {
    if (this.next >= cap) this.next = 0;
    const i = this.next++, j = this.all[i]!, a = Math.random() * 6.283, v = speed * (0.35 + Math.random() * 0.65), spin = (): number => (Math.random() - 0.5) * 22;
    Object.assign(j, { x, y, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: up * (0.6 + Math.random() * 0.4), rx: spin(), ry: spin(), rz: spin(), sx: spin(), sy: spin(), sz: spin(), w, h, d, rests: false });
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
  /** lies: half its height, so that it does not sink into the desk */
  update(dt: number, lies: number): void {
    if (dt <= 0) return;
    for (let i = 0; i < this.mesh.count; i++) {
      const j = this.all[i]!;
      if (j.rests) continue;
      j.vy -= 14 * dt;
      j.x += j.vx * dt; j.y += j.vy * dt; j.z += j.vz * dt;
      j.rx += j.sx * dt; j.ry += j.sy * dt; j.rz += j.sz * dt;
      const c = cellAt(this.cells, j.x, j.z), floor = (c === BOOK || c === SUGAR ? HEIGHT : 0) + lies * j.h;
      if (j.y < floor && j.vy < 0) {
        j.y = floor;
        j.vy *= -0.45; j.vx *= 0.55; j.vz *= 0.55; j.sx *= 0.5; j.sy *= 0.5; j.sz *= 0.5;
        if (j.vy < 0.7) { j.rests = true; j.rx = 0; j.rz = 0; }
      }
      this.place(i, j);
    }
  }
  /** The tiles as numbers, made once for every new grid */
  private made = '';
  private tiles: number[] = [];
  private get cells(): number[] {
    if (this.made !== this.grid) { this.made = this.grid; this.tiles = Array.from(this.grid, Number); }
    return this.tiles;
  }
}

export const createEffects: MakePart = (around) => {
  const group = new Group();
  const marks = new Sprites(STAINS + FEET, 'marks', 1), bits = new Sprites(BITS + EXTRA, 'bits', 3);
  const lit = new MeshLambertMaterial({ side: DoubleSide }), baked = new MeshBasicMaterial({ vertexColors: true });
  const tinted = new MeshLambertMaterial({ vertexColors: true });
  const pellets = many(pellet(), baked, SHELLS, 'pellets'), darts = many(dart(), baked, SHELLS, 'darts'), caps = many(cap(), baked, MINES, 'caps');
  const chips = new Heap(many(new BoxGeometry(1, 1, 1), lit, CHIPS, 'chips'));
  const springs = new Heap(many(spring(), tinted, LEFT, 'springs')), keys = new Heap(many(key(), tinted, LEFT, 'keys'));
  const heaps = [chips, springs, keys];
  group.add(marks.mesh, pellets, darts, caps, ...heaps.map((h) => h.mesh), bits.mesh);

  // Colours in the linear space the shaders want, each made once
  const known = new Map<string, Color>();
  const paint = (hex: string): Color => {
    let c = known.get(hex);
    if (!c) known.set(hex, (c = new Color(hex)));
    return c;
  };
  const colorOf = (who: number): string => {
    const colors = around.colors();
    return who < 0 ? colors[(-1 - who) % colors.length] ?? TIN : KINDS[KIND_IDS[who]!].color;
  };
  const few = (n: number): number => (around.low() ? Math.ceil(n / 2) : n);

  // ---- short lived shapes

  const pool: Bit[] = Array.from({ length: BITS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 1, life: 0, w: 0, h: 0, grow: 0, angle: 0, shape: 0, r: 0, g: 0, b: 0, a: 0, add: 0, flat: 0, drag: 0, fall: 0, opens: false }));
  let oldest = 0, used = 0;
  function bit(x: number, y: number, z: number, size: number, life: number, color: string, shape: number): Bit {
    const cap = few(BITS);
    if (oldest >= cap) oldest = 0;
    const p = pool[oldest++]!, c = paint(color);
    used = Math.max(used, oldest);
    p.x = x; p.y = y; p.z = z; p.vx = 0; p.vy = 0; p.vz = 0; p.age = 0; p.life = life; p.w = size; p.h = size; p.grow = 0; p.angle = 0;
    p.shape = shape; p.r = c.r; p.g = c.g; p.b = c.b; p.a = 1; p.add = 0; p.flat = 0; p.drag = 3; p.fall = 0; p.opens = false;
    return p;
  }
  interface Spray { speed: number; life: number; size: number; colors: readonly string[]; grow?: number; glow?: boolean; up?: number; y?: number; alpha?: number }
  function spray(n: number, x: number, z: number, o: Spray): void {
    for (let i = 0, count = few(n); i < count; i++) {
      const a = Math.random() * 6.283, v = o.speed * (0.3 + Math.random() * 0.7);
      const p = bit(x, o.y ?? FLY, z, o.size * (0.6 + Math.random() * 0.6), o.life * (0.6 + Math.random() * 0.4), o.colors[i % o.colors.length]!, o.glow ? SOFT : DOT);
      p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.vy = (o.up ?? 0.5) * Math.random();
      p.grow = o.grow ?? 0; p.add = o.glow ? 0.9 : 0; p.a = o.alpha ?? (o.glow ? 0.95 : 0.6);
      if (!o.glow) p.shape = SOFT;
    }
  }
  /** Bright lines that fly and fall */
  function sparks(n: number, x: number, z: number, speed: number, life: number): void {
    for (let i = 0, count = few(n); i < count; i++) {
      const a = Math.random() * 6.283, v = speed * (0.4 + Math.random() * 0.6);
      const p = bit(x, FLY, z, 0.04, life * (0.6 + Math.random() * 0.7), SPARK[i % SPARK.length]!, DOT);
      p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.vy = Math.random() * 3; p.fall = 9;
      p.w = 0.1 + v * 0.035; p.h = 0.04; p.add = 0.6;
    }
  }
  /** Light without a lamp: a bright patch on the desk */
  function light(x: number, z: number, size: number, life: number, color: string, strength: number): void {
    const p = bit(x, 0.05, z, size, life, color, SOFT);
    p.add = 1; p.flat = 1; p.a = strength;
  }
  function flash(x: number, z: number, size: number, life: number, color: string): void {
    // High enough that the desk does not cut it off
    const p = bit(x, Math.max(FLY + 0.05, size * 0.55), z, size, life, color, FLASH);
    p.add = 0.8; p.angle = Math.random();
  }

  // ---- what stays

  let stain = 0, foot = 0;
  const walked = new Map<number, { x: number; z: number; d: number }>(), who = new Map<number, number>(), horns = new Map<number, number>();
  function mark(i: number, x: number, z: number, w: number, h: number, angle: number, shape: number, color: string, a: number, y = 0.012): void {
    const c = paint(color);
    marks.set(i, x, y, z, w, h, angle, shape, c.r, c.g, c.b, a, 0, 1);
    marks.count = Math.max(marks.count, i + 1);
    marks.upload(i);
  }
  function stained(x: number, z: number, size: number, shape: number, color: string, a: number, angle = Math.random() * 6.283, y?: number): void {
    mark(stain, x, z, size, size, angle, shape, color, a, y);
    stain = (stain + 1) % few(STAINS);
  }
  function soot(x: number, z: number, size: number): void {
    stained(x, z, size, SOFT, '#0a080e', 0.7, 0, 0.011);
    for (let i = 0, n = few(6); i < n; i++) {
      const a = Math.random() * 6.283, d = size * (0.35 + Math.random() * 0.45);
      stained(x + Math.cos(a) * d, z + Math.sin(a) * d, 0.1 + Math.random() * 0.16, SOFT, '#0a080e', 0.75);
    }
  }
  /** Little feet leave little marks, also the feet of those that nobody sees */
  function walk([id, , x, z, hull]: TankFrame): void {
    let s = walked.get(id);
    if (!s) walked.set(id, (s = { x, z, d: 0 }));
    const d = Math.hypot(x - s.x, z - s.z);
    s.x = x; s.z = z;
    if (d > 1) return;
    s.d += d;
    const step = around.low() ? 0.4 : 0.22;
    if (s.d < step) return;
    s.d %= step;
    for (let side = -1; side <= 1; side += 2) {
      const a = hull + (side * Math.PI) / 2;
      if (foot >= few(FEET)) foot = 0;
      mark(STAINS + foot++, x + Math.cos(a) * 0.32, z + Math.sin(a) * 0.32, 0.07, 0.045, hull, BOX, '#06181a', 0.5);
    }
  }

  // ---- events

  const tone = new Color();
  function chip(x: number, z: number, n: number, speed: number, up: number, size: number, colors: readonly string[], flat: number): void {
    for (let i = 0, count = few(n); i < count; i++) {
      const s = size * (0.6 + Math.random() * 0.8);
      chips.throw(few(CHIPS), x + (Math.random() - 0.5) * 0.3, FLY, z + (Math.random() - 0.5) * 0.3, speed, up, s, s * flat, s * (0.6 + Math.random() * 0.6), tone.set(colors[i % colors.length]!));
    }
  }
  function muzzle(x: number, z: number, id: number, big: number, colors: readonly string[]): void {
    const horn = horns.get(id) ?? 0;
    flash(x, z, 0.34 * big, 0.09, '#ffe9a0');
    light(x, z, 1.1 * big, 0.12, '#ffb860', 0.5);
    for (let i = 0, n = few(5); i < n; i++) {
      const a = horn + (Math.random() - 0.5) * 0.8, v = 1 + Math.random() * 2 * big;
      const p = bit(x, FLY, z, 0.1 * big, 0.25 + Math.random() * 0.15, colors[i % colors.length]!, SOFT);
      p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.grow = 0.35; p.a = 0.75; p.add = colors === FIRE ? 0.8 : 0;
    }
  }
  const show: Record<EventName, (x: number, z: number, id: number) => void> = {
    shot: (x, z, id) => muzzle(x, z, id, 1, SMOKE),
    dart: (x, z, id) => { muzzle(x, z, id, 1.35, FIRE); spray(4, x, z, { speed: 1.5, life: 0.4, size: 0.13, colors: SMOKE, grow: 0.4 }); },
    bounce: (x, z) => { flash(x, z, 0.3, 0.1, '#fff6c8'); sparks(7, x, z, 4, 0.22); light(x, z, 0.6, 0.12, '#ffe0a0', 0.4); },
    puff: (x, z) => { spray(9, x, z, { speed: 1.6, life: 0.4, size: 0.14, colors: SMOKE, grow: 0.45 }); sparks(3, x, z, 2.5, 0.2); },
    crumble: (x, z) => {
      spray(8, x, z, { speed: 2.2, life: 0.55, size: 0.2, colors: [WHITE, '#d5dcea'], grow: 0.6, y: HEIGHT });
      chip(x, z, 9, 2.6, 4, 0.17, [WHITE, '#d5dcea', '#ffffff'], 0.9);
    },
    boom: (x, z) => {
      around.shake(0.35);
      flash(x, z, 1.8, 0.14, '#fff4c0');
      light(x, z, MINE.blast * 1.25, 0.45, '#ff9a3c', 0.65);
      const ring = bit(x, 0.07, z, MINE.blast, 0.55, '#ffe9a8', RING);
      ring.opens = true; ring.flat = 1; ring.add = 0.35;
      spray(10, x, z, { speed: 2.5, life: 0.95, size: 0.34, colors: ['#4a4450', '#6a6472', '#8a8290'], grow: 0.65, up: 1.6, alpha: 0.7 });
      spray(26, x, z, { speed: 6, life: 0.45, size: 0.34, colors: FIRE, grow: 0.5, glow: true, up: 2 });
      sparks(30, x, z, 8, 0.45);
      chip(x, z, 7, 4, 5, 0.12, ['#c0392b', '#d8452e', '#ffe9b8'], 0.3);
      soot(x, z, 1.5);
    },
    dead: (x, z, id) => {
      const was = who.get(id), color = was === undefined ? TIN : colorOf(was);
      around.shake(0.25);
      flash(x, z, 1.2, 0.12, '#fff4c0');
      light(x, z, 2, 0.35, '#ff9a3c', 0.7);
      spray(6, x, z, { speed: 1.6, life: 0.8, size: 0.26, colors: DUST, grow: 0.5, up: 1.2 });
      spray(14, x, z, { speed: 4.5, life: 0.4, size: 0.24, colors: FIRE, grow: 0.3, glow: true, up: 1.5 });
      sparks(16, x, z, 6, 0.4);
      chip(x, z, 14, 3.6, 5, 0.19, [color, TIN, color, BRASS], 0.35);
      springs.throw(few(LEFT), x, 0.4, z, 1.6, 5.5, 1.15, 1.15, 1.15, tone.set(color));
      keys.throw(few(LEFT), x, 0.4, z, 2, 6.5, 1.3, 1.3, 1.3, tone.set('#ffffff'));
      stained(x, z, 0.85, SOFT, '#0a080e', 0.65, 0, 0.011);
      const turned = Math.PI * (Math.random() - 0.5) * 0.3;
      stained(x, z, 0.42, CROSS, '#120f1c', 0.8, turned);
      stained(x, z, 0.32, CROSS, color, 0.9, turned, 0.014);
    },
    mine: (x, z) => spray(6, x, z, { speed: 1.2, life: 0.4, size: 0.12, colors: DUST, grow: 0.3, y: 0.08 }),
    go: () => {}, clear: () => {}, down: () => {}, life: () => {},
  };
  const happen = ([name, x, z, id]: Event): void => show[name](x, z, id);

  // ---- per picture

  const o = new Object3D(), white = paint('#ffffff');
  let at = 0, trail = 0;
  /** A shape for this picture only */
  function now(x: number, y: number, z: number, w: number, h: number, angle: number, shape: number, color: Color, a: number, add: number, flat: number): void {
    if (at >= bits.room) return;
    bits.set(at++, x, y, z, w, h, angle, shape, color.r, color.g, color.b, a, add, flat);
  }
  const shade = paint('#000000'), flame = paint('#ff8a2a'), glint = paint('#cfe4ff'), warn = paint('#ff5b3a');

  function mines(m: Moment): void {
    const list = m.frame.mines, n = Math.min(MINES, list.length);
    for (let i = 0; i < n; i++) {
      const [id, x, z, about] = list[i]!, on = !!about && Math.sin(m.time * 26) > 0;
      o.position.set(x, 0, z); o.rotation.set(0, id * 2.4, 0); o.scale.setScalar(on ? 1.12 : 1);
      o.updateMatrix();
      caps.setMatrixAt(i, o.matrix);
      caps.setColorAt(i, on ? tone.setRGB(1.8, 3, 3) : white);
      now(x + 0.06, 0.02, z + 0.08, 0.48, 0.46, 0, SOFT, shade, 0.65, 0, 1);
      // High enough that the desk does not cut its lower edge off
      if (on) now(x, 0.45, z, 0.85, 0.85, 0, SOFT, warn, 0.85, 1, 0);
    }
    caps.count = n;
    caps.instanceMatrix.needsUpdate = true;
    caps.instanceColor!.needsUpdate = true;
  }

  function shells(m: Moment): void {
    const list = m.frame.shells, before = m.prev.shells;
    let round = 0, pointed = 0;
    trail += m.dt * (around.low() ? 16 : 32);
    const smoke = trail >= 1;
    trail %= 1;
    for (let i = 0; i < list.length; i++) {
      const s = list[i]!, [id, , , angle, isDart] = s;
      let old = s;
      for (let j = 0; j < before.length; j++) if (before[j]![0] === id) { old = before[j]!; break; }
      const x = old[1] + (s[1] - old[1]) * m.k, z = old[2] + (s[2] - old[2]) * m.k, c = Math.cos(angle), q = Math.sin(angle);
      const mesh = isDart ? darts : pellets, slot = isDart ? pointed : round;
      if (slot >= SHELLS) continue;
      o.position.set(x, FLY, z); o.rotation.set(0, -angle, 0); o.scale.setScalar(1);
      o.updateMatrix();
      mesh.setMatrixAt(slot, o.matrix);
      if (isDart) pointed++;
      else round++;
      now(x + 0.08, 0.02, z + 0.1, 0.36, 0.24, angle, SOFT, shade, 0.55, 0, 1);
      // A little light around it, so that it is found on anything dark
      if (isDart) now(x - c * 0.42, FLY, z - q * 0.42, 0.34 + 0.07 * Math.sin(m.time * 60 + id), 0.3, 0, SOFT, flame, 0.9, 0.85, 0);
      else now(x, FLY, z, 0.34, 0.34, 0, SOFT, glint, 0.28, 1, 0);
      if (!smoke) continue;
      const back = isDart ? 0.55 : 0.25;
      const p = bit(x - c * back, FLY, z - q * back, isDart ? 0.13 : 0.1, isDart ? 0.42 : 0.32, isDart ? '#d9b9a0' : '#c9ced6', SOFT);
      p.grow = 0.28; p.a = 0.65;
    }
    pellets.count = round; darts.count = pointed;
    pellets.instanceMatrix.needsUpdate = true; darts.instanceMatrix.needsUpdate = true;
  }

  function aims(m: Moment): void {
    const allowed = around.aims();
    for (const t of m.poses) {
      const seat = -1 - t.who;
      if (t.who >= 0 || (allowed && !allowed.has(seat))) continue;
      const color = paint(colorOf(t.who)), c = Math.cos(t.horn), q = Math.sin(t.horn);
      for (let i = 0; i < 9; i++) {
        const d = 1 + i * 0.42, r = 0.11 - i * 0.004;
        now(t.x + c * d, FLY, t.z + q * d, r, r, 0, BEAD, color, 0.95 - i * 0.075, 0, 0);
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
      p.vx *= slow; p.vz *= slow; p.vy = p.vy * slow - p.fall * dt;
      const t = p.age / p.life;
      let w = p.w + p.grow * p.age, h = p.h + p.grow * p.age, angle = p.angle;
      if (p.opens) w = h = p.w * (1 - (1 - Math.min(1, p.age / 0.3)) ** 3);
      // A spark points where it flies, as the camera sees it
      if (p.fall) angle = Math.atan2(p.vy * 0.5 - p.vz * 0.87, p.vx);
      if (at >= bits.room) return;
      bits.set(at++, p.x, p.y, p.z, w, h, angle, p.shape, p.r, p.g, p.b, p.a * Math.min(1, (1 - t) * (p.opens ? 2.2 : 1.6)), p.add, p.flat);
    }
  }

  function clear(): void {
    for (const p of pool) p.life = 0;
    oldest = used = stain = foot = 0;
    marks.count = 0; bits.count = 0;
    walked.clear(); who.clear(); horns.clear();
    for (const h of heaps) h.clear();
  }

  return {
    group,
    push(frame: Frame, clean: boolean): void {
      if (clean) { clear(); pellets.count = darts.count = caps.count = 0; }
      for (const h of heaps) h.ground(frame.grid);
      // Who is who stays known: a fallen beetle is not in its own frame any more
      for (const t of frame.tanks) { who.set(t[0], t[1]); horns.set(t[0], t[5]); walk(t); }
      for (const e of frame.events) happen(e);
    },
    update(m: Moment): void {
      at = 0;
      mines(m);
      shells(m);
      live(m.dt);
      aims(m);
      bits.count = at;
      bits.upload();
      chips.update(m.dt, 0.5);
      springs.update(m.dt, 0.13);
      keys.update(m.dt, 0.05);
    },
    dispose(): void {
      for (const mesh of [pellets, darts, caps, ...heaps.map((h) => h.mesh)]) { mesh.geometry.dispose(); mesh.dispose(); }
      for (const material of [lit, baked, tinted]) material.dispose();
      marks.dispose(); bits.dispose();
      group.clear();
    },
  };
};
