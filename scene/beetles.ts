/** The wind-up tin beetles: one group for every pose. Geometry and materials are shared, a picture only moves things. */
import {
  AddOperation, Color, DataTexture, DynamicDrawUsage, EquirectangularReflectionMapping, Group, InstancedMesh, LinearFilter, Matrix4, Mesh,
  MeshBasicMaterial, MeshPhongMaterial, SRGBColorSpace, Vector3, type BufferGeometry, type Material,
} from 'three';
import { KIND_IDS, KINDS, PLAYER } from '../core/content';
import { MAGAZINE_FADE, minesLeft, shotsLeft, type Frame } from '../core/frame';
import { buildCap, buildPlace, buildShapes, CAP_APART, CAP_Z, FIRST, keyAt, MID, PLACE, type Shapes, type Who } from './beetle-shapes';
import type { MakePart, Moment, Pose } from './parts';

/** Seconds a barrel takes to slide back into place, and how far it jumps */
const KICK = 0.14, BACK = 0.09;
const KEY_Y = 0.24;
const SEATS = 8;
/** A used place in the magazine: so much of the colour and of the size is left. One that changes grows by POP and flashes. */
const DIM = 0.13, SMALL = 0.82, POP = 0.35;
/** The same for the colours of a used cap */
const SPENT = 0.42;
const WHITE = new Color('#ffffff');

interface Beetle {
  who: number;
  color: string;
  /** The same for the magazine of a player */
  shade: Color;
  /** Shells and mines left as last seen, -1 before the first picture */
  shots: number;
  mines: number;
  /** Seconds that every place of the magazine and then every cap still flashes */
  flash: Float32Array;
  group: Group;
  hull: Group;
  turret: Mesh;
  key: Mesh;
  legs: readonly [Mesh, Mesh] | null;
  /** Everything that throws a shadow */
  solid: readonly Mesh[];
  kick: number;
  seen: number;
}

/** What the lacquer mirrors: a dim room with a warm lamp above and a cool window at one side. Painted once. */
function room(): DataTexture {
  const w = 64, h = 32, data = new Uint8Array(w * h * 4);
  const spot = (x: number, y: number, cx: number, cy: number, r: number): number => Math.max(0, 1 - Math.hypot(Math.min(Math.abs(x - cx), w - Math.abs(x - cx)), (y - cy) * 1.4) / r);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      // Row 0 is straight down, the last one straight up
      const sky = Math.max(0, y / (h - 1) - 0.45), lamp = spot(x, y, 14, 27, 9) ** 1.5, cool = spot(x, y, 44, 21, 8), more = spot(x, y, 58, 24, 5);
      data.set([8 + sky * 60 + lamp * 255 + cool * 50 + more * 150, 6 + sky * 50 + lamp * 225 + cool * 90 + more * 140, 14 + sky * 90 + lamp * 170 + cool * 170 + more * 120, 255].map((c) => Math.min(255, c)), (y * w + x) * 4);
    }
  const t = new DataTexture(data, w, h);
  t.mapping = EquirectangularReflectionMapping;
  t.colorSpace = SRGBColorSpace;
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

