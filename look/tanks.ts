/**
 * Real tanks in place of the tin beetles: shape (look/shapes.ts) and paint (look/dress.ts) put together and moved by the poses.
 * The hull follows Pose.hull, turret and gun Pose.horn, wheels and track links roll by the way the tank really goes.
 * The marks for shells and mines left belong to the game and are those of scene/beetles.ts, only finer.
 */
import {
  Box3, BoxGeometry, Color, DataTexture, DynamicDrawUsage, Group, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, Object3D,
  PlaneGeometry, RingGeometry, BufferAttribute, Vector3, type BufferGeometry, type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KIND_IDS, MUZZLE, PLAYER, type KindId } from '../core/content';
import { MAGAZINE_FADE, minesLeft, shotsLeft, type Frame } from '../core/frame';
import { buildCap, CAP_APART, CAP_Z, FIRST, MID, PLACE } from '../scene/beetle-shapes';
import type { Around, MakePart, Moment, Part, Pose } from '../scene/parts';
import { SLOTS, type Dress, type LookId, type MakeShape, type Piece, type Slot, type TankId, type TankShape } from './kit';

/**
 * The models of look/shapes.ts are larger than the circle of the rules (radius 0.43). All tanks are made this much smaller,
 * so that the hull of the Tiger is 0.88 long and does not go into walls. Whatever takes a length from a shape takes this with it.
 */
export const SIZE = 0.765;
/** Which tank an enemy of a kind drives: the quick and dangerous ones get the heavy one more often */
export const ENEMY_TANKS: Record<KindId, TankId> = {
  tack: 't34', crank: 't34', crumb: 'sherman', needle: 'tiger', trio: 'sherman', prism: 'tiger', hornet: 't34', moth: 'sherman', stag: 'tiger',
};
/** The usual mapping of Pose.who, with one tank for all players */
export const tankMap = (players: () => TankId) => (who: number): TankId => (who < 0 ? players() : ENEMY_TANKS[KIND_IDS[who]!]);

export interface TankParts {
  shape: MakeShape;
  dress: Dress;
  tankOf: (who: number) => TankId;
  /** false: no marks around the players, for a tank on show */
  marks?: boolean;
  /** How large the tanks are against their shapes, SIZE where nothing is said. A tank on show can be as large as it is. */
  size?: number;
  /** A lighter model of the same tank, for when it is small in the picture: see far */
  coarse?: MakeShape;
  /** True while the tanks are only seen from far away: the lighter model, links as plain blocks, fewer shadows */
  far?: () => boolean;
}

/** Seconds a gun takes to come back, how far it jumps, and the part of the time in which it goes back */
const KICK = 0.22, BACK = 0.075, OUT = 0.12;
/** The hull on its springs: stiffness, damping, how much a change of speed or a shot tips it, and the most */
const SPRING = 190, DAMP = 11, TIP = 0.11, SHOT_TIP = 0.22, MOST_TIP = 0.045;
/** A longer step than this in one picture is a jump to another place, not driving */
const JUMP = 0.8;
const SEATS = 8;
const DIM = 0.2, SMALL = 0.84, POP = 0.35, SPENT = 0.42, CAP_SIZE = 0.82;
/** Half the width of the ring, of its dark edge, and the gap between two places in radians */
const BAND = 0.036, RIM = 0.018, GAP = 0.15;
const WHITE = new Color('#ffffff');

/** One draw call: the same piece of the same tank in the same paint, for every tank that has it */
interface Batch { mesh: InstancedMesh; used: number }
/** Where the copies of one geometry go: once at a node, or at many places around it */
interface Placed { batch: Batch; node: Object3D; local: Matrix4[] | null }
interface Rolling { local: Matrix4[]; at: readonly (readonly [number, number, number])[]; radius: number }
interface Vehicle {
  who: number;
  tank: TankId;
  color: string | null;
  shape: TankShape;
  /** See rollSign */
  sign: 1 | -1;
  root: Group;
  base: Group;
  body: Group;
  turret: Group;
  gun: Group;
  wheels: Rolling[];
  links: Matrix4[];
  placed: Placed[];
  /** Way the left and the right track have gone */
  left: number;
  right: number;
  /** As in the picture before, null before the first */
  last: { x: number; z: number; hull: number } | null;
  speed: number;
  pitch: number;
  tip: number;
  kick: number;
  shade: Color;
  shots: number;
  mines: number;
  flash: Float32Array;
  seen: number;
}

