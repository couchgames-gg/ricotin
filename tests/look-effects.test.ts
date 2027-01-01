import { InstancedMesh, Matrix4, Mesh, Vector3, type InstancedBufferGeometry, type InterleavedBufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { GRENADE, MINE, TICK } from '../core/content';
import { demo } from '../core/demo';
import { takeFrame, type Frame } from '../core/frame';
import { COLS, ROWS } from '../core/map';
import { createRun, isOver, stepRun } from '../core/run';
import type { EventName } from '../core/world';
import { createLookEffects } from '../look/effects';
import { PENCIL, RING, SHUT, SIGHT, STREAK, STRIDE, WAX } from '../look/effects-sprites';
import { LOOKS as ALL } from '../look/kit';
import type { Around, Moment } from '../scene/parts';

const NAMES: Record<EventName, true> = { shot: true, dart: true, rocket: true, bounce: true, puff: true, boom: true, crumble: true, dead: true, mine: true, go: true, clear: true, down: true, life: true, warn: true, hurt: true, wake: true, box: true, lob: true };
const HEAPS = ['chips', 'clods', 'wheels', 'links', 'hatches', 'turrets'], MESHES = ['shells', 'mines', ...HEAPS];

const LOOKS = ALL.filter((l) => l !== 'diorama');
const make = (look: (typeof LOOKS)[number] = 'table', low = false) => {
  const shakes: number[] = [];
  const around: Around = { colors: () => ['#3d9bff', '#ff5d5d'], aims: () => null, shake: (s) => shakes.push(s), low: () => low };
  const part = createLookEffects(look)(around);
  const mesh = (name: string) => part.group.getObjectByName(name) as InstancedMesh;
  /** How many shapes, and their numbers */
  const sprites = (name: 'bits' | 'marks' | 'landing') => {
    const g = (part.group.getObjectByName(name) as Mesh<InstancedBufferGeometry>).geometry, a = (g.getAttribute('at') as InterleavedBufferAttribute).data.array as Float32Array;
    return { count: g.instanceCount, room: a.length / STRIDE, data: Array.from(a.slice(0, g.instanceCount * STRIDE)) };
  };
  return { part, mesh, sprites, shakes };
};
const frame = (more: Partial<Frame> = {}): Frame => ({
  phase: 'play', t: 0, mission: 1, last: 100, lives: 3, foes: 1, grid: '0'.repeat(COLS * ROWS),
  tanks: [[100, -1, 5, 5, 0, 0, 0], [1, 1, 10, 5, 3, 3, 0]], shells: [], mines: [], events: [], ...more,
});
const moment = (f: Frame, prev = f, dt = TICK, k = 1): Moment =>
  ({ frame: f, prev, k, dt, time: 1, poses: f.tanks.map(([id, who, x, z, hull, horn]) => ({ id, who, x, z, hull, horn, hidden: false })) });
const everything = (): Frame => frame({ events: (Object.keys(NAMES) as EventName[]).map((n) => [n, 6, 6, n === 'dead' ? 1 : 100]) });
const place = (mesh: InstancedMesh, i: number): Vector3 => { const m = new Matrix4(); mesh.getMatrixAt(i, m); return new Vector3().setFromMatrixPosition(m); };

test('both looks handle every event, the explosions shake, at most 15 draw calls', () => {
  for (const look of LOOKS) {
    const { part, mesh, sprites, shakes } = make(look);
    part.push(everything(), true);
    part.update(moment(everything()));
    expect(shakes).toEqual([0.35, 0.25, 0.3]);
    expect(sprites('bits').count).toBeGreaterThan(50);
    expect(mesh('turrets').count).toBe(1);
    expect(mesh('wheels').count).toBeGreaterThan(0);
    // One call for every mesh that is shown, one more for each that throws a shadow. Rockets add theirs only while one flies
    let calls = 0;
    part.group.traverse((o) => { if (o instanceof Mesh && o.visible) calls += o.castShadow ? 2 : 1; });
    expect(calls).toBeLessThanOrEqual(15);
    part.dispose();
  }
});

test('a whole run goes through without an error', () => {
  const { part } = make(), run = createRun(3, 2, 100, 20);
  let prev = takeFrame(run);
  part.push(prev, true);
  for (let i = 0; i < 30 / TICK && !isOver(run); i++) {
    run.seats.forEach((_, s) => demo(run, s));
    stepRun(run);
    const f = takeFrame(run);
    part.push(f, f.mission !== prev.mission);
    part.update(moment(f, prev));
    prev = f;
  }
});

/** The table throws the cubes of its stacks, the others clods */
const meshes = (look: (typeof LOOKS)[number]): string[] => MESHES.map((n) => (n === 'clods' && look === 'table' ? 'cubes' : n));

test.each(LOOKS)('the pools never grow (%s)', (look) => {
  const { part, mesh, sprites } = make(look), MESHES = meshes(look);
  const rooms = () => [...MESHES.map((n) => mesh(n).instanceMatrix.array.length), sprites('bits').room, sprites('marks').room];
  const before = rooms(), children = part.group.children.length;
  const many = Array.from({ length: 300 }, (_, i): [number, number, number, number, number] => [i, 3, 3, 0, i % 2]);
  for (let i = 0; i < 600; i++) {
    const f = { ...everything(), shells: many, mines: many.map(([id, x, y]): [number, number, number, number] => [id, x, y, 1]) };
    f.tanks = [[100, -1, 2 + (i % 50) * 0.3, 5, 0, 0, 0]];
    part.push(f, false);
    if (i % 10 === 0) part.update(moment(f));
  }
  part.update(moment(everything()));
  expect(rooms()).toEqual(before);
  expect(part.group.children).toHaveLength(children);
  for (const n of MESHES) expect(mesh(n).count).toBeLessThanOrEqual(mesh(n).instanceMatrix.count);
  for (const n of ['bits', 'marks'] as const) expect(sprites(n).count).toBeLessThanOrEqual(sprites(n).room);
});

test('a weak device gets half the pieces', () => {
  const count = (low: boolean) => {
    const { part, mesh, sprites } = make('kit', low);
    part.push(frame({ events: [['boom', 6, 6, -1], ['dead', 8, 8, 1]] }), true);
    part.update(moment(frame()));
    return HEAPS.reduce((sum, n) => sum + mesh(n).count, 0) + sprites('bits').count;
  };
  expect(count(true)).toBeLessThan(count(false) * 0.7);
});

test.each(LOOKS)('pause holds still (%s)', (look) => {
  const { part, mesh, sprites } = make(look), MESHES = meshes(look), f = { ...everything(), shells: [[7, 4, 4, 0, 1] as Frame['shells'][number]] };
  part.push(f, true);
  for (let i = 0; i < 5; i++) part.update(moment(f));
  const clock = () => (part.group.getObjectByName('marks') as Mesh<InstancedBufferGeometry, import('three').ShaderMaterial>).material.uniforms.clock!.value as number;
  const seen = () => JSON.stringify([clock(), sprites('bits'), sprites('marks'), MESHES.map((n) => Array.from(mesh(n).instanceMatrix.array))]);
  part.update(moment(f, f, 0));
  const held = seen();
  for (let i = 0; i < 30; i++) part.update(moment(f, f, 0));
  expect(seen()).toBe(held);
  part.update(moment(f));
  expect(seen()).not.toBe(held);
});

test('model kit: driving leaves two tracks, and a clean desk has nothing on it', () => {
  const { part, mesh, sprites } = make('kit');
  part.push(frame({ tanks: [[2, 8, 3, 4, 0, 0, 1]] }), true);
  for (let i = 1; i < 30; i++) part.push(frame({ tanks: [[2, 8, 3 + i * 0.05, 4, 0, 0, 1]] }), false);
  part.update(moment(frame({ tanks: [] })));
  const prints = sprites('marks'), sides = new Set<number>();
  for (let i = 0; i < prints.count; i++) sides.add(Math.round(prints.data[i * STRIDE + 2]! * 100) / 100);
  // Left and right of the way, the same distance from it (the first places are for stains)
  sides.delete(0);
  const z = [...sides].sort();
  expect(z).toHaveLength(2);
  expect(z[0]! + z[1]!).toBeCloseTo(8, 1);
  part.push(everything(), false);
  part.update(moment(frame()));
  part.push(frame({ mission: 2, tanks: [] }), true);
  part.update(moment(frame({ mission: 2, tanks: [] })));
  expect(sprites('marks').count).toBe(0);
  expect(sprites('bits').count).toBe(0);
  for (const n of MESHES) expect(mesh(n).count).toBe(0);
});

test('the ring of an explosion ends where it stops killing', () => {
  const { part, sprites } = make();
  part.push(frame({ tanks: [], events: [['boom', 6, 7, -1]] }), true);
  for (let i = 0; i < 25; i++) part.update(moment(frame({ tanks: [] })));
  const { count, data } = sprites('bits');
  let widest = 0;
  // Shape 2 is the ring
  for (let i = 0; i < count; i++) if (data[i * STRIDE + 6] === 2) widest = Math.max(widest, data[i * STRIDE + 3]!);
  expect(widest).toBeCloseTo(MINE.blast, 2);
});

/** The shapes of one kind among the sprites: their numbers */
const shaped = (s: { count: number; data: number[] }, shape: number) => Array.from({ length: s.count }, (_, i) => s.data.slice(i * STRIDE, (i + 1) * STRIDE)).filter((one) => one[6] === shape);

test('map table: the way is drawn as one fine line, a wreck is struck out in red', () => {
  const { part, sprites } = make('table');
  part.push(frame({ tanks: [[2, 8, 3, 4, 0, 0, 0]] }), true);
  for (let i = 1; i < 30; i++) part.push(frame({ tanks: [[2, 8, 3 + i * 0.05, 4, 0, 0, 0]] }), false);
  part.update(moment(frame({ tanks: [] })));
  const lines = shaped(sprites('marks'), PENCIL);
  expect(lines.length).toBeGreaterThan(5);
  expect(new Set(lines.map((one) => one[2]))).toEqual(new Set([4]));
  part.push(frame({ events: [['dead', 8, 8, 1]] }), false);
  part.update(moment(frame()));
  expect(shaped(sprites('marks'), WAX)).toHaveLength(2);
});

test('map table: a bounce shows where, and the way in and out', () => {
  const { part, sprites } = make('table');
  part.push(frame({ tanks: [], shells: [[1, 5, 5, 0.5, 0]] }), true);
  part.update(moment(frame({ tanks: [] })));
  const before = shaped(sprites('bits'), STREAK).length;
  const next = frame({ tanks: [], shells: [[1, 5.1, 5, 2.6, 0]], events: [['bounce', 5.1, 5, 100]] });
  part.push(next, false);
  part.update(moment(next));
  expect(shaped(sprites('bits'), RING)).toHaveLength(1);
  // The two lines on top of the tracer of the shell itself
  expect(shaped(sprites('bits'), STREAK).length).toBe(before + 3);
});

test('map table: a stack flies apart into cubes', () => {
  const { part, mesh } = make('table');
  part.push(frame({ events: [['crumble', 6.5, 6.5, -1]] }), true);
  expect(mesh('cubes').count).toBeGreaterThan(8);
});

test('one instance for every shell and mine, where it is', () => {
  const { part, mesh } = make('kit');
  const prev = frame({ shells: [[1, 2, 3, 0, 0], [2, 8, 8, 1, 1]], mines: [[9, 4.5, 6.5, 0]] });
  const next = frame({ shells: [[2, 9, 8, 1, 1], [1, 3, 3, 0, 0], [3, 7, 7, 0, 0], [4, 12, 4, 0, 2]], mines: [[9, 4.5, 6.5, 1], [10, 12, 2, 0]] });
  part.push(prev, true);
  part.push(next, false);
  part.update(moment(next, prev, TICK, 0.5));
  // The dart that a shell stops, and the rocket that nothing stops: two things, the second much larger
  expect([mesh('shells').count, mesh('darts').count, mesh('heavies').count]).toEqual([2, 1, 1]);
  const long = (name: string): number => { const m = mesh(name); m.geometry.computeBoundingBox(); const { min, max } = m.geometry.boundingBox!; return (max.x - min.x) * m.instanceMatrix.array[0]! / (name === 'darts' ? Math.cos(1) : 1); };
  expect(long('heavies') / long('darts')).toBeGreaterThan(1.7);
  expect(mesh('mines').count).toBe(2);
  expect([place(mesh('darts'), 0).x, place(mesh('darts'), 0).z]).toEqual([8.5, 8]);
  expect([place(mesh('shells'), 0).x, place(mesh('shells'), 0).z]).toEqual([2.5, 3]);
  // Lying on the mat, not sunk into it
  expect([place(mesh('mines'), 1).x, place(mesh('mines'), 1).z]).toEqual([12, 2]);
  expect(place(mesh('mines'), 1).y).toBeCloseTo(0);
});

test('a rocket flies with its wire and the ring of its time, and goes off as small as its charge', () => {
  const { part, mesh, sprites, shakes } = make('table');
  const at = (x: number, left: number): Frame => frame({ tanks: [[1, -1, 3, 5, 0, 0, 0]], rockets: [[7, x, 5, 0, 0, left]], steering: [1] });
  part.push(at(3.5, 3), true);
  for (let i = 0; i < 20; i++) { const f = at(3.5 + i * 0.2, 3 - i * 0.1); part.push(f, false); part.update(moment(f)); }
  expect(mesh('rockets').count).toBe(1);
  // The wire: several pieces from the tank to the tail
  expect(shaped(sprites('bits'), PENCIL).length).toBeGreaterThan(5);
  // No dashes of an aim line while the crew steers
  expect(shaped(sprites('bits'), WAX)).toHaveLength(0);
  const gone = frame({ tanks: [], events: [['boom', 12, 12, 100, 0.8]] });
  part.push(gone, false);
  for (let i = 0; i < 25; i++) part.update(moment(frame({ tanks: [] })));
  expect(mesh('rockets').count).toBe(0);
  expect(shakes).toEqual([0.15]);
  let widest = 0;
  for (const one of shaped(sprites('bits'), RING)) widest = Math.max(widest, one[3]!);
  expect(widest).toBeCloseTo(0.8, 2);
});

test('the ring of a launcher closes where it goes no further', () => {
  const { part, sprites } = make('table');
  const at = (held: number): Frame => frame({ tanks: [[100, -1, 3, 5, 0, 0, 0]], aiming: [[100, 9, 5, 0.75, held]] });
  for (const [held, shape] of [[GRENADE.full - 0.1, SIGHT], [GRENADE.full, Math.fround(SHUT)]] as const) {
    part.push(at(held), true);
    part.update(moment(at(held)));
    expect(shaped(sprites('landing'), shape)).toHaveLength(1);
  }
});
