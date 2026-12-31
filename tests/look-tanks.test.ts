import { BoxGeometry, BufferAttribute, type BufferGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, type Object3D, Quaternion, Vector3, Euler } from 'three';
import { expect, test } from 'vitest';
import type { Frame } from '../core/frame';
import { SLOTS, TANKS, type Dress, type MakeShape, type Slot, type TankId, type TankShape } from '../look/kit';
import { createTanks, fromMuzzles, muzzleAhead, recoil, rollSign, SIZE, tankMap, type TankParts } from '../look/tanks';
import { KIND_IDS, MIXED, MUZZLE, kindOf } from '../core/content';
import { TANK_OF } from '../core/roster';
import { makeShape } from '../look/shapes';
import { isDark } from '../look/plain';
import type { Around, Moment, Pose } from '../scene/parts';

const around: Around = { colors: () => ['#3d9bff', '#ff5d5d'], aims: () => null, shake: () => {}, low: () => false };
const frame = (events: Frame['events'] = []): Frame => ({ phase: 'play', t: 0, mission: 1, last: 100, lives: 3, foes: 1, grid: '', tanks: [], shells: [], mines: [], events });
const pose = (id: number, who: number, more: Partial<Pose> = {}): Pose => ({ id, who, x: 3, z: 4, hull: 0, horn: 0, hidden: false, ...more });
const moment = (poses: Pose[], dt = 1 / 60): Moment => ({ frame: frame(), prev: frame(), k: 1, dt, time: 2, poses });

const made = { geometries: [] as BufferGeometry[], gone: new Set<object>(), dresses: 0, freed: 0 };
function box(x: number, y: number, z: number, at = 0): BufferGeometry {
  const g = new BoxGeometry(x, y, z).translate(at, 0, 0);
  g.setAttribute('color', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(0.5), 3));
  made.geometries.push(g);
  g.addEventListener('dispose', () => made.gone.add(g));
  return g;
}
const HALF = 0.3, R = 0.08, AROUND = HALF * 4 + Math.PI * R * 2;
/** Forward on top, down around the front, back on the ground. mirrored: the same way in the other direction. */
function way(mirrored: boolean): TankShape['path'] {
  return (distance) => {
    let s = (((mirrored ? AROUND - distance : distance) % AROUND) + AROUND) % AROUND;
    if (s < HALF * 2) return { x: -HALF + s, y: R * 2, angle: 0 };
    s -= HALF * 2;
    if (s < Math.PI * R) return { x: HALF + Math.sin(s / R) * R, y: R + Math.cos(s / R) * R, angle: -s / R };
    s -= Math.PI * R;
    if (s < HALF * 2) return { x: HALF - s, y: 0, angle: Math.PI };
    s -= HALF * 2;
    return { x: -HALF - Math.sin(s / R) * R, y: R - Math.cos(s / R) * R, angle: Math.PI - s / R };
  };
}
const shape = (mirrored = false): MakeShape => () => ({
  hull: { paint: box(0.8, 0.14, 0.34) },
  turret: { paint: box(0.3, 0.12, 0.28) },
  turretAt: 0.1,
  gun: { steel: box(0.4, 0.05, 0.05, 0.3) },
  wheels: [{ piece: { rubber: box(0.1, 0.1, 0.05) }, radius: R, at: [[-HALF, R, -0.2], [-HALF, R, 0.2]] }],
  link: { steel: box(0.04, 0.02, 0.1) },
  links: 40, path: way(mirrored), around: AROUND, trackAt: 0.2, muzzle: 0.5, muzzleY: 0.3,
  facts: { name: 'x', year: 1942, country: 'x', length: 1, width: 1, height: 1, tons: 1, gun: 'x' },
});
const dress: Dress = () => {
  made.dresses++;
  const materials = Object.fromEntries(SLOTS.map((s) => [s, new MeshBasicMaterial()])) as Record<Slot, MeshBasicMaterial>;
  return { materials, dispose: () => { made.freed++; } };
};
const build = (more: Partial<TankParts> = {}) => createTanks('kit', { shape: shape(), dress, tankOf: () => 'sherman', size: 1, ...more })(around);

