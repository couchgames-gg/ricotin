/**
 * The table around the map: dark cloth, the wooden rim with brass corners, and a few quiet things of those who plan here.
 * Nothing of this changes with the desk.
 */
import { BufferGeometry, Color, CylinderGeometry, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, Quaternion, TorusGeometry, Vector2, Vector3, type Group, type Texture } from 'three';
import { COLS, ROWS } from '../core/map';
import { bevelled } from './setting-table-geo';
import { MARGIN } from './setting-table-map';
import { buildRail } from './setting-table-rail';
import { Geo, place, refill, solid } from './setting-util';

/** The inner edge of the rim: close to the map behind and in front, further out at the sides, where the things lie */
const SIDE = 2.7, END = MARGIN + 0.03, RIM = 0.75;
/** The map lies on the cloth */
const CLOTH = -0.02;

export function createSurround(group: Group, wood: Texture, grain: Texture, mirror: Texture, pixel: Texture, even: Texture): { casting: Mesh[] } {
  const rim = new Geo(), matte = new Geo(), metal = new Geo(), UP = new Vector3(0, 1, 0);
  const c = (hex: string): Color => new Color(hex);
  const rod = (geo: Geo, a: readonly [number, number, number], b: readonly [number, number, number], r0: number, r1: number, color: string, parts = 7): void => {
    const from = new Vector3(...a), way = new Vector3(...b).sub(from), long = way.length();
    const g = new CylinderGeometry(r1, r0, long, parts).translate(0, long / 2, 0);
    geo.add(g, new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(UP, way.normalize())).setPosition(from), c(color));
  };
  const flat = (geo: Geo, x0: number, x1: number, z0: number, z1: number, y: number, color: string): void =>
    geo.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], (p) => [p[0] / 3, p[2] / 3], c(color));

  flat(matte, -SIDE, COLS + SIDE, -END, ROWS + END, CLOTH, '#2f3b35');
  // The shade the sheet throws on the cloth
  flat(matte, -MARGIN - 0.09, -MARGIN + 0.02, -MARGIN, ROWS + MARGIN, CLOTH + 0.004, '#18201c');
  flat(matte, COLS + MARGIN - 0.02, COLS + MARGIN + 0.09, -MARGIN, ROWS + MARGIN, CLOTH + 0.004, '#18201c');

  // The rim of dark wood and the floor of the room far below
  const white = c('#ffffff'), worn = c('#f4e4d0'), x0 = -SIDE - RIM, x1 = COLS + SIDE + RIM, z0 = -END - RIM, z1 = ROWS + END + RIM;
  for (const [a, b] of [[z0, -END], [ROWS + END, z1]] as const) bevelled(rim, x0, x1, -0.6, 0.2, a, b, 0.11, white, worn);
  for (const [a, b] of [[x0, -SIDE], [COLS + SIDE, x1]] as const) bevelled(rim, a, b, -0.6, 0.198, -END, ROWS + END, 0.11, white, worn, true, false, 0.37);
  // Brass on the corners: two straps and three screws each
  for (const [x, dx] of [[x0, 1], [x1, -1]] as const)
    for (const [z, dz] of [[z0, 1], [z1, -1]] as const) {
      const span = (from: number, size: number, way: number): [number, number] => (way > 0 ? [from, from + size] : [from - size, from]);
      const long = span(x - dx * 0.02, 1.7, dx), short = span(z - dz * 0.02, RIM + 0.03, dz);
      bevelled(metal, ...long, 0.1, 0.225, ...short, 0.035, c('#b8924c'), c('#e8c880'));
      const side = span(x - dx * 0.02, RIM + 0.03, dx), deep = span(z + dz * RIM, 1.0, dz);
      bevelled(metal, ...side, 0.1, 0.224, ...deep, 0.035, c('#b8924c'), c('#e8c880'));
      for (const [ax, az] of [[0.38, 0.38], [1.35, 0.38], [0.38, 1.35]] as const) rod(metal, [x + dx * ax, 0.22, z + dz * az], [x + dx * ax, 0.25, z + dz * az], 0.11, 0.08, '#8a6c36', 8);
    }

  // Pencils in red and blue, sharpened
  const pencil = (ax: number, az: number, bx: number, bz: number, color: string): void => {
    const y = CLOTH + 0.13, at = (t: number): [number, number, number] => [ax + (bx - ax) * t, y, az + (bz - az) * t];
    rod(metal, at(0), at(0.05), 0.135, 0.135, '#b8924c', 6);
    rod(matte, at(0.05), at(0.84), 0.13, 0.13, color, 6);
    rod(matte, at(0.84), at(0.95), 0.13, 0.04, '#c49a6c', 6);
    rod(matte, at(0.95), at(1), 0.04, 0.004, color, 6);
  };
  pencil(-0.95, 6.5, -1.45, 11.6, '#a03329');
  pencil(-1.6, 6.2, -1.85, 10.9, '#2c58a0');

  // A pair of compasses, legs a little open
  const hinge: [number, number, number] = [23.7, CLOTH + 0.14, 8.1];
  for (const side of [-1, 1]) {
    rod(metal, hinge, [23.7 + side * 0.45, CLOTH + 0.1, 10.1], 0.085, 0.07, '#b7bcc4', 8);
    rod(metal, [23.7 + side * 0.45, CLOTH + 0.1, 10.1], [23.7 + side * 0.55, CLOTH + 0.04, 10.9], 0.05, 0.006, '#7d828c', 6);
  }
  rod(metal, [23.7, CLOTH + 0.14, 7.55], hinge, 0.09, 0.09, '#c9a45c', 10);
  rod(metal, [23.7, CLOTH + 0.02, 8.1], [23.7, CLOTH + 0.26, 8.1], 0.16, 0.16, '#c9a45c', 12);

  // A wooden ruler with its marks
  bevelled(matte, 23.05, 23.75, CLOTH, CLOTH + 0.1, 0.7, 6.6, 0.03, c('#a5824e'), c('#c49e66'));
  for (let i = 0; i < 58; i++) flat(matte, 23.07, i % 5 ? 23.2 : 23.33, 0.8 + i * 0.1, 0.815 + i * 0.1, CLOTH + 0.102, '#2a2118');

  // A magnifying glass: brass ring, glass, wooden handle
  const lx = -1.55, lz = 2.85;
  metal.add(new TorusGeometry(0.82, 0.09, 6, 28).rotateX(Math.PI / 2), place(lx, CLOTH + 0.14, lz), c('#c9a45c'));
  metal.add(new CylinderGeometry(0.8, 0.8, 0.03, 28), place(lx, CLOTH + 0.11, lz), c('#6d7f88'));
  flat(matte, lx - 0.4, lx - 0.12, lz - 0.5, lz - 0.38, CLOTH + 0.13, '#cfdde4');
  rod(metal, [lx + 0.15, CLOTH + 0.14, lz + 0.83], [lx + 0.22, CLOTH + 0.14, lz + 1.15], 0.1, 0.12, '#c9a45c', 10);
  rod(matte, [lx + 0.22, CLOTH + 0.14, lz + 1.15], [lx + 0.55, CLOTH + 0.14, lz + 2.65], 0.16, 0.13, '#4a2a1a', 10);

  // A folded paper: two leaves that stand up a little along the fold
  const paper = (x: number, z: number, wide: number, long: number, turn: number): void => {
    for (const side of [-1, 1]) {
      const at = (u: number, v: number): [number, number, number] => {
        const lx = side * u * wide / 2, lz = (v - 0.5) * long;
        return [x + lx * Math.cos(turn) + lz * Math.sin(turn), CLOTH + 0.03 + (1 - u) * 0.11, z - lx * Math.sin(turn) + lz * Math.cos(turn)];
      };
      const n: [number, number, number] = [side * 0.11, 0.99, 0], color = c(side < 0 ? '#c9bfa4' : '#b5ab90');
      const corners = side > 0 ? [at(0, 1), at(1, 1), at(1, 0), at(0, 0)] : [at(1, 1), at(0, 1), at(0, 0), at(1, 0)];
      matte.quad(corners[0]!, corners[1]!, corners[2]!, corners[3]!, n, () => [0, 0], color);
      for (let i = 0; i < 6; i++) {
        const v = 0.14 + i * 0.13, up = 0.004;
        const p = [at(0.2, v + 0.022), at(i % 3 ? 0.82 : 0.6, v + 0.022), at(i % 3 ? 0.82 : 0.6, v), at(0.2, v)].map((q): [number, number, number] => [q[0], q[1] + up, q[2]]);
        const [a, b, cc, d] = side > 0 ? p : [p[1]!, p[0]!, p[3]!, p[2]!];
        matte.quad(a!, b!, cc!, d!, n, () => [0, 0], c('#6f6654'));
      }
    }
  };
  paper(-1.75, 13.2, 1.7, 2.2, 0.16);

  // An enamel mug with coffee in it
  const turned = (geo: Geo, profile: readonly (readonly [number, number])[], x: number, z: number, color: string): void => {
    const lathe = new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 22).toNonIndexed();
    lathe.computeVertexNormals();
    geo.add(lathe, place(x, CLOTH, z), c(color));
  };
  turned(matte, [[0, 0], [0.64, 0], [0.7, 0.06], [0.72, 1.02], [0.66, 1.02], [0.62, 0.8]], -1.55, 0.58, '#c9c2ae');
  turned(metal, [[0.72, 1.0], [0.73, 1.06], [0.66, 1.06], [0.655, 1.02]], -1.55, 0.58, '#27497c');
  turned(metal, [[0, 0.82], [0.63, 0.8]], -1.55, 0.58, '#2a1a10');
  matte.add(new TorusGeometry(0.32, 0.09, 6, 14, Math.PI * 1.25).rotateZ(-Math.PI * 0.62), place(-0.82, CLOTH + 0.54, 0.58), c('#c9c2ae'));

  // The rake with which pieces are pushed about: a long stick and a flat head
  rod(matte, [24.45, CLOTH + 0.11, 1.0], [23.95, CLOTH + 0.11, 11.6], 0.085, 0.1, '#8a6238', 8);
  rod(matte, [23.96, CLOTH + 0.11, 11.35], [23.93, CLOTH + 0.11, 11.95], 0.13, 0.13, '#2a1c14', 8);
  rod(metal, [24.47, CLOTH + 0.11, 0.75], [24.45, CLOTH + 0.11, 1.05], 0.11, 0.11, '#b8924c', 8);
  bevelled(matte, 23.75, 25.2, CLOTH, CLOTH + 0.2, 0.45, 0.78, 0.04, c('#5a3c22'), c('#8a6238'));

  buildRail(rim, metal);

  const make = (geo: Geo, material: MeshStandardMaterial, name: string, cast: boolean): Mesh => {
    const mesh = solid(new Mesh(new BufferGeometry(), material), name, group, cast, true);
    refill(mesh, geo);
    return mesh;
  };
  const rimMesh = make(rim, new MeshStandardMaterial({ map: wood, normalMap: grain, normalScale: new Vector2(0.12, 0.12), vertexColors: true, roughness: 0.4, envMap: mirror, envMapIntensity: 0.55 }), 'rim', true);
  const casting = [
    rimMesh,
    make(matte, new MeshStandardMaterial({ map: pixel, normalMap: even, vertexColors: true, roughness: 0.82, envMap: mirror, envMapIntensity: 0 }), 'things', true),
  ];
  make(metal, new MeshStandardMaterial({ map: pixel, normalMap: even, vertexColors: true, metalness: 0.8, roughness: 0.32, envMap: mirror, envMapIntensity: 1.1 }), 'metal', false);
  return { casting };
}
