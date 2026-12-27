import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { TANKS } from '../look/kit';
import { TANK_IDS } from '../core/roster';
import type { Piece, TankId, TankShape } from '../look/kit';
import { makeShape, SCALE } from '../look/shapes';

/** Real metres, and what was counted on the real running gear */
const REAL = {
  sherman: { length: 6.27, width: 2.67, height: 2.94, tracks: 2.108, shoe: 0.421, links: 79, road: 0.254, wheels: 6, gunAt: 2.235, barrel: 2.85 },
  t34: { length: 5.92, width: 3.0, height: 2.45, tracks: 2.45, shoe: 0.5, links: 72, road: 0.415, wheels: 5, gunAt: 1.9, barrel: 2.62 },
  tiger: { length: 6.316, width: 3.705, height: 3.0, tracks: 2.82, shoe: 0.725, links: 96, road: 0.4, wheels: 8, gunAt: 2.195, barrel: 5.14 },
  panzer3: { length: 5.56, width: 2.9, height: 2.5, tracks: 2.49, shoe: 0.4, links: 93, road: 0.26, wheels: 6, gunAt: 1.95, barrel: 3.45 },
  panzer4: { length: 5.92, width: 3.33, height: 2.68, tracks: 2.45, shoe: 0.4, links: 99, road: 0.235, wheels: 8, gunAt: 2.06, barrel: 4.06 },
  panther: { length: 6.87, width: 3.42, height: 2.99, tracks: 2.61, shoe: 0.66, links: 87, road: 0.43, wheels: 8, gunAt: 2.3, barrel: 5.22 },
  churchill: { length: 7.44, width: 3.25, height: 2.49, tracks: 2.32, shoe: 0.56, links: 80, road: 0.127, wheels: 22, gunAt: 1.96, barrel: 3.55 },
  cromwell: { length: 6.35, width: 2.91, height: 2.49, tracks: 2.51, shoe: 0.39, links: 94, road: 0.405, wheels: 5, gunAt: 1.96, barrel: 3.3 },
  kv1: { length: 6.75, width: 3.32, height: 2.71, tracks: 2.62, shoe: 0.7, links: 85, road: 0.3, wheels: 6, gunAt: 2.16, barrel: 3.7 },
} as const;

const shapes = Object.fromEntries(TANKS.map((id) => [id, makeShape(id)])) as Record<TankId, TankShape>;

const all = (piece: Piece): BufferGeometry[] => Object.values(piece) as BufferGeometry[];
const triangles = (piece: Piece): number => all(piece).reduce((n, g) => n + g.getAttribute('position').count / 3, 0);
const drawn = (s: TankShape): number =>
  triangles(s.hull) + triangles(s.turret) + triangles(s.gun) + s.wheels.reduce((n, w) => n + triangles(w.piece) * w.at.length, 0);
/** Smallest and largest value of one axis over some geometry, in metres */
function span(list: (BufferGeometry | undefined)[], axis: 0 | 1 | 2): [number, number] {
  let low = Infinity, high = -Infinity;
  for (const g of list) {
    if (!g) continue;
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const v = p.getComponent(i, axis) / SCALE;
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
  }
  return [low, high];
}
const near = (value: number, real: number, share = 0.03): void => {
  expect(Math.abs(value - real) / real, `${value.toFixed(3)} against ${real}`).toBeLessThanOrEqual(share);
};