const batches = (group: Object3D): InstancedMesh[] => group.children.filter((c): c is InstancedMesh => c instanceof InstancedMesh && !/^(rings|mines|badge|armour)/.test(c.name));
const batch = (group: Object3D, name: string): InstancedMesh => batches(group).find((b) => b.name.startsWith(name))!;
/** Where copy i of a batch is, and how it is turned */
function copy(group: Object3D, name: string, i: number): { at: Vector3; turn: Euler } {
  const m = new Matrix4(), at = new Vector3(), q = new Quaternion();
  batch(group, name).getMatrixAt(i, m);
  m.decompose(at, q, new Vector3());
  return { at, turn: new Euler().setFromQuaternion(q, 'YXZ') };
}
const node = (group: Object3D, name: string): Object3D => (group.userData.rig as Object3D).getObjectByName(name)!;
/** A link of the right side that lies on the ground near the middle */
function grounded(group: Object3D): number {
  for (let i = 40; i < 80; i++) {
    const { at } = copy(group, 'sherman-links', i);
    if (at.y < 0.001 && Math.abs(at.x - 3) < 0.1) return i;
  }
  return -1;
}

test('every kind of enemy has the tank of the roster, players the one they are asked for', () => {
  const of = tankMap((seat) => (seat ? 't34' : 'tiger'));
  expect([of(-1), of(-2)]).toEqual(['tiger', 't34']);
  for (const [i, kind] of KIND_IDS.entries()) expect(of(i)).toBe(TANK_OF[kind]);
  // The first nine by their outline, the later ones by size or paint
  expect(new Set(MIXED.map((kind) => TANK_OF[kind])).size).toBe(MIXED.length);
  for (const kind of KIND_IDS.slice(MIXED.length)) expect(kindOf(kind).paint).toBeTruthy();
});

test('the hull follows the hull, turret and gun the horn', () => {
  const part = build();
  part.update(moment([pose(0, 0, { x: 5, z: 6, hull: 1.2, horn: -0.7 })]));
  const hull = copy(part.group, 'sherman-hull-paint', 0), turret = copy(part.group, 'sherman-turretpart-paint', 0), gun = copy(part.group, 'sherman-gunpart-steel', 0);
  expect(hull.at.x).toBeCloseTo(5);
  expect(hull.at.z).toBeCloseTo(6);
  expect(hull.turn.y).toBeCloseTo(-1.2);
  expect(turret.turn.y).toBeCloseTo(0.7);
  expect(gun.turn.y).toBeCloseTo(0.7);
  // The axis of the turret sits on the hull, a little to the front
  expect(turret.at.x).toBeCloseTo(5 + Math.cos(1.2) * 0.1);
  expect(turret.at.z).toBeCloseTo(6 + Math.sin(1.2) * 0.1);
  part.dispose();
});

test('the lower links stay on the ground, whichever way round the path is given', () => {
  for (const mirrored of [false, true]) {
    const part = build({ shape: shape(mirrored) });
    expect(rollSign(shape(mirrored)('sherman'))).toBe(mirrored ? -1 : 1);
    part.update(moment([pose(0, 0)]));
    const i = grounded(part.group), before = copy(part.group, 'sherman-links', i).at.x;
    part.update(moment([pose(0, 0, { x: 3.03 })]));
    expect(copy(part.group, 'sherman-links', i).at.x).toBeCloseTo(before, 5);
    // And backwards
    part.update(moment([pose(0, 0, { x: 2.99 })]));
    expect(copy(part.group, 'sherman-links', i).at.x).toBeCloseTo(before, 5);
    part.dispose();
  }
});