const mod = (v: number, by: number): number => ((v % by) + by) % by;
const turn = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** How far the muzzle is from the middle of the tank along the gun, in tiles */
export function muzzleAhead(shape: Pick<TankShape, 'muzzle' | 'turretAt'>, size: number, hull: number, horn: number): number {
  return (shape.turretAt * Math.cos(horn - hull) + shape.muzzle) * size;
}

/** Over so many tiles of its way a new shell goes from the muzzle of its gun to where the rules have it */
const CATCH_UP = 1.2;

/**
 * Shells begin MUZZLE from the middle of a tank, wherever its gun ends. This moves the young ones of a picture along their way,
 * so that they leave the real muzzle and then are where the rules say. The rules and the frames stay as they are.
 */
export function fromMuzzles(tankOf: (who: number) => TankId, shapeOf: (tank: TankId) => Pick<TankShape, 'muzzle' | 'turretAt'>) {
  const born = new Map<number, { x: number; y: number; ahead: number }>();
  return (frame: Frame): Frame => {
    const there = new Set<number>();
    const shells = frame.shells.map((shell): Frame['shells'][number] => {
      const [id, x, y, angle, dart] = shell, c = Math.cos(angle), q = Math.sin(angle);
      there.add(id);
      let b = born.get(id);
      if (!b) {
        // Who has fired it: the tank that stands closest to where its barrel would be
        let near = 0.5, ahead = 0;
        for (const [, who, tx, ty, hull, horn] of frame.tanks) {
          const off = Math.hypot(tx + c * MUZZLE - x, ty + q * MUZZLE - y);
          if (off < near) { near = off; ahead = muzzleAhead(shapeOf(tankOf(who)), SIZE, hull, horn) - MUZZLE; }
        }
        born.set(id, (b = { x, y, ahead }));
      }
      const left = Math.max(0, 1 - Math.hypot(x - b.x, y - b.y) / CATCH_UP) * b.ahead;
      return left ? [id, x + c * left, y + q * left, angle, dart] : shell;
    });
    for (const id of born.keys()) if (!there.has(id)) born.delete(id);
    return { ...frame, shells };
  };
}

/** 1 or -1: whether links have to go up or down the path so that the lower ones stay on the ground while driving forward */
export function rollSign(shape: Pick<TankShape, 'path' | 'around'>): 1 | -1 {
  const n = 64;
  let area = 0, a = shape.path(0);
  for (let i = 1; i <= n; i++) {
    const b = shape.path(mod((i / n) * shape.around, shape.around));
    area += a.x * b.y - b.x * a.y;
    a = b;
  }
  // Clockwise, seen with x to the right and y up: at the bottom more way goes backwards
  return area < 0 ? 1 : -1;
}

/** How far the gun is out of place, t seconds before it is back */
export function recoil(t: number): number {
  if (t <= 0) return 0;
  const gone = 1 - t / KICK;
  return gone < OUT ? (gone / OUT) * BACK : BACK * (1 - (gone - OUT) / (1 - OUT)) ** 2;
}

/** A soft rounded rectangle, the dark right under a tank */
function contactTexture(): DataTexture {
  const n = 48, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = Math.abs((x + 0.5) / n - 0.5) * 2, v = Math.abs((y + 0.5) / n - 0.5) * 2;
      const d = Math.hypot(Math.max(0, u - 0.5), Math.max(0, v - 0.5)) / 0.5;
      data.set([0, 0, 0, Math.round(255 * Math.max(0, 1 - d) ** 1.5)], (y * n + x) * 4);
    }
  const t = new DataTexture(data, n, n);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** One place of the ring with its own middle at 0/0: a white face on a dark edge, the colour of the instance tints the face */
function buildPlace(): BufferGeometry {
  const arc = (half: number, spare: number, shade: number, y: number): BufferGeometry => {
    const g = new RingGeometry(MID - half, MID + half, 12, 1, -(FIRST + PLACE / 2 - spare), PLACE - spare * 2).rotateX(-Math.PI / 2).translate(0, y, 0);
    g.setAttribute('color', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(shade), 3));
    return g;
  };
  const layers = [arc(BAND + RIM, GAP / 2 - RIM / MID, 0, 0), arc(BAND, GAP / 2, 1, 0.0005)];
  const made = mergeGeometries(layers)!;
  layers.forEach((g) => g.dispose());
  return made.translate(-Math.cos(FIRST) * MID, 0, -Math.sin(FIRST) * MID);
}

