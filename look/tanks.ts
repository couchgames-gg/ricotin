/**
 * The miniature tanks: shape (look/shapes.ts) and paint (look/dress.ts) put together and moved by the poses.
 * The hull follows Pose.hull, turret and gun Pose.horn, wheels and track links roll by the way the tank really goes.
 * The marks for shells and mines left are those of marks.ts.
 */
import {
  Box3, BoxGeometry, Color, DataTexture, DynamicDrawUsage, Group, InstancedMesh, LinearFilter, Matrix4, MeshBasicMaterial, Object3D,
  PlaneGeometry, BufferAttribute, Vector3, type BufferGeometry, type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KIND_IDS, KINDS, MUZZLE, type Coat, type Kind } from '../core/content';
import type { Frame } from '../core/frame';
import { TANK_OF, type TankId, type TeamId } from '../core/roster';
import type { Around, MakePart, Moment, Part, Pose } from '../scene/parts';
import { builtKey, massive, plainParts } from './shape-built';
import type { Parts } from '../core/content';
import { SLOTS, type Dress, type LookId, type MakeShape, type Piece, type Slot, type TankShape } from './kit';
import { createMarks, marked, type Marked } from './marks';

/**
 * The models of look/shapes.ts are larger than the circle of the rules (radius 0.43). All tanks are made this much smaller,
 * so that the hull of the Tiger is 0.88 long and does not go into walls. Whatever takes a length from a shape takes this with it.
 */
export const SIZE = 0.765;
/** The bosses are larger than all others, and some enemies have a paint of their own */
const kindAt = (who: number): Kind | null => (who < 0 ? null : KINDS[KIND_IDS[who]!] ?? null);
export const largeness = (who: number): number => kindAt(who)?.size ?? 1;
/** Which tank a Pose.who drives: every kind of enemy has its own, for the players the caller knows */
export const tankMap = (players: (seat: number) => TankId) => (who: number): TankId => (who < 0 ? players(-1 - who) : TANK_OF[KIND_IDS[who]!]);