test('wheels roll by the way, and in a turn the outer track goes further', () => {
  const part = build();
  const roll = (i: number): number => copy(part.group, 'sherman-wheels0', i).turn.z;
  part.update(moment([pose(0, 0)]));
  part.update(moment([pose(0, 0, { x: 3.04 })]));
  expect(roll(0)).toBeCloseTo(-0.04 / R);
  expect(roll(1)).toBeCloseTo(-0.04 / R);
  // The angle grows: a turn to the right. The left wheel (first) goes forward, the right one back.
  part.update(moment([pose(0, 0, { x: 3.04, hull: 0.1 })]));
  expect((node(part.group, 'base').rotation.y)).toBeCloseTo(-0.1);
  const wheel = (i: number): number => {
    // Seen from the tank: without its turn
    const world = new Matrix4(), q = new Quaternion();
    batch(part.group, 'sherman-wheels0').getMatrixAt(i, world);
    node(part.group, 'base').matrixWorld.clone().invert().multiply(world).decompose(new Vector3(), q, new Vector3());
    return new Euler().setFromQuaternion(q).z;
  };
  expect(wheel(0)).toBeCloseTo(-0.06 / R);
  expect(wheel(1)).toBeCloseTo(-0.02 / R);
  // A jump to another place is no driving
  part.update(moment([pose(0, 0, { x: 9, hull: 0.1 })]));
  expect(wheel(0)).toBeCloseTo(-0.06 / R);
  part.dispose();
});

test('the hull dips and rises a little when it starts and stops, and comes to rest', () => {
  const part = build();
  part.update(moment([pose(0, 0)]));
  let x = 3, up = 0, down = 0;
  const step = (speed: number): void => {
    x += speed / 60;
    part.update(moment([pose(0, 0, { x })]));
    const pitch = node(part.group, 'body').rotation.z;
    up = Math.max(up, pitch);
    down = Math.min(down, pitch);
    expect(Math.abs(pitch)).toBeLessThanOrEqual(0.045);
  };
  for (let i = 0; i < 60; i++) step(2.5);
  expect(up).toBeGreaterThan(0.005);
  for (let i = 0; i < 90; i++) step(0);
  expect(down).toBeLessThan(-0.005);
  expect(node(part.group, 'body').rotation.z).toBeCloseTo(0, 3);
  part.dispose();
});

test('a shot and a dart kick the gun back for a moment', () => {
  expect(recoil(0)).toBe(0);
  for (const name of ['shot', 'dart'] as const) {
    const part = build(), still = moment([pose(100, -1)]);
    part.update(still);
    part.push(frame([[name, 0, 0, 100]]), false);
    part.update(still);
    part.update(still);
    expect(node(part.group, 'gun').position.x).toBeLessThan(-0.03);
    part.update(moment([pose(100, -1)], 1));
    expect(node(part.group, 'gun').position.x).toBeCloseTo(0);
    part.dispose();
  }
});

test('the same tank is one draw call for each piece, and there is room for many', () => {
  const part = build();
  part.update(moment(Array.from({ length: 13 }, (_, i) => pose(i, 0, { x: i }))));
  expect(batch(part.group, 'sherman-hull-paint').count).toBe(13);
  expect(batch(part.group, 'sherman-links').count).toBe(13 * 80);
  expect(copy(part.group, 'sherman-hull-paint', 12).at.x).toBeCloseTo(12);
  const calls = batches(part.group).length;
  part.update(moment([pose(0, 0), pose(5, 0, { hidden: true })]));
  expect(batch(part.group, 'sherman-hull-paint').count).toBe(1);
  expect(batches(part.group)).toHaveLength(calls);
  expect((part.group.userData.rig as Object3D).children.map((c) => c.name)).toEqual(['tank-0', 'tank-5']);
  part.dispose();
});

test('players have their own paint on hull and turret and share the running gear', () => {
  const part = build();
  part.update(moment([pose(0, 0), pose(100, -1), pose(101, -2)]));
  expect(batches(part.group).filter((b) => b.name.startsWith('sherman-hull-paint'))).toHaveLength(3);
  expect(batches(part.group).filter((b) => b.name.startsWith('sherman-links'))).toHaveLength(1);
  expect(batch(part.group, 'sherman-links').count).toBe(3 * 80);
  part.dispose();
});

