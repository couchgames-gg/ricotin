/** The places of the look lab, without a renderer: obstacles fill the tiles of the rules, what vanishes takes only itself, old desks are freed. */
import { Box3, BufferGeometry, InstancedMesh, Material, Matrix4, Mesh, Texture, Vector3, type Object3D } from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Frame } from '../core/frame';
import { mission } from '../core/levels';
import { BOOK, COLS, INK, ROWS, SUGAR } from '../core/map';
import { LOOKS, type LookId } from '../look/kit';
import { settings } from '../look/settings';
import type { Around, Part } from '../scene/parts';

/** A context that accepts everything and paints nothing */
const context: object = new Proxy({}, { get: (_, key) => (key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });

beforeAll(() => vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) }));
afterAll(() => vi.unstubAllGlobals());

const around: Around = { colors: () => [], aims: () => null, shake: () => {}, low: () => false };
const gridOf = (n: number): string => mission(n, 2, { rng: n }).grid.join('');
const frame = (grid: string): Frame => ({ phase: 'play', t: 0, mission: 1, last: 20, lives: 1, foes: 1, grid, tanks: [], shells: [], mines: [], events: [] });
const tilesOf = (grid: string, what: number): number[] => [...grid].flatMap((c, i) => (Number(c) === what ? [i] : []));
const mesh = (part: Part, name: string): Mesh => part.group.getObjectByName(name) as Mesh;
/** Where the walls and the liquid are, by look */
const NAMES: Record<LookId, { walls: string; wet: string; height: [number, number] }> = {
  table: { walls: 'blocks', wet: 'ink', height: [0.45, 0.6] },
  kit: { walls: 'books', wet: 'ink', height: [0.53, 0.57] },
  diorama: { walls: 'walls', wet: 'water', height: [0.45, 0.6] },
};

/** The tiles the stacks of sugar stand on, sorted */
function stacks(part: Part): number[] {
  const sugar = mesh(part, 'sugar') as InstancedMesh, m = new Matrix4(), at = new Vector3();
  return Array.from({ length: sugar.count }, (_, i) => { sugar.getMatrixAt(i, m); at.setFromMatrixPosition(m); return Math.floor(at.z) * COLS + Math.floor(at.x); }).sort((a, b) => a - b);
}
/** The tiles whose middle lies under a triangle that looks up and is higher than from. Water lies below the ground. */
function covered(part: Part, name: string, from: number): number[] {
  const g = mesh(part, name).geometry, at = g.getAttribute('position'), normal = g.getAttribute('normal'), out = new Set<number>();
  for (let i = 0; i < (at?.count ?? 0); i += 3) {
    if (normal.getY(i) < 0.99 || at.getY(i) < from) continue;
    const x = [at.getX(i), at.getX(i + 1), at.getX(i + 2)], z = [at.getZ(i), at.getZ(i + 1), at.getZ(i + 2)];
    for (let r = Math.floor(Math.min(...z)); r <= Math.max(...z); r++)
      for (let c = Math.floor(Math.min(...x)); c <= Math.max(...x); c++) {
        // A hair beside the middle, so that it is not on an edge between two triangles
        const px = c + 0.5013, pz = r + 0.5007;
        const sides = [0, 1, 2].map((k) => (x[(k + 1) % 3]! - x[k]!) * (pz - z[k]!) - (z[(k + 1) % 3]! - z[k]!) * (px - x[k]!));
        if (sides.every((s) => s >= 0) || sides.every((s) => s <= 0)) out.add(r * COLS + c);
      }
  }
  return [...out].sort((a, b) => a - b);
}

