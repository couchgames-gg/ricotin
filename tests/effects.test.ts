import { InstancedMesh, Matrix4, Mesh, Vector3, type InstancedBufferGeometry, type InterleavedBufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { TICK } from '../core/content';
import { demo } from '../core/demo';
import { takeFrame, type Frame } from '../core/frame';
import { COLS, ROWS } from '../core/map';
import { createRun, isOver, stepRun } from '../core/run';
import type { EventName } from '../core/world';
import { createEffects } from '../scene/effects';
import type { Around, Moment } from '../scene/parts';

const NAMES: Record<EventName, true> = { shot: true, dart: true, bounce: true, puff: true, boom: true, crumble: true, dead: true, mine: true, go: true, clear: true, down: true, life: true };
const make = (low = false) => {
  const shakes: number[] = [];
  const around: Around = { colors: () => ['#3d9bff', '#ff5d5d'], aims: () => null, shake: (s) => shakes.push(s), low: () => low };
  const part = createEffects(around);
  const mesh = (name: string) => part.group.getObjectByName(name) as InstancedMesh;
  /** How many shapes, and their numbers */
  const sprites = (name: 'bits' | 'marks') => {
    const g = (part.group.getObjectByName(name) as Mesh<InstancedBufferGeometry>).geometry, a = (g.getAttribute('at') as InterleavedBufferAttribute).data.array as Float32Array;
    return { count: g.instanceCount, room: a.length / 13, data: Array.from(a.slice(0, g.instanceCount * 13)) };
  };
  return { part, mesh, sprites, shakes };
};
const frame = (more: Partial<Frame> = {}): Frame => ({
  phase: 'play', t: 0, mission: 1, last: 100, lives: 3, foes: 1, grid: '0'.repeat(COLS * ROWS),
  tanks: [[100, -1, 5, 5, 0, 0, 0], [1, 1, 10, 5, 3, 3, 0]], shells: [], mines: [], events: [], ...more,
});
const moment = (f: Frame, prev = f, dt = TICK, k = 1): Moment =>
  ({ frame: f, prev, k, dt, time: 1, poses: f.tanks.map(([id, who, x, z, hull, horn]) => ({ id, who, x, z, hull, horn, walked: 0, hidden: false })) });
const everything = (): Frame => frame({ events: (Object.keys(NAMES) as EventName[]).map((n) => [n, 6, 6, n === 'dead' ? 1 : 100]) });
const place = (mesh: InstancedMesh, i: number): Vector3 => { const m = new Matrix4(); mesh.getMatrixAt(i, m); return new Vector3().setFromMatrixPosition(m); };

test('every event of the rules is handled, and the explosions shake', () => {
  const { part, mesh, sprites, shakes } = make();
  part.push(everything(), true);
  part.update(moment(everything()));
  expect(shakes).toEqual([0.35, 0.25]);
  expect(sprites('bits').count).toBeGreaterThan(50);
  expect(mesh('springs').count).toBe(1);
  expect(mesh('keys').count).toBe(1);
  part.dispose();
});

test('a whole run goes through without an error', () => {
  const { part } = make(), run = createRun(3, 2, 100, 20);
  let prev = takeFrame(run);
  part.push(prev, true);
  for (let i = 0; i < 40 / TICK && !isOver(run); i++) {
    run.seats.forEach((_, s) => demo(run, s));
    stepRun(run);
    const f = takeFrame(run);
    part.push(f, f.mission !== prev.mission);
    part.update(moment(f, prev));
    prev = f;
  }
});

test('the pools never grow', () => {
  const { part, mesh, sprites } = make(), names = ['pellets', 'darts', 'caps', 'chips', 'springs', 'keys'];
  const rooms = () => [...names.map((n) => mesh(n).instanceMatrix.array.length), sprites('bits').room, sprites('marks').room];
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
  for (const n of names) expect(mesh(n).count).toBeLessThanOrEqual(mesh(n).instanceMatrix.count);
  for (const n of ['bits', 'marks'] as const) expect(sprites(n).count).toBeLessThanOrEqual(sprites(n).room);
});

test('a weak device gets half the pieces', () => {
  const count = (low: boolean) => {
    const { part, mesh, sprites } = make(low);
    part.push(frame({ events: [['boom', 6, 6, -1], ['dead', 8, 8, 1]] }), true);
    part.update(moment(frame()));
    return mesh('chips').count + sprites('bits').count;
  };
  expect(count(true)).toBeLessThan(count(false) * 0.7);
});

test('pause holds still', () => {
  const { part, mesh, sprites } = make(), f = { ...everything(), shells: [[7, 4, 4, 0, 1] as Frame['shells'][number]] };
  part.push(f, true);
  for (let i = 0; i < 5; i++) part.update(moment(f));
  const look = () => JSON.stringify([sprites('bits'), sprites('marks'), ['chips', 'springs', 'keys', 'darts'].map((n) => Array.from(mesh(n).instanceMatrix.array))]);
  part.update(moment(f, f, 0));
  const held = look();
  for (let i = 0; i < 30; i++) part.update(moment(f, f, 0));
  expect(look()).toBe(held);
  part.update(moment(f));
  expect(look()).not.toBe(held);
});

test('walking leaves tracks, also unseen, and a clean desk has nothing on it', () => {
  const { part, mesh, sprites } = make();
  part.push(frame(), true);
  for (let i = 1; i < 30; i++) part.push(frame({ tanks: [[2, 8, 3 + i * 0.05, 4, 0, 0, 1]] }), false);
  expect(sprites('marks').count).toBeGreaterThan(0);
  part.push(everything(), false);
  part.update(moment(frame()));
  part.push(frame({ mission: 2 }), true);
  part.update(moment(frame({ mission: 2, tanks: [] })));
  expect(sprites('marks').count).toBe(0);
  expect(sprites('bits').count).toBe(0);
  for (const n of ['pellets', 'darts', 'caps', 'chips', 'springs', 'keys']) expect(mesh(n).count).toBe(0);
});

test('one instance for every shell and mine, where it is', () => {
  const { part, mesh } = make();
  const prev = frame({ shells: [[1, 2, 3, 0, 0], [2, 8, 8, 1, 1]], mines: [[9, 4.5, 6.5, 0]] });
  const next = frame({ shells: [[2, 9, 8, 1, 1], [1, 3, 3, 0, 0], [3, 7, 7, 0, 0]], mines: [[9, 4.5, 6.5, 1], [10, 12, 2, 0]] });
  part.push(prev, true);
  part.push(next, false);
  part.update(moment(next, prev, TICK, 0.5));
  expect(mesh('pellets').count).toBe(2);
  expect(mesh('darts').count).toBe(1);
  expect(mesh('caps').count).toBe(2);
  expect(place(mesh('pellets'), 0).toArray()).toEqual([2.5, 0.25, 3]);
  expect(place(mesh('pellets'), 1).toArray()).toEqual([7, 0.25, 7]);
  expect(place(mesh('darts'), 0).toArray()).toEqual([8.5, 0.25, 8]);
  expect(place(mesh('caps'), 1).toArray()).toEqual([12, 0, 2]);
});