/** A track link as a plain block with the same masks: from far away a link is not two pixels long */
function block(link: Piece): Piece {
  const whole = Object.values(link), box = new Box3(), mask = [0, 0, 0];
  let n = 0;
  for (const g of whole) {
    g.computeBoundingBox();
    box.union(g.boundingBox!);
    const color = g.getAttribute('color');
    for (let i = 0; i < color.count; i++) { mask[0]! += color.getX(i); mask[1]! += color.getY(i); mask[2]! += color.getZ(i); n++; }
  }
  const size = box.getSize(new Vector3()), middle = box.getCenter(new Vector3());
  const made = new BoxGeometry(size.x * 0.82, size.y * 0.55, size.z).translate(middle.x, middle.y, middle.z);
  const color = new BufferAttribute(new Float32Array(made.getAttribute('position').count * 3), 3);
  for (let i = 0; i < color.count; i++) color.setXYZ(i, mask[0]! / n, mask[1]! / n, mask[2]! / n);
  made.setAttribute('color', color);
  return { steel: made };
}

/**
 * The same tank for far away: the links as blocks, and the wheels part of the hull, where nobody sees whether they turn.
 * That saves a draw call for every kind of wheel.
 */
function reduce(shape: TankShape): TankShape {
  const hull: Piece = {};
  for (const slot of SLOTS) {
    const all = [...(shape.hull[slot] ? [shape.hull[slot]!] : []), ...shape.wheels.flatMap((w) => (w.piece[slot] ? w.at.map(([x, y, z]) => w.piece[slot]!.clone().translate(x, y, z)) : []))];
    if (!all.length) continue;
    const flat = all.map((g) => (g.index ? g.toNonIndexed() : g.clone()));
    hull[slot] = mergeGeometries(flat)!;
    for (const g of [...flat, ...all]) g.dispose();
  }
  for (const piece of [shape.link, ...shape.wheels.map((w) => w.piece)]) for (const g of Object.values(piece)) g.dispose();
  return { ...shape, hull, wheels: [], link: block(shape.link) };
}

/** Magazine and mines of the players: two draw calls for all of them */
function buildMarks(group: Group) {
  const material = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const many = (name: string, geometry: BufferGeometry, most: number): InstancedMesh => {
    const made = new InstancedMesh(geometry, material, most);
    made.name = name;
    made.instanceMatrix.setUsage(DynamicDrawUsage);
    made.frustumCulled = false;
    made.renderOrder = 10;
    for (let i = 0; i < most; i++) made.setColorAt(i, WHITE);
    group.add(made);
    return made;
  };
  const rings = many('rings', buildPlace(), SEATS * PLAYER.most), caps = many('caps', buildCap(), SEATS * PLAYER.mines);
  // As in scene/beetles.ts: a mesh that is never shown carries the weight that says whether a cap is used
  const weights = new Mesh(caps.geometry), weight = weights.morphTargetInfluences!;
  for (let i = 0; i < SEATS * PLAYER.mines; i++) caps.setMorphAt(i, weights);
  // Only now: the texture for those weights is as large as the count was when it was made
  rings.count = caps.count = 0;
  const spot = new Matrix4(), size = new Vector3(), shade = new Color();

  const changed = (v: Vehicle, first: number, was: number, is: number, dt: number): void => {
    if (was < 0) return;
    for (let i = Math.min(was, is); i < Math.max(was, is); i++) v.flash[first + i] = MAGAZINE_FADE + dt;
  };
  const flashing = (v: Vehicle, i: number, dt: number): number => Math.min(1, (v.flash[i] = Math.max(0, v.flash[i]! - dt)) / MAGAZINE_FADE);

  return {
    start(): void { rings.count = caps.count = 0; },
    add(v: Vehicle, p: Pose, frame: Frame, dt: number): void {
      if (rings.count >= SEATS * PLAYER.most) return;
      let shots: number = PLAYER.most, mines: number = PLAYER.mines;
      for (const t of frame.tanks) if (t[0] === p.id) { shots = shotsLeft(t); mines = minesLeft(t); }
      changed(v, 0, v.shots, shots, dt);
      changed(v, PLAYER.most, v.mines, mines, dt);
      v.shots = shots;
      v.mines = mines;
      for (let i = 0; i < PLAYER.most; i++) {
        const now = flashing(v, i, dt), full = i < shots, a = FIRST + i * PLACE, s = (full ? 1 : SMALL) + now * POP;
        spot.makeRotationY(-i * PLACE).scale(size.set(s, 1, s)).setPosition(p.x + Math.cos(a) * MID, 0.016, p.z + Math.sin(a) * MID);
        shade.copy(v.shade);
        if (!full) shade.multiplyScalar(DIM);
        rings.setMatrixAt(rings.count, spot);
        rings.setColorAt(rings.count++, shade.lerp(WHITE, now));
      }
      for (let i = 0; i < PLAYER.mines; i++) {
        const now = flashing(v, PLAYER.most + i, dt), full = i < mines, s = CAP_SIZE * (1 + now * POP);
        spot.makeScale(s, 1, s).setPosition(p.x + (i - (PLAYER.mines - 1) / 2) * CAP_APART * CAP_SIZE, 0.016, p.z + CAP_Z);
        shade.copy(WHITE);
        if (!full) shade.multiplyScalar(SPENT);
        caps.setMatrixAt(caps.count, spot);
        weight[0] = full ? 0 : 1;
        caps.setMorphAt(caps.count, weights);
        caps.setColorAt(caps.count++, shade.lerp(WHITE, now));
      }
    },
    finish(): void {
      for (const x of [rings, caps]) x.instanceMatrix.needsUpdate = x.instanceColor!.needsUpdate = true;
      caps.morphTexture!.needsUpdate = true;
    },
    dispose(): void {
      for (const x of [rings, caps]) {
        group.remove(x);
        x.geometry.dispose();
        x.dispose();
      }
      material.dispose();
    },
  };
}