export const createBeetles: MakePart = (around) => {
  const group = new Group(), env = room(), all = new Map<number, Beetle>(), shapes = new Map<string, Shapes>(), kicks = new Set<number>();
  group.name = 'beetles';
  const lacquer = new MeshPhongMaterial({ vertexColors: true, specular: '#8d8679', shininess: 70, envMap: env, combine: AddOperation, reflectivity: 0.22 });
  const glass = lacquer.clone();
  glass.transparent = true;
  const brass = new MeshPhongMaterial({ vertexColors: true, specular: '#ffe6a0', shininess: 40, emissive: '#2a1c04', envMap: env, combine: AddOperation, reflectivity: 0.45 });
  // Magazine and caps around the players are marks, not tin: no lamp changes their colour, and no book covers them.
  // One draw call each for all players. They stay where they are on the desk while the beetle turns.
  const mark = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  function marks(name: string, geometry: BufferGeometry, most: number): InstancedMesh {
    const made = new InstancedMesh(geometry, mark, most);
    made.name = name;
    made.instanceMatrix.setUsage(DynamicDrawUsage);
    made.frustumCulled = false;
    made.renderOrder = 10;
    for (let i = 0; i < most; i++) made.setColorAt(i, WHITE);
    group.add(made);
    return made;
  }
  const rings = marks('rings', buildPlace(), SEATS * PLAYER.most), caps = marks('caps', buildCap(), SEATS * PLAYER.mines);
  // An instanced mesh has no weights of its own: a mesh that is never shown carries them. Writing them once makes the
  // texture that says which caps are used, before the first picture.
  const weights = new Mesh(caps.geometry), weight = weights.morphTargetInfluences!;
  for (let i = 0; i < SEATS * PLAYER.mines; i++) caps.setMorphAt(i, weights);
  rings.count = caps.count = 0;
  const spot = new Matrix4(), size = new Vector3(), shade = new Color();
  let picture = 0;

  const whoOf = (who: number): Who => (who < 0 ? 'player' : KIND_IDS[who]!);
  const colorOf = (who: number): string => (who < 0 ? around.colors()[-1 - who] ?? '#c9ced6' : KINDS[KIND_IDS[who]!].color);
  function shapesOf(who: number, color: string): Shapes {
    const name = whoOf(who), id = name + color;
    const made = shapes.get(id) ?? buildShapes(name, color);
    shapes.set(id, made);
    return made;
  }
  function mesh(name: string, geometry: BufferGeometry, material: Material, to: Group): Mesh {
    const m = new Mesh(geometry, material);
    m.name = name;
    to.add(m);
    return m;
  }
  function make(p: Pose): Beetle {
    const color = colorOf(p.who), s = shapesOf(p.who, color), own = new Group(), hull = new Group();
    own.name = 'beetle-' + p.id;
    hull.name = 'hull';
    own.add(hull);
    const body = mesh('body', s.body, s.clear ? glass : lacquer, hull);
    const legs = s.legs ? ([mesh('legsA', s.legs[0], lacquer, hull), mesh('legsB', s.legs[1], lacquer, hull)] as const) : null;
    const key = mesh('key', s.key, brass, hull);
    key.position.set(keyAt(whoOf(p.who)), KEY_Y, 0);
    const turret = mesh('turret', s.turret, lacquer, own);
    group.add(own);
    return { who: p.who, color, shade: new Color(color), shots: -1, mines: -1, flash: new Float32Array(PLAYER.most + PLAYER.mines), group: own, hull, turret, key, legs, solid: [body, turret, ...(legs ?? [])], kick: 0, seen: 0 };
  }
  /** A player has chosen another colour */
  function repaint(b: Beetle, color: string): void {
    const s = shapesOf(b.who, color);
    b.color = color;
    b.shade.set(color);
    (b.hull.getObjectByName('body') as Mesh).geometry = s.body;
    b.turret.geometry = s.turret;
  }
  function drop(id: number, b: Beetle): void {
    group.remove(b.group);
    all.delete(id);
  }

  function place(b: Beetle, p: Pose, m: Moment, shadows: boolean): void {
    b.group.visible = !p.hidden;
    b.kick = Math.max(0, b.kick - m.dt);
    if (kicks.has(p.id)) b.kick = KICK;
    b.group.position.set(p.x, 0, p.z);
    b.hull.rotation.y = -p.hull;
    const back = (b.kick / KICK) * BACK;
    b.turret.position.set(-Math.cos(p.horn) * back, 0, -Math.sin(p.horn) * back);
    b.turret.rotation.y = -p.horn;
    b.key.rotation.x = m.time * 3 + p.id;
    for (const part of b.solid) part.castShadow = shadows;
    if (!b.legs) return;
    // One set swings forward through the air while the other pushes
    const step = p.walked * 9;
    for (let i = 0; i < 2; i++) {
      const at = step + i * Math.PI;
      b.legs[i]!.position.set(Math.sin(at) * 0.07, Math.max(0, Math.cos(at)) * 0.045, 0);
    }
  }

  /** Starts the flash of every place between what was there and what is */
  function changed(b: Beetle, first: number, was: number, is: number, dt: number): void {
    if (was < 0) return;
    for (let i = Math.min(was, is); i < Math.max(was, is); i++) b.flash[first + i] = MAGAZINE_FADE + dt;
  }
  /** How white a place is now, 0 to 1 */
  function flashing(b: Beetle, i: number, dt: number): number {
    const left = (b.flash[i] = Math.max(0, b.flash[i]! - dt));
    return Math.min(1, left / MAGAZINE_FADE);
  }
  function magazine(b: Beetle, p: Pose, frame: Frame, dt: number): void {
    let shots: number = PLAYER.most, mines: number = PLAYER.mines;
    for (const t of frame.tanks) if (t[0] === p.id) { shots = shotsLeft(t); mines = minesLeft(t); }
    changed(b, 0, b.shots, shots, dt);
    changed(b, PLAYER.most, b.mines, mines, dt);
    b.shots = shots;
    b.mines = mines;
    for (let i = 0; i < PLAYER.most; i++) {
      const now = flashing(b, i, dt), full = i < shots, a = FIRST + i * PLACE, s = (full ? 1 : SMALL) + now * POP;
      spot.makeRotationY(-i * PLACE).scale(size.set(s, 1, s)).setPosition(p.x + Math.cos(a) * MID, 0.012, p.z + Math.sin(a) * MID);
      shade.copy(b.shade);
      if (!full) shade.multiplyScalar(DIM);
      rings.setMatrixAt(rings.count, spot);
      rings.setColorAt(rings.count++, shade.lerp(WHITE, now));
    }
    for (let i = 0; i < PLAYER.mines; i++) {
      const now = flashing(b, PLAYER.most + i, dt), full = i < mines, s = 1 + now * POP;
      spot.makeScale(s, 1, s).setPosition(p.x + (i - (PLAYER.mines - 1) / 2) * CAP_APART, 0.012, p.z + CAP_Z);
      shade.copy(WHITE);
      if (!full) shade.multiplyScalar(SPENT);
      caps.setMatrixAt(caps.count, spot);
      weight[0] = full ? 0 : 1;
      caps.setMorphAt(caps.count, weights);
      caps.setColorAt(caps.count++, shade.lerp(WHITE, now));
    }
  }

  return {
    group,
    push(frame, clean) {
      if (clean) {
        for (const [id, b] of all) drop(id, b);
        kicks.clear();
      }
      for (const [name, , , id] of frame.events) if (name === 'shot' || name === 'dart') kicks.add(id);
    },
    update(m) {
      const shadows = !around.low();
      picture++;
      rings.count = caps.count = 0;
      for (const p of m.poses) {
        let b = all.get(p.id);
        if (b && b.who !== p.who) { drop(p.id, b); b = undefined; }
        if (!b) { b = make(p); all.set(p.id, b); }
        const color = colorOf(p.who);
        if (b.color !== color) repaint(b, color);
        b.seen = picture;
        place(b, p, m, shadows);
        if (p.who < 0 && !p.hidden && rings.count < SEATS * PLAYER.most) magazine(b, p, m.frame, m.dt);
      }
      for (const x of [rings, caps]) x.instanceMatrix.needsUpdate = x.instanceColor!.needsUpdate = true;
      caps.morphTexture!.needsUpdate = true;
      kicks.clear();
      for (const [id, b] of all) if (b.seen !== picture) drop(id, b);
    },
    dispose() {
      for (const [id, b] of all) drop(id, b);
      for (const s of shapes.values()) for (const g of [s.body, s.key, s.turret, ...(s.legs ?? [])]) g.dispose();
      shapes.clear();
      for (const x of [rings, caps]) {
        group.remove(x);
        x.geometry.dispose();
        x.dispose();
      }
      for (const x of [lacquer, glass, brass, mark, env]) x.dispose();
    },
  };
};