describe.each(LOOKS)('the %s setting', (look) => {
  const names = NAMES[look];
  const make = (): Part => settings[look]().field(around);

  it('has walls, sugar and liquid on exactly the tiles of the rules', () => {
    const part = make();
    for (const n of [1, 5, 9, 18, 20]) {
      const grid = gridOf(n);
      part.push(frame(grid), true);
      expect(stacks(part), `mission ${n}`).toEqual(tilesOf(grid, SUGAR));
      // Wall tops: in the diorama the face mesh has none, the broken tops are their own
      const tops = look === 'diorama' ? covered(part, 'wall-tops', 0.4) : covered(part, names.walls, 0.5);
      expect(tops, `mission ${n}`).toEqual(tilesOf(grid, BOOK));
      const wet = covered(part, names.wet, { table: 0.039, kit: 0.04, diorama: -1 }[look]);
      expect(wet, `mission ${n}`).toEqual(tilesOf(grid, INK));
      expect(mesh(part, names.wet).visible).toBe(tilesOf(grid, INK).length > 0);
    }
    part.dispose();
  });

  it('fills the outline of a block within 0.05 at the ground', () => {
    const part = make(), grid = new Array<number>(COLS * ROWS).fill(0);
    for (const c of [4, 5, 6]) grid[3 * COLS + c] = BOOK;
    grid[8 * COLS + 10] = SUGAR;
    part.push(frame(grid.join('')), true);
    const check = (box: Box3, x0: number, z0: number, x1: number, z1: number): void => {
      for (const [is, should] of [[box.min.x, x0], [box.min.z, z0], [box.max.x, x1], [box.max.z, z1]] as const) expect(Math.abs(is - should)).toBeLessThan(0.05);
      expect(box.max.y).toBeGreaterThanOrEqual(names.height[0]);
      expect(box.max.y).toBeLessThanOrEqual(names.height[1]);
    };
    const walls = mesh(part, names.walls).geometry;
    walls.computeBoundingBox();
    check(walls.boundingBox!, 4, 3, 7, 4);
    const sugar = mesh(part, 'sugar') as InstancedMesh, m = new Matrix4();
    sugar.geometry.computeBoundingBox();
    sugar.getMatrixAt(0, m);
    check(sugar.geometry.boundingBox!.clone().applyMatrix4(m), 10, 8, 11, 9);
    part.dispose();
  });

  it('takes away only the sugar that is gone and builds nothing anew', () => {
    const part = make(), grid = gridOf(9), before = tilesOf(grid, SUGAR);
    part.push(frame(grid), true);
    const gone = [before[0]!, before[5]!, before[before.length - 1]!];
    const meshes = (): Mesh[] => { const out: Mesh[] = []; part.group.traverse((o: Object3D) => { if (o instanceof Mesh) out.push(o); }); return out; };
    const geometries = meshes().map((m) => m.geometry);
    part.push(frame([...grid].map((c, i) => (gone.includes(i) ? '0' : c)).join('')), false);
    expect(stacks(part)).toEqual(before.filter((i) => !gone.includes(i)));
    meshes().forEach((m, i) => expect(m.geometry, m.name).toBe(geometries[i]));
    part.push(frame(grid), false);
    expect(stacks(part)).toEqual(before);
    part.dispose();
  });

  it('frees what belonged to the desk before, and everything in the end', () => {
    const part = make(), open = new Set<object>();
    const watch = (): void => part.group.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const materials = ([] as Material[]).concat(o.material);
      const textures = materials.flatMap((m) => Object.values(m).filter((v): v is Texture => v instanceof Texture));
      for (const thing of [o.geometry as BufferGeometry, ...materials, ...textures]) {
        if (open.has(thing)) continue;
        open.add(thing);
        (thing as BufferGeometry).addEventListener('dispose', () => open.delete(thing));
      }
    });
    part.push(frame(gridOf(1)), true);
    watch();
    const first = open.size;
    for (let n = 2; n <= 20; n++) { part.push(frame(gridOf(n)), true); watch(); }
    // Only the geometries of the desk that lies there are still open
    expect(open.size).toBe(first);
    part.dispose();
    expect(open.size).toBe(0);
  });
});

describe('the table, which has to run on a television', () => {
  it('takes at most 15 draw calls and 40000 triangles with the shadows, in every mission', () => {
    const part = settings.table().field(around);
    for (let n = 1; n <= 20; n++) {
      part.push(frame(gridOf(n)), true);
      let calls = 0, triangles = 0;
      part.group.traverse((o) => {
        if (!(o instanceof Mesh) || !o.visible) return;
        const g = o.geometry, one = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
        const times = o.castShadow ? 2 : 1;
        calls += times;
        triangles += times * one * (o instanceof InstancedMesh ? o.count : 1);
      });
      expect(calls, `mission ${n}`).toBeLessThanOrEqual(15);
      expect(triangles, `mission ${n}`).toBeLessThanOrEqual(40000);
    }
    part.dispose();
  });
});

describe('the rail of the table', () => {
  it('has its inner faces on the edge of the tiles, high enough for a shell, and nothing of it over the field', () => {
    const part = settings.table().field(around);
    part.push(frame(gridOf(1)), true);
    const at = mesh(part, 'rim').geometry.getAttribute('position');
    const high = [0, 0, 0, 0];
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), y = at.getY(i), z = at.getZ(i);
      expect(y > 0.001 && x > 0.001 && x < COLS - 0.001 && z > 0.001 && z < ROWS - 0.001).toBe(false);
      const inner = [Math.abs(z) < 1e-4 && x >= 0 && x <= COLS, Math.abs(z - ROWS) < 1e-4 && x >= 0 && x <= COLS, Math.abs(x) < 1e-4 && z >= 0 && z <= ROWS, Math.abs(x - COLS) < 1e-4 && z >= 0 && z <= ROWS];
      inner.forEach((is, side) => { if (is) high[side] = Math.max(high[side]!, y); });
    }
    for (const h of high) expect(h).toBeGreaterThan(0.27);
    part.dispose();
  });
});

describe('the light', () => {
  it('has one key light with shadows in each look', () => {
    for (const look of LOOKS) {
      const { objects, key } = settings[look]().lights();
      expect(objects).toContain(key);
      expect(key.castShadow).toBe(true);
      expect(objects.filter((o) => o.castShadow)).toEqual([key]);
    }
  });
});
