/**
 * The rail around the field, like the cushion of a billiard table: what shells bounce off at the edge of the map. Hardwood as the blocks,
 * brass on the corners, and the letters and numbers of the grid let into its top. Its inner faces stand exactly on the edge of the tiles.
 */
import { BufferGeometry, Color, Mesh, MeshStandardMaterial, type Group, type Texture } from 'three';
import { COLS, ROWS } from '../core/map';
import { bevelled } from './setting-table-geo';
import { canvasTexture, Geo, Kept, refill, sheet, solid } from './setting-util';

export const WIDE = 0.3;
/** The front one is lower, so that it hides nothing of a tank in the last row */
export const HIGH = 0.4, FRONT = 0.32;

/** The wood goes into the mesh of the rim of the table, the brass into its metal */
export function buildRail(wood: Geo, brass: Geo): void {
  const white = new Color(1, 1, 1), worn = new Color(1.7, 1.55, 1.4);
  bevelled(wood, -WIDE, COLS + WIDE, -0.02, HIGH, -WIDE, 0, 0.04, white, worn, false, false, 0.21);
  bevelled(wood, -WIDE, COLS + WIDE, -0.02, FRONT, ROWS, ROWS + WIDE, 0.04, white, worn, false, false, 0.63);
  for (const [x0, x1] of [[-WIDE, 0], [COLS, COLS + WIDE]] as const) bevelled(wood, x0, x1, -0.02, HIGH - 0.001, 0, ROWS, 0.04, white, worn, true, false, x0 < 0 ? 0.11 : 0.47);

  // A cap on every corner with an arm along each side. A hair proud of the wood, or both would flicker.
  const gold = new Color('#b8924c'), light = new Color('#e8c880'), out = WIDE + 0.006, arm = 0.34, hair = 0.0015;
  for (const [x, dx] of [[0, -1], [COLS, 1]] as const)
    for (const [z, dz] of [[0, -1], [ROWS, 1]] as const) {
      const span = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)];
      const top = (dz < 0 ? HIGH : FRONT) + 0.008;
      bevelled(brass, ...span(x - dx * arm, x + dx * out), -0.02, top, ...span(z - dz * hair, z + dz * out), 0.03, gold, light);
      bevelled(brass, ...span(x - dx * hair, x + dx * (out - 0.001)), -0.02, HIGH + 0.007, ...span(z - dz * arm, z + dz * (hair + 0.001)), 0.03, gold, light);
    }
}

/** Cells of the picture with all signs: letters, numbers, and one that is filled for the marks between them */
const ACROSS = 8, DOWN = 5, CELL = 64;
const SIGNS = [...Array.from({ length: COLS }, (_, i) => String.fromCharCode(65 + i)), ...Array.from({ length: ROWS }, (_, i) => String(i + 1))];

export function createScale(group: Group, kept: Kept, mirror: Texture): void {
  const { canvas, g } = sheet(ACROSS * CELL, DOWN * CELL);
  g.fillStyle = '#ffffff'; g.font = `bold ${CELL * 0.82}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  SIGNS.forEach((s, i) => g.fillText(s, ((i % ACROSS) + 0.5) * CELL, (Math.floor(i / ACROSS) + 0.54) * CELL));
  g.fillRect((ACROSS - 1) * CELL, (DOWN - 1) * CELL, CELL, CELL);
  const map = kept.keep(canvasTexture(canvas)), geo = new Geo(), white = new Color(1, 1, 1);

  /** A flat sign on top of the rail, upright for the camera */
  const sign = (i: number, x: number, y: number, z: number, wide: number, long: number): void => {
    const u = (i % ACROSS) / ACROSS, v = 1 - (Math.floor(i / ACROSS) + 1) / DOWN, full = i >= SIGNS.length;
    // The filled cell is only sampled in its middle, its edge would fade
    const [u0, u1, v0, v1] = full ? [u + 0.05, u + 0.06, v + 0.09, v + 0.1] : [u, u + 1 / ACROSS, v, v + 1 / DOWN];
    const corners = [[x - wide / 2, z + long / 2, u0, v0], [x + wide / 2, z + long / 2, u1, v0], [x + wide / 2, z - long / 2, u1, v1], [x - wide / 2, z - long / 2, u0, v1]] as const;
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const [px, pz, pu, pv] = corners[k]!;
      geo.point([px, y, pz], [0, 1, 0], pu, pv, white);
    }
  };
  const mark = ACROSS * DOWN - 1, size = 0.27;
  for (let c = 0; c < COLS; c++) {
    sign(c, c + 0.5, HIGH + 0.0015, -WIDE / 2, size, size);
    sign(c, c + 0.5, FRONT + 0.0015, ROWS + WIDE / 2, size, size);
  }
  for (let r = 0; r < ROWS; r++) for (const x of [-WIDE / 2, COLS + WIDE / 2]) sign(COLS + r, x, HIGH + 0.0005, r + 0.5, size, size);
  for (let c = 1; c < COLS; c++) {
    sign(mark, c, HIGH + 0.0015, -WIDE / 2, 0.016, 0.16);
    sign(mark, c, FRONT + 0.0015, ROWS + WIDE / 2, 0.016, 0.16);
  }
  for (let r = 1; r < ROWS; r++) for (const x of [-WIDE / 2, COLS + WIDE / 2]) sign(mark, x, HIGH + 0.0005, r, 0.16, 0.016);

  const brass = new MeshStandardMaterial({ color: '#f0cc80', map, transparent: true, depthWrite: false, metalness: 0.5, roughness: 0.35, envMap: mirror, envMapIntensity: 1.2, emissive: '#2a1e0a' });
  const mesh = solid(new Mesh(new BufferGeometry(), brass), 'scale', group, false, true);
  refill(mesh, geo);
}