test('far away: the light model, no wheels of their own, and only the paint throws shadows', () => {
  let far = false;
  const asked: string[] = [];
  const part = build({ far: () => far, coarse: (id) => { asked.push(id); return shape()(id); } });
  part.update(moment([pose(0, 0)]));
  expect(batch(part.group, 'sherman-wheels0')).toBeDefined();
  expect(batches(part.group).filter((b) => b.castShadow)).toHaveLength(5);
  far = true;
  part.update(moment([pose(0, 0)]));
  expect(asked).toEqual(['sherman']);
  expect(batches(part.group).some((b) => b.name.includes('wheels'))).toBe(false);
  expect(batch(part.group, 'sherman-far-hull-rubber').count).toBe(1);
  expect(batches(part.group).filter((b) => b.castShadow).map((b) => b.name)).toEqual(['sherman-far-hull-paint', 'sherman-far-turretpart-paint']);
  far = false;
  part.update(moment([pose(0, 0)]));
  expect(batch(part.group, 'sherman-wheels0')).toBeDefined();
  part.dispose();
});

/** How many copies of the marks of a name are drawn */
const marks = (group: Object3D, name: string): number => group.children.filter((c): c is InstancedMesh => c instanceof InstancedMesh && c.name.startsWith(name)).reduce((n, c) => n + c.count, 0);
const numbers = (group: Object3D): number[] => ['rings', 'mines', 'badge', 'armour'].map((n) => marks(group, n));

test('players have their marks, numbers only when there are several, enemies and a tank on show none', () => {
  const part = build();
  part.update(moment([pose(0, 0), pose(100, -1), pose(101, -2)]));
  expect(numbers(part.group)).toEqual([10, 4, 0, 0]);
  // Who is a player is read from the frame
  const two: Frame = { ...frame(), armoured: [101], tanks: [[100, -1, 3, 4, 0, 0, 0], [101, -2, 5, 4, 0, 0, 0]] };
  part.update({ ...moment([pose(100, -1), pose(101, -2)]), frame: two, prev: two });
  expect(numbers(part.group)).toEqual([10, 4, 2, 1]);
  part.update(moment([pose(0, 0)]));
  expect(numbers(part.group)).toEqual([0, 0, 0, 0]);
  part.dispose();
  const bare = build({ marks: false });
  bare.update(moment([pose(100, -1)]));
  expect(bare.group.getObjectByName('mines')).toBeUndefined();
  bare.dispose();
});

test('with more than four people the numbers are large, and white on dark colours', () => {
  const part = build(), crew = (people: number) => Array.from({ length: 8 }, (_, i) => ({ tank: 'sherman' as const, team: 'usa' as const, bot: i >= people }));
  const tanks = Array.from({ length: 8 }, (_, i) => [100 + i, -1 - i, 2 * i, 4, 0, 0, 0] as Frame['tanks'][number]), poses = tanks.map((t) => pose(t[0], t[1]));
  const show = (people: number): string[] => {
    const f: Frame = { ...frame(), crew: crew(people), tanks };
    part.update({ ...moment(poses), frame: f, prev: f });
    return part.group.children.filter((c): c is InstancedMesh => c instanceof InstancedMesh && c.count > 0 && c.name.startsWith('badge')).map((c) => c.name).sort();
  };
  expect(show(4)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => `badge-${n}${n > 4 ? '-quiet' : ''}`));
  expect(show(5)).toEqual([...[1, 2, 3, 4, 5].flatMap((n) => [`badge-${n}-large`, `badge-digit-${n}`]), 'badge-6-quiet', 'badge-7-quiet', 'badge-8-quiet'].sort());
  part.dispose();
  expect([isDark('#232631'), isDark('#510096'), isDark('#ffe14d'), isDark('#22b8b0')]).toEqual([true, true, false, false]);
});

test('the ring works for magazines of 1 to 8 shells, the mines for 0 to 4', () => {
  const part = build();
  for (let shots = 1; shots <= 8; shots++) {
    const mines = shots % 5, f: Frame = { ...frame(), kit: [{ shots, mines, blast: 2 }], tanks: [[100, -1, 3, 4, 0, 0, 0, shots - 1, mines]] };
    part.update({ ...moment([pose(100, -1)]), frame: f, prev: f });
    expect([marks(part.group, 'rings'), marks(part.group, 'mines')], `${shots} shells, ${mines} mines`).toEqual([shots, mines]);
    expect(marks(part.group, `rings-${shots}`)).toBe(shots);
  }
  part.dispose();
});

