import { MeshStandardMaterial, ShaderLib, Vector3, type BufferAttribute, type BufferGeometry, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { UPGRADE_IDS, type UpgradeId } from '../core/content';
import { TANK_IDS, type TankId } from '../core/roster';
import { dress } from '../look/dress';
import { SLOTS, type Piece, type TankShape } from '../look/kit';
import { flattenShape, isSprocket, lightable, masksFor, poseOf, setHighlight } from '../look/parts';
import { makeShape } from '../look/shapes';

function compile(m: MeshStandardMaterial): WebGLProgramParametersWithUniforms {
  const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader } as WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(shader, undefined as unknown as WebGLRenderer);
  return shader;
}

/** Surface area of triangles in a non-indexed geometry, total and marked with part = 1 */
function areaOf(g: BufferGeometry, part?: BufferAttribute): { total: number; lit: number } {
  const p = g.getAttribute('position'), a = new Vector3(), b = new Vector3(), c = new Vector3(), ab = new Vector3(), ac = new Vector3();
  let total = 0, lit = 0;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    const area = ab.cross(ac).length() * 0.5;
    total += area;
    if (part && (part.getX(i) > 0.5 || part.getX(i + 1) > 0.5 || part.getX(i + 2) > 0.5)) lit += area;
  }
  return { total, lit };
}

function pieceArea(piece: Piece, masks?: Partial<Record<string, BufferAttribute>>, copies = 1): { total: number; lit: number } {
  let total = 0, lit = 0;
  for (const slot of SLOTS) {
    if (slot === 'decal') continue;
    const g = piece[slot];
    if (!g) continue;
    const r = areaOf(g, masks?.[slot]);
    total += r.total * copies;
    lit += r.lit * copies;
  }
  return { total, lit };
}

function coverage(shape: TankShape, upgrade: UpgradeId): { share: number; lit: number; total: number } {
  const m = masksFor(shape, upgrade);
  const parts = [
    pieceArea(shape.hull, m.hull),
    pieceArea(shape.turret, m.turret),
    pieceArea(shape.gun, m.gun),
    ...shape.wheels.map((w, i) => {
      const r = pieceArea(w.piece, undefined, w.at.length);
      return { total: r.total, lit: m.wheels[i] ? r.total : 0 };
    }),
    pieceArea(shape.link, undefined, shape.links * 2),
  ];
  const total = parts.reduce((sum, p) => sum + p.total, 0);
  const lit = parts.reduce((sum, p) => sum + p.lit, 0);
  return { share: lit / total, lit, total };
}

describe('look/parts', () => {
  it('patches every slot of dress() cleanly without touching the base program cache key', () => {
    const plain = dress('tiger', 'table', '#ff0000', 'germany');
    const lit = dress('tiger', 'table', '#ff0000', 'germany');
    for (const slot of SLOTS) lightable(lit.materials[slot]);
    setHighlight(lit.materials, 1, 0.8);
    for (const slot of SLOTS) {
      const baseKey = plain.materials[slot].customProgramCacheKey();
      const litKey = lit.materials[slot].customProgramCacheKey();
      expect(litKey).toBe(`${baseKey}-lit`);
      const { vertexShader, fragmentShader, uniforms } = compile(lit.materials[slot] as MeshStandardMaterial);
      expect(vertexShader, slot).toContain('vPart = part;');
      expect(fragmentShader, slot).toContain('float lit = vPart * uLitBy;');
      expect(fragmentShader, slot).toContain('totalEmissiveRadiance += uLit * lit * 0.16;');
      expect(fragmentShader, slot).toContain('uDull * (1.0 - lit)');
      expect(uniforms.uLitBy!.value).toBe(1);
      expect(uniforms.uDull!.value).toBe(0.8);
      // Base dress material stays untouched
      const baseShader = compile(plain.materials[slot] as MeshStandardMaterial);
      expect(baseShader.fragmentShader).not.toContain('uLitBy');
    }
    plain.dispose();
    lit.dispose();
  });

  it('finds the drive sprocket on both sides of every tank', () => {
    for (const tank of TANK_IDS) {
      const shape = makeShape(tank);
      const sprockets = shape.wheels.filter(isSprocket);
      expect(sprockets, tank).toHaveLength(2);
      expect(sprockets[0]!.at[0]![2]).toBeCloseTo(-sprockets[1]!.at[0]![2]);
    }
  });

  it('marks a clear part of the tank for every improvement on every tank, neither nothing nor almost the whole tank', () => {
    for (const tank of TANK_IDS as readonly TankId[]) {
      const shape = flattenShape(makeShape(tank));
      // Unlit leaves every vertex at 0
      const none = masksFor(shape, null);
      for (const piece of [none.hull, none.turret, none.gun])
        for (const attr of Object.values(piece)) expect(Array.from(attr!.array).every((v) => v === 0)).toBe(true);
      expect(none.wheels.every((v) => !v)).toBe(true);

      for (const upgrade of UPGRADE_IDS) {
        const { share, lit } = coverage(shape, upgrade);
        const pose = poseOf(shape, upgrade);
        expect(Number.isFinite(pose.hull) && Number.isFinite(pose.horn), `${tank}/${upgrade}`).toBe(true);
        // Decals stay unlit so numbers and flags remain readable
        for (const dec of [masksFor(shape, upgrade).hull.decal, masksFor(shape, upgrade).turret.decal]) {
          if (!dec) continue;
          expect(Array.from(dec.array).every((v) => v === 0), `${tank}/${upgrade} decal`).toBe(true);
        }
        expect(lit, `${tank}/${upgrade} must mark something`).toBeGreaterThan(0);
        // At least 0.5% and at most 45% of the tank's surface area
        expect(share, `${tank}/${upgrade} too small (${(share * 100).toFixed(2)}%)`).toBeGreaterThan(0.005);
        expect(share, `${tank}/${upgrade} too large (${(share * 100).toFixed(2)}%)`).toBeLessThan(0.45);
      }
    }
  });
});
