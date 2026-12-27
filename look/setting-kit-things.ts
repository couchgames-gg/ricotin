/** What a model builder has lying around the mat: paint pots, brushes, a sprue with parts, tweezers, a knife, glue. All dark and quiet. */
import { BufferGeometry, Color, CylinderGeometry, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, Quaternion, TorusGeometry, Vector2, Vector3, type Group, type Texture } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { COLS, ROWS } from '../core/map';
import { Geo, hash, place, refill, solid } from './setting-util';

/** The mat is this thick, the wood lies below */
export const THICK = 0.09;

export function createThings(group: Group, mirror: Texture): Mesh[] {
  const matte = new Geo(), shiny = new Geo(), metal = new Geo(), y0 = -THICK;
  const UP = new Vector3(0, 1, 0);
  const c = (hex: string): Color => new Color(hex);
  /** Around the upright axis: pairs of radius and height */
  const turned = (geo: Geo, profile: readonly (readonly [number, number])[], m: Matrix4, color: string, parts = 20): void => {
    const lathe = new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), parts).toNonIndexed();
    lathe.computeVertexNormals();
    geo.add(lathe, m, c(color));
  };
  /** A round rod from a to b */
  const rod = (geo: Geo, a: readonly [number, number, number], b: readonly [number, number, number], r0: number, r1: number, color: string, parts = 8): void => {
    const from = new Vector3(...a), way = new Vector3(...b).sub(from), long = way.length();
    const g = new CylinderGeometry(r1, r0, long, parts).translate(0, long / 2, 0);
    const m = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(UP, way.normalize())).setPosition(from);
    geo.add(g, m, c(color));
  };
  const box = (geo: Geo, sx: number, sy: number, sz: number, x: number, y: number, z: number, turn: number, color: string, round = 0.03): void =>
    geo.add(new RoundedBoxGeometry(sx, sy, sz, 1, Math.min(round, sx / 2.2, sy / 2.2, sz / 2.2)), place(x, y, z, turn), c(color));

  // Jars of paint: glass with the colour in it, a printed band, a black or tin lid
  const pot = (x: number, z: number, r: number, paint: string, open = false): void => {
    const m = place(x, y0, z, hash(x * 10, z * 10) * 6), h = r * 1.15;
    turned(shiny, [[0, 0], [r * 0.93, 0], [r, 0.08], [r, h - 0.1], [r * 0.82, h], [r * 0.7, h + 0.1], [0, h + 0.1]], m, paint);
    turned(matte, [[r * 1.012, h * 0.24], [r * 1.012, h * 0.68]], m, '#a89e88');
    turned(matte, [[r * 1.02, h * 0.5], [r * 1.02, h * 0.62]], m, paint);
    if (!open) {
      turned(metal, [[r * 0.8, h + 0.08], [r * 0.8, h + 0.34], [r * 0.74, h + 0.38], [0, h + 0.38]], m, '#4a4c50');
      turned(shiny, [[0, h + 0.385], [r * 0.5, h + 0.385]], m, paint);
    } else {
      turned(metal, [[r * 0.72, h + 0.1], [r * 0.72, h + 0.17], [r * 0.6, h + 0.17], [r * 0.6, h + 0.11]], m, '#77787a');
      turned(shiny, [[0, h + 0.13], [r * 0.6, h + 0.12]], m, paint);
      // Its lid lies beside it, with a drop of the paint in it
      turned(metal, [[0, 0.02], [r * 0.7, 0.02], [r * 0.72, 0], [r * 0.82, 0], [r * 0.8, 0.26], [r * 0.73, 0.26]], place(x + r * 2, y0, z + r * 0.7), '#4a4c50');
      turned(shiny, [[0, 0.035], [r * 0.45, 0.028]], place(x + r * 2.1, y0, z + r * 0.75), paint);
    }
  };
  pot(-2.2, 1.0, 0.68, '#4c5434');
  pot(-3.55, 2.1, 0.68, '#8a7440');
  pot(-1.85, 2.65, 0.6, '#5d3226', true);
  pot(-3.1, 4.0, 0.68, '#2e3436');
  pot(15.4, -2.0, 0.66, '#3d4a58');
  pot(17.0, -2.5, 0.66, '#6b6a62');
  pot(18.6, -1.8, 0.58, '#6e2a24');

  // Two brushes: wooden handle, tin ferrule, dark hair
  const brush = (x: number, z: number, turn: number, long: number, color: string): void => {
    const dx = Math.cos(turn), dz = Math.sin(turn), at = (d: number): [number, number, number] => [x + dx * d, y0 + 0.14, z + dz * d];
    rod(shiny, at(0), at(long * 0.25), 0.05, 0.12, color);
    rod(shiny, at(long * 0.25), at(long * 0.68), 0.12, 0.085, color);
    rod(metal, at(long * 0.68), at(long * 0.85), 0.095, 0.11, '#9a9da2');
    rod(matte, at(long * 0.85), at(long * 0.93), 0.1, 0.09, '#4a3322');
    rod(matte, at(long * 0.93), at(long), 0.09, 0.004, '#3a2a1c');
  };
  brush(-1.45, 6.2, 1.66, 5.6, '#6b2620');
  brush(-2.4, 6.9, 1.5, 4.6, '#1f3a52');

  // The sprue: the frame of grey plastic with what has not been cut off yet
  const plastic = '#777b6c';
  const sx = 23.45, sz = 1.6, sy = y0 + 0.08;
  const sprue = (ax: number, az: number, bx: number, bz: number, r = 0.07): void => rod(matte, [sx + ax, sy, sz + az], [sx + bx, sy, sz + bz], r, r, plastic, 6);
  for (const az of [0, 2.1, 4.3, 6.2]) sprue(0, az, 3.6, az);
  for (const ax of [0, 3.6]) sprue(ax, 0, ax, 6.2, 0.09);
  sprue(1.8, 0, 1.8, 2.1, 0.05);
  // Road wheels, a turret top, a hull plate, barrels, small fittings, each on a little gate
  for (let i = 0; i < 4; i++) {
    const x = sx + 0.5 + i * 0.85;
    matte.add(new CylinderGeometry(0.31, 0.31, 0.1, 18), place(x, sy, sz + 1.05), c(plastic));
    matte.add(new TorusGeometry(0.21, 0.035, 5, 18).rotateX(Math.PI / 2), place(x, sy + 0.06, sz + 1.05), c(plastic));
    matte.add(new CylinderGeometry(0.08, 0.1, 0.09, 8), place(x, sy + 0.08, sz + 1.05), c(plastic));
    sprue(0.5 + i * 0.85, 1.36, 0.5 + i * 0.85, 2.1, 0.035);
  }
  box(matte, 1.3, 0.13, 1.5, sx + 0.95, sy, sz + 3.2, 0, plastic, 0.06);
  box(matte, 0.5, 0.07, 0.4, sx + 0.95, sy + 0.1, sz + 2.95, 0, plastic);
  turned(matte, [[0.55, 0], [0.5, 0.22], [0.3, 0.3], [0, 0.31]], place(sx + 2.65, sy - 0.05, sz + 3.2), plastic, 16);
  turned(matte, [[0.14, 0.3], [0.13, 0.38], [0, 0.39]], place(sx + 2.45, sy - 0.05, sz + 3.05), plastic, 10);
  for (const [ax, az, bx, bz] of [[0.95, 2.1, 0.95, 2.45], [2.65, 2.1, 2.65, 2.65], [0, 3.2, 0.3, 3.2], [3.6, 3.2, 3.2, 3.2]] as const) sprue(ax, az, bx, bz, 0.035);
  for (let i = 0; i < 3; i++) { sprue(0.35, 4.75 + i * 0.45, 2.3, 4.75 + i * 0.45, i ? 0.045 : 0.075); sprue(1.2, 4.3, 1.2, 4.75 + i * 0.45, 0.025); }
  for (let i = 0; i < 5; i++) box(matte, 0.22 + hash(i, 1) * 0.15, 0.1, 0.16 + hash(i, 2) * 0.2, sx + 2.75 + (i % 2) * 0.45, sy, sz + 4.75 + i * 0.27, 0, plastic);

  // Tweezers: two tongues of steel that meet at the end
  for (const side of [-1, 1]) {
    const end: [number, number, number] = [23.6, y0 + 0.08, 14.6];
    rod(metal, end, [23.5 + side * 0.32, y0 + 0.14, 12.0], 0.075, 0.085, '#8d9096', 6);
    rod(metal, [23.5 + side * 0.32, y0 + 0.14, 12.0], [23.42 + side * 0.05, y0 + 0.07, 10.4], 0.085, 0.02, '#8d9096', 6);
  }
  // A hobby knife: knurled grip, collar, pointed blade
  const k = (d: number): [number, number, number] => [4.0 + d, y0 + 0.19, -1.45 - d * 0.07];
  rod(metal, k(0), k(2.9), 0.17, 0.17, '#565a62', 12);
  for (let i = 0; i < 9; i++) rod(metal, k(1.5 + i * 0.13), k(1.57 + i * 0.13), 0.19, 0.19, '#3c3f46', 12);
  rod(metal, k(2.9), k(3.35), 0.15, 0.09, '#8d9096', 12);
  rod(metal, k(3.35), k(4.15), 0.085, 0.003, '#c6cad0', 4);
  // A tube of glue and a pencil
  rod(shiny, [8.9, y0 + 0.3, -1.7], [11.3, y0 + 0.3, -2.0], 0.32, 0.2, '#8c6d25', 14);
  rod(shiny, [11.3, y0 + 0.3, -2.0], [11.75, y0 + 0.3, -2.06], 0.09, 0.07, '#7a2a22');
  box(matte, 0.14, 0.14, 0.66, 8.85, y0 + 0.3, -1.69, 0.13, '#b0aca0');
  rod(matte, [2.2, y0 + 0.14, 16.75], [8.6, y0 + 0.14, 16.45], 0.14, 0.14, '#31503f', 6);
  rod(matte, [8.6, y0 + 0.14, 16.45], [9.3, y0 + 0.14, 16.42], 0.14, 0.01, '#a3805a', 6);
  // A rag with dried paint on it, folded
  box(matte, 2.3, 0.14, 1.9, COLS + 2.0, y0 + 0.07, ROWS - 4.6, 0.3, '#8a8474', 0.07);
  box(matte, 1.9, 0.12, 1.3, COLS + 2.15, y0 + 0.18, ROWS - 4.8, 0.16, '#969080', 0.06);

  const meshes = [
    [matte, new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), 'things'],
    [shiny, new MeshStandardMaterial({ vertexColors: true, roughness: 0.16, envMap: mirror, envMapIntensity: 0.9 }), 'glass'],
    [metal, new MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.85, envMap: mirror, envMapIntensity: 1.2 }), 'metal'],
  ] as const;
  return meshes.map(([geo, material, name]) => {
    const mesh = solid(new Mesh(new BufferGeometry(), material), name, group);
    refill(mesh, geo);
    return mesh;
  });
}