test('another chosen tank is built anew', () => {
  let tank: TankId = 'sherman';
  const part = build({ tankOf: () => tank });
  part.update(moment([pose(100, -1)]));
  tank = 'tiger';
  part.update(moment([pose(100, -1)]));
  expect(batch(part.group, 'sherman-hull-paint').count).toBe(0);
  expect(batch(part.group, 'tiger-hull-paint').count).toBe(1);
  part.dispose();
});

test('dispose frees everything', () => {
  made.geometries.length = 0;
  made.gone.clear();
  made.dresses = made.freed = 0;
  let far = false;
  const part = build({ far: () => far, tankOf: tankMap(() => 'tiger') });
  const everyone = [pose(100, -1), ...KIND_IDS.map((_, i) => pose(i, i))];
  part.update(moment(everyone));
  far = true;
  part.update(moment(everyone));
  const owned = new Set<object>(), freed = new Set<object>();
  part.group.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    for (const x of [o.geometry, ...(o instanceof InstancedMesh ? [o] : [])]) {
      owned.add(x);
      (x as BufferGeometry).addEventListener('dispose', () => freed.add(x));
    }
  });
  part.dispose();
  expect(part.group.children).toHaveLength(0);
  expect((part.group.userData.rig as Object3D).children).toHaveLength(0);
  expect(freed.size).toBe(owned.size);
  expect(made.geometries.filter((g) => !made.gone.has(g))).toHaveLength(0);
  expect(made.freed).toBe(made.dresses);
});

/** Length of the hull and the widest point of hull and tracks, in the lengths of the model */
function hullOf(id: TankId): { long: number; wide: number } {
  const s = makeShape(id);
  let low = 0, high = 0, wide = s.trackAt;
  for (const g of Object.values(s.hull)) {
    g.computeBoundingBox();
    low = Math.min(low, g.boundingBox!.min.x);
    high = Math.max(high, g.boundingBox!.max.x);
    wide = Math.max(wide, g.boundingBox!.max.z, -g.boundingBox!.min.z);
  }
  return { long: high - low, wide };
}

test('the real tanks are made small enough for the walls, all by the same factor', () => {
  const tiger = hullOf('tiger');
  expect(tiger.long * SIZE).toBeGreaterThan(0.85);
  expect(tiger.long * SIZE).toBeLessThan(0.91);
  // Along a wall the rules keep the middle 0.43 away from it
  for (const id of TANKS) expect(hullOf(id).wide * SIZE).toBeLessThan(0.43);
  const part = createTanks('table', { shape: shape(), dress, tankOf: () => 'sherman' })(around);
  part.update(moment([pose(0, 0)]));
  expect(node(part.group, 'tank-0').scale.toArray()).toEqual([SIZE, SIZE, SIZE]);
  // The tracks of a smaller tank go round oftener on the same way
  part.update(moment([pose(0, 0, { x: 3.04 })]));
  expect(copy(part.group, 'sherman-wheels0', 0).turn.z).toBeCloseTo(-0.04 / SIZE / R);
  part.dispose();
});

test('a new shell leaves the real muzzle and then goes where the rules have it', () => {
  for (const muzzle of [0.4, 1]) {
    const s = { muzzle, turretAt: 0 }, ahead = muzzleAhead(s, SIZE, 0, 0);
    expect(ahead).toBeCloseTo(muzzle * SIZE);
    const shift = fromMuzzles(() => 'sherman', () => s);
    const at = (x: number): Frame => ({ ...frame(), tanks: [[100, -1, 3, 4, 0, 0, 0]], shells: [[1, x, 4, 0, 0]] });
    expect(shift(at(3 + MUZZLE)).shells[0]![1]).toBeCloseTo(3 + ahead);
    const half = shift(at(3 + MUZZLE + 0.6)).shells[0]![1];
    expect(half - (3 + MUZZLE + 0.6)).toBeCloseTo((ahead - MUZZLE) / 2);
    expect(shift(at(3 + MUZZLE + 2)).shells[0]![1]).toBeCloseTo(3 + MUZZLE + 2);
    // Gone and back under the same number: a new shell
    shift({ ...frame(), shells: [] });
    expect(shift(at(3 + MUZZLE)).shells[0]![1]).toBeCloseTo(3 + ahead);
  }
});