export function createTanks(look: LookId, parts: TankParts): MakePart {
  return (around: Around): Part => {
    const group = new Group(), all = new Map<number, Vehicle>(), kicks = new Set<number>(), batches = new Map<string, Batch>();
    group.name = 'tanks';
    // Where every tank is and how it stands. Not in the picture: the batches are drawn, at these places.
    const rig = new Group();
    rig.name = 'rig';
    group.userData.rig = rig;
    const shapes = new Map<string, TankShape>(), dresses = new Map<string, ReturnType<Dress>>();
    const marks = parts.marks === false ? null : buildMarks(group), size = parts.size ?? SIZE;
    // On the cream paper of the table a tank needs more shade under it to stand out
    const soft = contactTexture(), plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const under = new MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, opacity: look === 'table' ? 0.8 : 0.6, toneMapped: false });
    const spot = new Object3D(), world = new Matrix4();
    let picture = 0, far = false;

    function shapeOf(tank: TankId): TankShape {
      const key = tank + (far ? '-far' : '');
      let made = shapes.get(key);
      if (made) return made;
      made = ((far && parts.coarse) || parts.shape)(tank);
      if (far) made = reduce(made);
      shapes.set(key, made);
      return made;
    }
    function dressOf(tank: TankId, color: string | null): Record<Slot, Material> {
      const key = tank + (color ?? '');
      let made = dresses.get(key);
      if (!made) dresses.set(key, (made = parts.dress(tank, look, color)));
      return made.materials;
    }

    function fill(mesh: InstancedMesh, name: string): InstancedMesh {
      mesh.name = name;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      group.add(mesh);
      return mesh;
    }
    function batch(name: string, geometry: BufferGeometry, material: Material, casts: boolean): Batch {
      let b = batches.get(name);
      if (!b) {
        batches.set(name, (b = { mesh: fill(new InstancedMesh(geometry, material, 8), name), used: 0 }));
        b.mesh.receiveShadow = material !== under;
        b.mesh.userData.casts = casts;
        if (material === under) b.mesh.renderOrder = 1;
      }
      return b;
    }
    /** One more copy. A batch that is full gets twice the room. */
    function push(b: Batch, matrix: Matrix4): void {
      const old = b.mesh;
      if (b.used >= old.instanceMatrix.count) {
        const bigger = new InstancedMesh(old.geometry, old.material, old.instanceMatrix.count * 2);
        bigger.instanceMatrix.array.set(old.instanceMatrix.array);
        bigger.receiveShadow = old.receiveShadow;
        bigger.renderOrder = old.renderOrder;
        bigger.userData = old.userData;
        group.remove(old);
        old.dispose();
        b.mesh = fill(bigger, old.name);
      }
      b.mesh.setMatrixAt(b.used++, matrix);
    }

    function make(p: Pose, tank: TankId, color: string | null): Vehicle {
      const shape = shapeOf(tank), placed: Placed[] = [], level = far ? '-far' : '';
      const node = (name: string, to: Object3D): Group => { const g = new Group(); g.name = name; to.add(g); return g; };
      const slots = (piece: Piece): [Slot, BufferGeometry][] => SLOTS.flatMap((s): [Slot, BufferGeometry][] => (piece[s] ? [[s, piece[s]!]] : []));
      // Wheels and links carry no sign, so all tanks of a kind share them whatever their colour
      const add = (piece: Piece, part: string, at: Object3D, seat: string | null, local: Matrix4[] | null): void => {
        for (const [s, g] of slots(piece)) {
          const whole = part === 'hull' || part === 'turretpart' || part === 'gunpart';
          const casts = !far || (whole && s === 'paint');
          placed.push({ batch: batch(`${tank}${level}-${part}-${s}${seat ?? ''}`, g, dressOf(tank, seat)[s], casts), node: at, local });
        }
      };
      const root = node('tank-' + p.id, rig);
      root.scale.setScalar(size);
      const base = node('base', root), body = node('body', base);
      body.rotation.order = 'YXZ';
      const turret = node('turret', body), gun = node('gun', turret);
      turret.position.x = shape.turretAt;
      add(shape.hull, 'hull', body, color, null);
      add(shape.turret, 'turretpart', turret, color, null);
      add(shape.gun, 'gunpart', gun, color, null);
      const wheels = shape.wheels.map((w, i): Rolling => {
        const rolling = { local: w.at.map(() => new Matrix4()), at: w.at, radius: w.radius };
        add(w.piece, 'wheels' + i, base, null, rolling.local);
        return rolling;
      });
      const links = Array.from({ length: shape.links * 2 }, () => new Matrix4());
      add(shape.link, 'links', base, null, links);

      let length = 0.7;
      for (const [, g] of slots(shape.hull)) {
        g.computeBoundingBox();
        length = Math.max(length, g.boundingBox!.max.x - g.boundingBox!.min.x);
      }
      const patch = new Matrix4().makeScale(length * 1.22, 1, Math.max(0.4, shape.trackAt * 2 + 0.2) * 1.2).setPosition(0, 0.006, 0);
      placed.push({ batch: batch('contact', plane, under, false), node: base, local: [patch] });
      return {
        who: p.who, tank, color, shape, sign: rollSign(shape), root, base, body, turret, gun, wheels, links, placed,
        left: 0, right: 0, last: null, speed: 0, pitch: 0, tip: 0, kick: 0,
        shade: new Color(color ?? '#ffffff'), shots: -1, mines: -1, flash: new Float32Array(PLAYER.most + PLAYER.mines), seen: 0,
      };
    }

    function drop(id: number, v: Vehicle): void {
      rig.remove(v.root);
      all.delete(id);
    }

    function set(to: Matrix4, x: number, y: number, z: number, angle: number): void {
      spot.position.set(x, y, z);
      spot.rotation.set(0, 0, angle);
      spot.updateMatrix();
      to.copy(spot.matrix);
    }

    function roll(v: Vehicle): void {
      const { shape, sign } = v, apart = shape.around / shape.links;
      for (const w of v.wheels) w.at.forEach(([x, y, z], i) => set(w.local[i]!, x, y, z, -(z < 0 ? v.left : v.right) / w.radius));
      for (let side = 0; side < 2; side++) {
        const way = (side ? v.right : v.left) * sign, z = side ? shape.trackAt : -shape.trackAt;
        for (let i = 0; i < shape.links; i++) {
          const at = shape.path(mod(way + i * apart, shape.around));
          set(v.links[side * shape.links + i]!, at.x, at.y, z, at.angle);
        }
      }
    }

    function place(v: Vehicle, p: Pose, m: Moment): void {
      const fresh = !v.last, was = v.last ?? { x: p.x, z: p.z, hull: p.hull };
      const dx = p.x - was.x, dz = p.z - was.z, jumped = Math.hypot(dx, dz) > JUMP;
      const way = jumped ? 0 : dx * Math.cos(p.hull) + dz * Math.sin(p.hull), turned = jumped ? 0 : turn(was.hull, p.hull);
      // In a turn to the right (the angle grows) the left track goes further
      // Both in the lengths of the model, which is drawn smaller or larger
      v.left += way / size + turned * v.shape.trackAt;
      v.right += way / size - turned * v.shape.trackAt;
      v.last = { x: p.x, z: p.z, hull: p.hull };

      if (kicks.has(p.id)) {
        v.kick = KICK;
        v.tip += Math.cos(p.horn - p.hull) * SHOT_TIP;
      } else v.kick = Math.max(0, v.kick - m.dt);
      if (m.dt > 0) {
        const speed = jumped ? 0 : way / m.dt;
        v.tip += Math.max(-3, Math.min(3, speed - v.speed)) * TIP;
        v.speed = speed;
        const n = Math.ceil(m.dt * 120), dt = m.dt / n;
        for (let i = 0; i < n; i++) {
          v.tip -= (v.pitch * SPRING + v.tip * DAMP) * dt;
          v.pitch += v.tip * dt;
        }
        v.pitch = Math.max(-MOST_TIP, Math.min(MOST_TIP, v.pitch));
      }

      v.root.visible = !p.hidden;
      v.root.position.set(p.x, 0, p.z);
      v.base.rotation.y = -p.hull;
      v.body.rotation.z = v.pitch;
      v.turret.rotation.y = -turn(p.hull, p.horn);
      v.gun.position.x = -recoil(v.kick);
      // Standing still, nothing rolls: the links are only placed anew when they moved
      if (fresh || way !== 0 || turned !== 0) roll(v);
    }

    function draw(v: Vehicle): void {
      v.root.updateMatrixWorld(true);
      for (const { batch: b, node, local } of v.placed) {
        if (!local) push(b, node.matrixWorld);
        else for (const at of local) push(b, world.multiplyMatrices(node.matrixWorld, at));
      }
    }

    /** Also frees the batches: another level of detail needs others */
    function clear(): void {
      for (const [id, v] of all) drop(id, v);
      for (const b of batches.values()) { group.remove(b.mesh); b.mesh.dispose(); }
      batches.clear();
    }

    return {
      group,
      push(frame: Frame, clean: boolean): void {
        if (clean) {
          for (const [id, v] of all) drop(id, v);
          kicks.clear();
        }
        for (const [name, , , id] of frame.events) if (name === 'shot' || name === 'dart') kicks.add(id);
      },
      update(m: Moment): void {
        const shadows = !around.low(), small = parts.far?.() ?? false;
        if (small !== far) { clear(); far = small; }
        picture++;
        marks?.start();
        for (const b of batches.values()) b.used = 0;
        for (const p of m.poses) {
          const tank = parts.tankOf(p.who), color = p.who < 0 ? around.colors()[-1 - p.who] ?? '#c9ced6' : null;
          let v = all.get(p.id);
          if (v && (v.who !== p.who || v.tank !== tank || v.color !== color)) { drop(p.id, v); v = undefined; }
          if (!v) { v = make(p, tank, color); all.set(p.id, v); }
          v.seen = picture;
          place(v, p, m);
          if (p.hidden) continue;
          draw(v);
          if (p.who < 0) marks?.add(v, p, m.frame, m.dt);
        }
        for (const b of batches.values()) {
          b.mesh.count = b.used;
          b.mesh.castShadow = shadows && !!b.mesh.userData.casts;
          b.mesh.instanceMatrix.needsUpdate = true;
        }
        marks?.finish();
        kicks.clear();
        for (const [id, v] of all) if (v.seen !== picture) drop(id, v);
      },
      dispose(): void {
        clear();
        for (const s of shapes.values())
          for (const piece of [s.hull, s.turret, s.gun, s.link, ...s.wheels.map((w) => w.piece)]) for (const g of Object.values(piece)) g.dispose();
        shapes.clear();
        for (const d of dresses.values()) d.dispose();
        dresses.clear();
        marks?.dispose();
        for (const x of [soft, plane, under]) x.dispose();
        group.clear();
      },
    };
  };
}
