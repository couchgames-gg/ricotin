/** The desk in 3D, without a renderer: blocks stand where the rules have them, blown sugar takes only itself, old desks are freed. */
import { Box3, BufferGeometry, InstancedMesh, Matrix4, Mesh, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Frame } from '../core/frame';
import { mission } from '../core/levels';
import { BOOK, COLS, ROWS, SUGAR } from '../core/map';
import { createDesk } from '../scene/desk';
import { HEIGHT, type Around } from '../scene/parts';

/** A context that accepts everything and paints nothing */
const context: object = new Proxy({}, { get: (_, key) => (key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });

beforeAll(() => vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) }));
afterAll(() => vi.unstubAllGlobals());

let low = false;
const around: Around = { colors: () => [], aims: () => null, shake: () => {}, low: () => low };
const gridOf = (n: number): string => mission(n, 2, { rng: n }).grid.join('');
const frame = (grid: string): Frame => ({ phase: 'play', t: 0, mission: 1, last: 20, lives: 1, foes: 1, grid, tanks: [], shells: [], mines: [], events: [] });
function make() {
  const desk = createDesk(around);
  const mesh = (name: string): Mesh => desk.group.getObjectByName(name) as Mesh;
  return { desk, mesh, books: () => mesh('books'), sugar: () => mesh('sugar') as InstancedMesh };
}
/** The tiles the cubes stand on, sorted */
function cubes(sugar: InstancedMesh): number[] {
  const m = new Matrix4(), at = new Vector3();
  return Array.from({ length: sugar.count }, (_, i) => { sugar.getMatrixAt(i, m); at.setFromMatrixPosition(m); return Math.floor(at.z) * COLS + Math.floor(at.x); }).sort((a, b) => a - b);
}
const tilesOf = (grid: string, what: number): number[] => [...grid].flatMap((c, i) => (Number(c) === what ? [i] : []));

describe('the desk', () => {
  it('has a block on exactly the tiles of the rules, in every mission', () => {
    const { desk, books, sugar } = make();
    for (let n = 1; n <= 20; n++) {
      const grid = gridOf(n);
      desk.push(frame(grid), true);
      expect(cubes(sugar()), `mission ${n}`).toEqual(tilesOf(grid, SUGAR));
      // Which tiles the flat tops of the books cover
      const at = books().geometry.getAttribute('position'), normal = books().geometry.getAttribute('normal'), covered = new Set<number>();
      for (let i = 0; i < at.count; i += 3) {
        if (normal.getY(i) < 0.99 || normal.getY(i + 1) < 0.99 || Math.abs(at.getY(i) - HEIGHT) > 0.001) continue;
        const x = (at.getX(i) + at.getX(i + 1) + at.getX(i + 2)) / 3, z = (at.getZ(i) + at.getZ(i + 1) + at.getZ(i + 2)) / 3;
        covered.add(Math.floor(z) * COLS + Math.floor(x));
      }
      for (const i of covered) expect(Number(grid[i]), `mission ${n}, tile ${i}`).toBe(BOOK);
      expect(covered.size > 0, `mission ${n}`).toBe(tilesOf(grid, BOOK).length > 0);
    }
  });

  it('matches the outline and height of a block within 0.05', () => {
    const { desk, books, sugar } = make(), grid = new Array<number>(COLS * ROWS).fill(0);
    for (const c of [4, 5, 6]) grid[3 * COLS + c] = BOOK;
    grid[8 * COLS + 10] = SUGAR;
    desk.push(frame(grid.join('')), true);
    const check = (box: Box3, x0: number, z0: number, x1: number, z1: number) => {
      for (const [is, should] of [[box.min.x, x0], [box.min.z, z0], [box.max.x, x1], [box.max.z, z1], [box.max.y, HEIGHT]] as const) expect(Math.abs(is - should)).toBeLessThan(0.05);
    };
    books().geometry.computeBoundingBox();
    check(books().geometry.boundingBox!, 4, 3, 7, 4);
    const cube = sugar(), m = new Matrix4();
    cube.geometry.computeBoundingBox();
    cube.getMatrixAt(0, m);
    check(cube.geometry.boundingBox!.clone().applyMatrix4(m), 10, 8, 11, 9);
  });

  it('takes away only the sugar that is gone and builds nothing anew', () => {
    const { desk, books, sugar } = make(), grid = gridOf(9);
    desk.push(frame(grid), true);
    const before = tilesOf(grid, SUGAR), gone = [before[0]!, before[5]!, before[before.length - 1]!], geometry = books().geometry, cube = sugar().geometry;
    const next = [...grid].map((c, i) => (gone.includes(i) ? '0' : c)).join('');
    desk.push(frame(next), false);
    expect(cubes(sugar())).toEqual(before.filter((i) => !gone.includes(i)));
    expect(books().geometry).toBe(geometry);
    expect(sugar().geometry).toBe(cube);
    desk.push(frame(grid), false);
    expect(cubes(sugar())).toEqual(before);
  });

  it('frees the desk before when a new mission begins, and everything in the end', () => {
    const { desk, books, mesh } = make();
    let freed = 0;
    for (let n = 1; n <= 20; n++) {
      desk.push(frame(gridOf(n)), true);
      books().geometry.addEventListener('dispose', () => freed++);
      mesh('pages').geometry.addEventListener('dispose', () => freed++);
    }
    expect(freed).toBe(38);
    const all = desk.group.children as Mesh[], open = new Set<BufferGeometry | object>();
    for (const o of all) for (const thing of [o.geometry, o.material as import('three').Material]) {
      open.add(thing);
      (thing as BufferGeometry).addEventListener('dispose', () => open.delete(thing));
    }
    expect(all).toHaveLength(7);
    desk.dispose();
    expect(open.size).toBe(0);
  });

  it('drops the extras on a weak device, also while it runs', () => {
    const { desk, books, mesh } = make();
    desk.push(frame(gridOf(9)), true);
    expect(mesh('things').visible && books().castShadow).toBe(true);
    low = true;
    desk.update({ frame: frame(gridOf(9)), prev: frame(gridOf(9)), k: 1, dt: 0, time: 0, poses: [] });
    expect(mesh('things').visible || books().castShadow).toBe(false);
    low = false;
  });
});