export interface TankParts {
  shape: MakeShape;
  dress: Dress;
  tankOf: (who: number) => TankId;
  /** Whose flag a Pose.who carries, nobody's if left out */
  teamOf?: (who: number) => TeamId | null;
  /** How far the tank of a Pose.who is built up in the campaign, left out if nobody's is */
  partsOf?: (who: number) => Parts | undefined;
  /** What a Pose.who is coated in, its own paint if left out */
  coatOf?: (who: number) => Coat | null;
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
/** One draw call: the same piece of the same tank in the same paint, for every tank that has it */
interface Batch { mesh: InstancedMesh; used: number }
/** Where the copies of one geometry go: once at a node, or at many places around it */
interface Placed { batch: Batch; node: Object3D; local: Matrix4[] | null }
interface Rolling { local: Matrix4[]; at: readonly (readonly [number, number, number])[]; radius: number }
interface Vehicle {
  who: number;
  tank: TankId;
  /** See builtKey */
  built: string;
  color: string | null;
  team: TeamId | null;
  coat: Coat | null;
  shape: TankShape;
  /** SIZE, and more for a boss */
  size: number;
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
  marks: Marked;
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
export function fromMuzzles(tankOf: (who: number) => TankId, shapeOf: (tank: TankId, parts?: Parts) => Pick<TankShape, 'muzzle' | 'turretAt'>, size = SIZE) {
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
          const large = largeness(who), from = MUZZLE * large, off = Math.hypot(tx + c * from - x, ty + q * from - y);
          if (off < near) { near = off; ahead = muzzleAhead(shapeOf(tankOf(who), frame.kit?.[-1 - who]?.parts), size * large * massive(frame.kit?.[-1 - who]?.parts), hull, horn) - from; }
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
  return { [Object.keys(link)[0] ?? 'steel']: made };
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
    // Which part it belongs to only matters on the page of the choice
    for (const g of flat) g.deleteAttribute('made');
    hull[slot] = mergeGeometries(flat)!;
    for (const g of [...flat, ...all]) g.dispose();
  }
  for (const piece of [shape.link, ...shape.wheels.map((w) => w.piece)]) for (const g of Object.values(piece)) g.dispose();
  return { ...shape, hull, wheels: [], link: block(shape.link) };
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
    const marks = parts.marks === false ? null : createMarks(group), size = parts.size ?? SIZE;
    // On the cream paper of the table a tank needs more shade under it to stand out
    const soft = contactTexture(), plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const under = new MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, opacity: look === 'table' ? 0.8 : 0.6, toneMapped: false });
    const spot = new Object3D(), world = new Matrix4();
    let picture = 0, far = false;

    function shapeOf(tank: TankId, built: Parts | undefined): TankShape {
      const key = tank + builtKey(built) + (far ? '-far' : '');
      let made = shapes.get(key);
      if (made) return made;
      made = ((far && parts.coarse) || parts.shape)(tank, built);
      if (far) made = reduce(made);
      shapes.set(key, made);
      return made;
    }
    function dressOf(tank: TankId, color: string | null, team: TeamId | null, paint?: string): Record<Slot, Material> {
      const key = tank + (color ?? '') + (team ?? '') + (paint ? '/' + paint : '');
      let made = dresses.get(key);
      if (!made) dresses.set(key, (made = parts.dress(tank, look, color, team, paint)));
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
    function batch(name: string, geometry: BufferGeometry, material: Material, casts: boolean, built = false): Batch {
      let b = batches.get(name);
      if (!b) {
        batches.set(name, (b = { mesh: fill(new InstancedMesh(geometry, material, 8), name), used: 0 }));
        b.mesh.receiveShadow = material !== under;
        b.mesh.userData.casts = casts;
        b.mesh.userData.built = built;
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

    function make(p: Pose, tank: TankId, color: string | null, team: TeamId | null, built: Parts | undefined, coat: Coat | null): Vehicle {
      const paint = kindAt(p.who)?.paint ?? coat ?? undefined, large = size * largeness(p.who) * (far ? massive(built) : 1), shape = shapeOf(tank, built), model = tank + builtKey(built), placed: Placed[] = [], level = far ? '-far' : '';
      const node = (name: string, to: Object3D): Group => { const g = new Group(); g.name = name; to.add(g); return g; };
      const slots = (piece: Piece): [Slot, BufferGeometry][] => SLOTS.flatMap((s): [Slot, BufferGeometry][] => (piece[s] ? [[s, piece[s]!]] : []));
      const add = (piece: Piece, part: string, at: Object3D, seat: string | null, local: Matrix4[] | null): void => {
        for (const [s, g] of slots(piece)) {
          const whole = part === 'hull' || part === 'turretpart' || part === 'gunpart';
          const casts = !far || (whole && s === 'paint');
          // Running gear carries no sign: it is shared whatever the seat and the flag
          const flag = seat === null ? null : team, own = part === 'hull' || part === 'turretpart' || part === 'gunpart' ? paint : undefined;
          placed.push({ batch: batch(`${model}${level}-${part}-${s}${seat ?? ''}${flag ?? ''}${own ?? ''}`, g, dressOf(tank, seat, flag, own)[s], casts, !!builtKey(built)), node: at, local });
        }
      };
      const root = node('tank-' + p.id, rig);
      root.scale.setScalar(large);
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
        who: p.who, tank, built: builtKey(built), color, team, coat, shape, size: large, sign: rollSign(shape), root, base, body, turret, gun, wheels, links, placed,
        left: 0, right: 0, last: null, speed: 0, pitch: 0, tip: 0, kick: 0,
        shade: new Color(color ?? '#ffffff'), marks: marked(), seen: 0,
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
      v.left += way / v.size + turned * v.shape.trackAt;
      v.right += way / v.size - turned * v.shape.trackAt;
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
        // A rocket leaves without the kick of a gun
        for (const [name, , , id] of frame.events) if (name === 'shot' || (name === 'dart' && !frame.steering?.includes(id))) kicks.add(id);
      },
      update(m: Moment): void {
        const shadows = !around.low(), small = parts.far?.() ?? false;
        if (small !== far) { clear(); far = small; }
        picture++;
        marks?.start();
        for (const b of batches.values()) b.used = 0;
        for (const p of m.poses) {
          const tank = parts.tankOf(p.who), color = p.who < 0 ? around.colors()[-1 - p.who] ?? '#c9ced6' : null, team = parts.teamOf?.(p.who) ?? null, made = parts.partsOf?.(p.who), built = plainParts(made) ? undefined : made, coat = parts.coatOf?.(p.who) ?? null;
          let v = all.get(p.id);
          if (v && (v.who !== p.who || v.tank !== tank || v.color !== color || v.team !== team || v.built !== builtKey(built) || v.coat !== coat)) { drop(p.id, v); v = undefined; }
          if (!v) { v = make(p, tank, color, team, built, coat); all.set(p.id, v); }
          v.seen = picture;
          place(v, p, m);
          if (p.hidden) continue;
          draw(v);
          if (p.who < 0) marks?.add(v.marks, p, v.shade, m.frame, m.dt);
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
