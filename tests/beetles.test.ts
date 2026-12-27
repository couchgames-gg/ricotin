import { Box3, Color, InstancedMesh, Matrix4, Mesh, Vector3, type Object3D } from 'three';
import { expect, test } from 'vitest';
import { KIND_IDS, MUZZLE } from '../core/content';
import type { Frame } from '../core/frame';
import { createBeetles } from '../scene/beetles';
import type { Around, Moment, Pose } from '../scene/parts';

const colors = ['#3d9bff', '#ff5d5d'];
const around: Around = { colors: () => colors, aims: () => null, shake: () => {}, low: () => false };
const frame = (events: Frame['events'] = []): Frame => ({ phase: 'play', t: 0, mission: 1, last: 100, lives: 3, foes: 1, grid: '', tanks: [], shells: [], mines: [], events });
const pose = (id: number, who: number, more: Partial<Pose> = {}): Pose => ({ id, who, x: 3 + id % 10, z: 4, hull: 0, horn: 0, walked: 0, hidden: false, ...more });
const moment = (poses: Pose[], dt = 1 / 60): Moment => ({ frame: frame(), prev: frame(), k: 1, dt, time: 2, poses });
const everyone = (): Pose[] => [pose(100, -1), ...KIND_IDS.map((_, i) => pose(i, i))];
const find = (o: Object3D, name: string): Mesh => o.getObjectByName(name) as Mesh;

const beetles = (group: Object3D): Object3D[] => group.children.filter((c) => c.name.startsWith('beetle-'));

/** The point of the turret that is farthest along the angle, seen from the middle of the beetle */
function reach(beetle: Object3D, angle: number): { far: number; low: number; high: number } {
  beetle.updateMatrixWorld(true);
  const turret = find(beetle, 'turret'), at = turret.geometry.getAttribute('position'), p = new Vector3();
  let far = 0, low = 1, high = 0;
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i).applyMatrix4(turret.matrixWorld);
    const way = (p.x - beetle.position.x) * Math.cos(angle) + (p.z - beetle.position.z) * Math.sin(angle);
    if (way < far - 1e-6) continue;
    if (way > far + 1e-6) { low = high = p.y; far = way; }
    low = Math.min(low, p.y); high = Math.max(high, p.y);
  }
  return { far, low, high };
}

test('one group per pose, gone with the pose', () => {
  const part = createBeetles(around);
  part.update(moment(everyone()));
  expect(beetles(part.group)).toHaveLength(KIND_IDS.length + 1);
  part.update(moment([pose(100, -1)]));
  expect(beetles(part.group).map((c) => c.name)).toEqual(['beetle-100']);
  part.dispose();
});

/** The marks of all players: where, how big, which colour and whether it is used */
function marks(group: Object3D, name = 'rings'): { x: number; z: number; size: number; color: string }[] {
  const mesh = group.getObjectByName(name) as InstancedMesh, at = new Matrix4(), shade = new Color(), where = new Vector3(), size = new Vector3();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, at);
    mesh.getColorAt(i, shade);
    where.setFromMatrixPosition(at);
    size.setFromMatrixScale(at);
    return { x: where.x, z: where.z, size: size.x, color: shade.getHexString() };
  });
}
/** 1 for every cap that is only an outline */
function hollow(group: Object3D): number[] {
  const mesh = group.getObjectByName('caps') as InstancedMesh, into = new Mesh();
  return Array.from({ length: mesh.count }, (_, i) => {
    into.morphTargetInfluences = [0];
    mesh.getMorphAt(i, into);
    return into.morphTargetInfluences[0]!;
  });
}
const player = (id: number, x: number, z: number, shots?: number, mines?: number): Frame['tanks'][number] => {
  const t: Frame['tanks'][number] = [id, 99 - id, x, z, 0, 0, 0];
  if (shots !== undefined) t.push(shots);
  if (mines !== undefined) t.push(mines);
  return t;
};
const loaded = (shots?: number, mines?: number, dt = 1 / 60, hull = 0): Moment => ({ ...moment([pose(100, -1, { x: 5, z: 6, hull })], dt), frame: { ...frame(), tanks: [player(100, 5, 6, shots, mines)] } });
const full = (group: Object3D): number => marks(group).filter((p) => p.color === '3d9bff').length;

test('a magazine and caps for every player, and for nobody else', () => {
  const part = createBeetles(around);
  part.update(moment([pose(0, 0), pose(100, -1), pose(101, -2)]));
  expect(marks(part.group)).toHaveLength(10);
  expect(marks(part.group, 'caps')).toHaveLength(4);
  part.update(moment([pose(0, 0)]));
  expect(marks(part.group)).toHaveLength(0);
  expect(marks(part.group, 'caps')).toHaveLength(0);
  part.dispose();
});

test('eight players fit into two draw calls', () => {
  const part = createBeetles(around);
  part.update(moment(Array.from({ length: 8 }, (_, i) => pose(100 + i, -1 - i))));
  expect(marks(part.group)).toHaveLength(40);
  expect(marks(part.group, 'caps')).toHaveLength(16);
  expect(part.group.children.filter((c) => c instanceof InstancedMesh)).toHaveLength(2);
  part.dispose();
});

test('a frame that says nothing shows everything full: places clockwise from the top, caps below', () => {
  const part = createBeetles(around);
  part.update(loaded());
  expect(full(part.group)).toBe(5);
  const [first, second] = marks(part.group);
  // To the right of the top, then further down
  expect(first!.x).toBeGreaterThan(5);
  expect(first!.z).toBeLessThan(6);
  expect(second!.x).toBeGreaterThan(first!.x);
  expect(second!.z).toBeGreaterThan(first!.z);
  expect(hollow(part.group)).toEqual([0, 0]);
  const caps = marks(part.group, 'caps');
  expect(caps[0]!.x + caps[1]!.x).toBeCloseTo(10);
  for (const cap of caps) expect(cap.z - 6).toBeGreaterThan(0.9);
  part.dispose();
});