describe.each(TANKS)('the %s', (id) => {
  const s = shapes[id], real = REAL[id];

  it('has the size and proportions of the real one', () => {
    const [back, front] = span([s.hull.paint], 0);
    near(front - back, real.length);
    near((front + back) / 2 + real.length, real.length);
    const [left, right] = span([s.hull.paint], 2);
    near(right - left, real.width);
    near(span([s.hull.paint, s.turret.paint], 1)[1], real.height);
    near((2 * s.trackAt) / SCALE, real.tracks);
    const shoe = span([s.link.steel], 2);
    near(shoe[1] - shoe[0], real.shoe, 0.06);
    near(s.muzzleY / SCALE, real.gunAt);
    expect(Math.abs(s.links - real.links)).toBeLessThanOrEqual(2);
    const road = s.wheels[0]!;
    near(road.radius / SCALE, real.road);
    // The first two kinds, or four for interleaved wheels, carry the road wheels of both sides
    const kinds = id === 'tiger' || id === 'panther' ? 4 : 2;
    expect(s.wheels.slice(0, kinds).reduce((n, w) => n + w.at.length, 0)).toBe(real.wheels * 2);
  });

  it('ends its barrel where it says', () => {
    near(span([s.gun.paint], 0)[1], s.muzzle / SCALE, 0.005);
    near(s.muzzle / SCALE, real.barrel);
    const [low, high] = span([s.gun.paint], 1);
    expect(s.muzzleY / SCALE).toBeGreaterThan(low);
    expect(s.muzzleY / SCALE).toBeLessThan(high);
  });

  it('stands on the ground', () => {
    for (let i = 0; i < s.links; i++) expect(s.path((i * s.around) / s.links).y).toBeGreaterThan(0);
    // The lowest of the hull and its suspension: well clear of the ground
    expect(span([s.hull.paint], 1)[0]).toBeGreaterThan(0.2);
  });

  it('has a closed track without jumps that runs forwards on top', () => {
    const step = s.around / 600;
    let top = s.path(0), highest = -Infinity;
    for (let i = 0; i < 600; i++) {
      const a = s.path(i * step), b = s.path((i + 1) * step);
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(step * 1.01);
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(step * 0.8);
      if (a.y > highest) [top, highest] = [a, a.y];
    }
    expect(Math.cos(top.angle)).toBeGreaterThan(0.9);
    const first = s.path(0), again = s.path(s.around), before = s.path(-step);
    expect(Math.hypot(first.x - again.x, first.y - again.y)).toBeLessThan(1e-6);
    expect(Math.hypot(first.x - before.x, first.y - before.y)).toBeLessThanOrEqual(step * 1.01);
  });

  it('has all attributes, with uv and masks in range', () => {
    const pieces = [s.hull, s.turret, s.gun, s.link, ...s.wheels.map((w) => w.piece)];
    for (const piece of pieces)
      for (const [slot, geometry] of Object.entries(piece)) {
        const g = geometry as BufferGeometry, count = g.getAttribute('position').count;
        for (const name of ['position', 'normal', 'uv', 'color']) {
          expect(g.getAttribute(name)?.count, `${slot} ${name}`).toBe(count);
          expect(Array.from(g.getAttribute(name).array).every(Number.isFinite), `${slot} ${name}`).toBe(true);
        }
        const c = g.getAttribute('color').array;
        expect(c.every((v) => v >= 0 && v <= 1)).toBe(true);
        if (slot === 'decal') expect(g.getAttribute('uv').array.every((v) => v >= 0 && v <= 1)).toBe(true);
      }
  });

  it('puts number and flag on both sides of the turret and a large flag on the rear deck, each in its half of the sheet', () => {
    const found = (g: BufferGeometry): string[] => {
      const p = g.getAttribute('position'), uv = g.getAttribute('uv'), seen = new Set<string>();
      for (let i = 0; i < p.count; i += 3) {
        const u = (uv.getX(i) + uv.getX(i + 1) + uv.getX(i + 2)) / 3;
        seen.add(`${Math.sign(p.getZ(i))} ${u < 0.5 ? 'number' : 'flag'}`);
      }
      return [...seen].sort();
    };
    expect(found(s.turret.decal!)).toEqual(['-1 flag', '-1 number', '1 flag', '1 number']);
    // Nothing on the hull but the flag: no emblem
    const deck = s.hull.decal!, uv = deck.getAttribute('uv').array;
    for (let i = 0; i < uv.length; i += 2) expect(uv[i]!).toBeGreaterThanOrEqual(0.5);
    expect(span([deck], 0)[1]).toBeLessThan(-1);
    expect(span([deck], 2)[1] - span([deck], 2)[0]).toBeGreaterThan(1.6);
  });

  it('stays in its budget of triangles', () => {
    expect(drawn(s)).toBeLessThan(12000);
    expect(triangles(s.link)).toBeGreaterThanOrEqual(60);
    expect(triangles(s.link)).toBeLessThanOrEqual(120);
    const light = makeShape(id, 0.5);
    expect(drawn(light)).toBeLessThan(7500);
    expect(drawn(light)).toBeLessThan(drawn(s) * 0.75);
  });
});

describe('all of them together', () => {
  it('are the tanks of the roster', () => {
    expect(Object.keys(REAL).sort()).toEqual([...TANK_IDS].sort());
  });
  it('have one scale, the Tiger hull 1.15 tiles long', () => {
    const x = shapes.tiger.hull.paint!;
    x.computeBoundingBox();
    near(x.boundingBox!.max.x - x.boundingBox!.min.x, 1.15);
  });
  it('are built quickly', () => {
    for (const id of TANKS) makeShape(id);
    // The quickest of three: another program on the same machine must not decide this
    const times = [1, 2, 3].map(() => {
      const start = performance.now();
      for (const id of TANKS) makeShape(id);
      return (performance.now() - start) / TANKS.length;
    });
    // The shared machines of GitHub are several times slower
    expect(Math.min(...times)).toBeLessThan(process.env.CI ? 300 : 100);
  });
});