test('used ones are dim, a used cap is an outline, and all stay put when the beetle turns', () => {
  const part = createBeetles(around);
  part.update(loaded(3, 1));
  expect(full(part.group)).toBe(3);
  expect(hollow(part.group)).toEqual([0, 1]);
  const all = marks(part.group), caps = marks(part.group, 'caps');
  expect(all.slice(3).every((p) => p.size < all[0]!.size)).toBe(true);
  expect(caps[1]!.color).not.toBe(caps[0]!.color);
  part.update(loaded(3, 1, 1 / 60, 2));
  expect(marks(part.group)).toEqual(all);
  expect(marks(part.group, 'caps')).toEqual(caps);
  part.update(loaded(0, 0, 1));
  expect(full(part.group)).toBe(0);
  expect(marks(part.group)).toHaveLength(5);
  expect(hollow(part.group)).toEqual([1, 1]);
  part.dispose();
});

test('a place and a cap flash for a moment when they are used or filled', () => {
  const part = createBeetles(around);
  part.update(loaded(5, 2));
  const rest = marks(part.group), caps = marks(part.group, 'caps');
  for (const [shots, mines] of [[4, 1], [5, 2]]) {
    part.update(loaded(shots, mines));
    for (const changed of [marks(part.group)[4]!, marks(part.group, 'caps')[1]!]) {
      expect(changed.color).toBe('ffffff');
      expect(changed.size).toBeGreaterThan(1.1);
    }
    expect(marks(part.group).slice(0, 4)).toEqual(rest.slice(0, 4));
    part.update(loaded(shots, mines, 0.2));
  }
  expect(marks(part.group)).toEqual(rest);
  expect(marks(part.group, 'caps')).toEqual(caps);
  part.dispose();
});

test('hidden ones are invisible', () => {
  const part = createBeetles(around), moth = KIND_IDS.indexOf('moth');
  part.update(moment([pose(0, moth, { hidden: true })]));
  expect(beetles(part.group)[0]!.visible).toBe(false);
  part.update(moment([pose(0, moth)]));
  expect(beetles(part.group)[0]!.visible).toBe(true);
  part.dispose();
});

test('an id that means another kind on the next desk is built anew', () => {
  const part = createBeetles(around);
  part.update(moment([pose(0, KIND_IDS.indexOf('tack'))]));
  expect(find(part.group, 'legsA')).toBeUndefined();
  part.update(moment([pose(0, KIND_IDS.indexOf('crank'))]));
  expect(find(part.group, 'legsA')).toBeDefined();
  part.dispose();
});

test('players follow their colour', () => {
  const part = createBeetles(around);
  part.update(moment([pose(100, -1)]));
  const before = find(part.group, 'body').geometry;
  colors[0] = '#58cf6b';
  part.update(moment([pose(100, -1)]));
  expect(find(part.group, 'body').geometry).not.toBe(before);
  colors[0] = '#3d9bff';
  part.update(moment([pose(100, -1)]));
  expect(find(part.group, 'body').geometry).toBe(before);
  part.dispose();
});

test('the muzzle is where the rules say, whatever the body does', () => {
  const part = createBeetles(around);
  for (const horn of [0, 0.7, Math.PI / 2, 2.6, -Math.PI / 2, -2.2]) {
    part.update(moment([pose(100, -1, { horn, hull: 1.3 })]));
    const beetle = beetles(part.group)[0]!;
    expect(find(beetle, 'turret').rotation.y).toBeCloseTo(-horn);
    const tip = reach(beetle, horn);
    expect(tip.far).toBeCloseTo(MUZZLE, 3);
    expect(tip.low).toBeGreaterThan(0.2);
    expect(tip.high).toBeLessThan(0.45);
  }
  part.dispose();
});

test('a shot kicks the barrel back for a moment', () => {
  const part = createBeetles(around), p = pose(100, -1);
  part.update(moment([p]));
  part.push(frame([['shot', 0, 0, 100]]), false);
  part.update(moment([p]));
  expect(reach(beetles(part.group)[0]!, 0).far).toBeLessThan(MUZZLE - 0.05);
  part.update(moment([p], 1));
  expect(reach(beetles(part.group)[0]!, 0).far).toBeCloseTo(MUZZLE, 3);
  part.dispose();
});

test('every kind is low, small and cheap', () => {
  const part = createBeetles(around);
  part.update(moment(everyone().map((p) => ({ ...p, x: 0, z: 0 }))));
  for (const beetle of beetles(part.group)) {
    let calls = 0, triangles = 0;
    beetle.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      calls++;
      triangles += o.geometry.index!.count / 3;
    });
    const box = new Box3().setFromObject(beetle);
    expect(calls, beetle.name).toBeLessThanOrEqual(5);
    expect(triangles, beetle.name).toBeLessThan(3000);
    expect(box.max.y, beetle.name).toBeLessThan(0.75);
    expect(box.min.y, beetle.name).toBeGreaterThan(-0.05);
    expect(Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z), beetle.name).toBeLessThan(0.86);
  }
  part.dispose();
});

test('dispose leaves nothing', () => {
  const part = createBeetles(around);
  part.update(moment(everyone()));
  const made = new Set<object>(), gone = new Set<object>();
  part.group.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    for (const x of [o.geometry, o.material]) {
      made.add(x);
      x.addEventListener('dispose', () => gone.add(x));
    }
  });
  part.dispose();
  expect(part.group.children).toHaveLength(0);
  expect(gone.size).toBe(made.size);
});
