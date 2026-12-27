/**
 * M4A3 (75) W Sherman, 1944: large hatch hull with 47 degree front, vertical volute suspension, T48 track, M34A1 mount.
 *
 * Metres. Hull 6.27 long (247 in), 2.67 wide, 2.94 to the top of the cupola (115.7 in), 0.43 clearance
 *   (armedconflicts.com/M4A3-75-W-Sherman-t6347, historyofwar.org/articles/weapons_medium_tank_M4A3_sherman_IV.html).
 * Track centres 83 in = 2.108, fire height 88 in = 2.235, turret ring 69 in, road wheel 20x9 in, idler 22x9 in,
 * sprocket 13 teeth with 25.04 in pitch circle, track 16.56 in wide with 6 in pitch and 79 shoes, 147 in on the ground
 *   (theshermantank.com/wp-content/uploads/M4-Early-spec-sheet.pdf; the same running gear as the M4A3).
 * Gun M3, 40 calibres = 3.0; it does not stick out past the front of the hull.
 */
import { Bin, box, decal, lathe, pipe, prism, rod, skin, slab, solid, v, wedge } from './shape-kit';
import type { V3 } from './shape-kit';
import { disc, linkSherman, pair, spareLink, teeth, trackWay } from './shape-track';
import type { Wheel } from './shape-track';
import type { Model } from './shape-model';
import type { Piece } from './kit';

const TRACK = 1.054, ROAD = 0.254, AXLE = 0.325, GUN = 2.235, AT = 0.2;
const BOGIES = [1.37, -0.05, -1.47] as const, HALF = 0.445;
const SPROCKET = { x: 2.45, y: 0.75, r: 0.318 }, IDLER = { x: -2.48, y: 0.62, r: 0.28 }, ROLLER = { y: 0.9, r: 0.13 };
/** Where the upper front plate is at height y */
const glacis = (y: number): number => 2.93 - (y - 1.13);

function hull(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 8 : 6;
  bin.add('paint',
    prism([[2.93, 1.13], [glacis(1.96), 1.96], [-2.78, 1.96], [-2.96, 1.14], [-2.9, 1.13]], -1.31, 1.31, { bevel: 0.035, band: 0.045, grid: 0.7 }),
    prism([[-2.8, 0.55], [-2.55, 0.43], [2.45, 0.43], [2.75, 0.62], [2.75, 1.14], [-2.9, 1.14]], -0.8, 0.8, { bevel: 0.02 }),
    // The rounded cast cover of the transmission
    prism([[2.55, 0.45], [2.84, 0.55], [3.0, 0.72], [3.05, 0.9], [3.0, 1.06], [2.86, 1.16], [2.55, 1.16]], -0.83, 0.83, { bevel: 0.05, band: 0.03 }),
  );
  // Its two bolted flanges and the long one on top
  for (const z of [-0.29, 0.29]) {
    bin.add('paint', pipe([[2.84, 0.54, z], [3.01, 0.72, z], [3.06, 0.9, z], [3.01, 1.07, z], [2.86, 1.175, z]], 0.028, 5));
    for (const [x, y] of [[2.92, 0.63], [3.045, 0.81], [3.045, 0.99], [2.94, 1.125]] as const)
      bin.add('paint', box(x, y, z + (x > 3 ? 0.055 : -0.055), 0.035, 0.035, 0.035, { bevel: 0, wear: 1.8 }));
  }
  for (let i = 0; i < (full ? 7 : 0); i++) bin.add('paint', box(2.875, 1.175, -0.72 + i * 0.24, 0.04, 0.03, 0.035, { bevel: 0, wear: 1.8 }));
  bin.both('paint', (s) => [
    // Final drive housing and the front mudguard
    lathe([[0.27, 0.78], [0.27, 0.86, 1], [0.2, 0.9, 1], [0, 0.91]], seg, 'z', [SPROCKET.x, SPROCKET.y, 0]).scale(1, 1, s),
    slab([[2.45, s * 0.83], [2.93, s * 0.83], [2.93, s * 1.32], [2.45, s * 1.32]], 1.17, 1.2, { bevel: 0.008 }),
    solid(mudguard(s), { bevel: 0.008 }),
  ]);
  // Tow lugs, front and rear
  bin.both('paint', (s) => [box(3.06, 0.72, s * 0.56, 0.13, 0.16, 0.07), box(-3.03, 0.82, s * 0.62, 0.12, 0.14, 0.07)]);
  bin.both('steel', (s) => pipe([[3.08, 0.74, s * 0.6], [3.135, 0.66, s * 0.6], [3.135, 0.66, s * 0.52], [3.08, 0.74, s * 0.52]], 0.018, 4));

  // Driver and co-driver: raised hoods, large oval hatches, periscopes
  bin.both('paint', (s) => [
    prism([[2.14, 1.93], [2.02, 2.04], [1.55, 2.04], [1.5, 1.95]], s * 0.28, s * 0.92, { bevel: 0.025, band: 0.02 }),
    lathe([[0.25, 2.03], [0.25, 2.065, 1], [0.21, 2.09, 0.6], [0, 2.095]], seg + 2, 'y').scale(0.95, 1, 1.1).translate(1.74, 0, s * 0.6),
    box(1.99, 2.075, s * 0.6, 0.1, 0.08, 0.17),
    box(1.5, 2.04, s * 0.6, 0.06, 0.05, 0.22),
  ]);
  bin.both('dark', (s) => box(2.045, 2.085, s * 0.6, 0.012, 0.035, 0.12, { bevel: 0 }));
  // Bow machine gun in its ball, on the right
  const mg: V3 = [glacis(1.5), 1.5, 0.56];
  bin.add('paint', lathe([[0.19, -0.02], [0.17, 0.04, 1], [0.1, 0.1], [0.06, 0.13, 0.5], [0, 0.135]], seg + 2, 'y').rotateZ(-Math.PI / 4).translate(...mg));
  bin.add('steel', rod([mg[0] + 0.06, 1.54, 0.56], [mg[0] + 0.45, 1.54, 0.56], 0.022, 6), rod([mg[0] + 0.05, 1.54, 0.56], [mg[0] + 0.2, 1.54, 0.56], 0.045, 8));
  // Head lamps with their brush guards
  bin.both('paint', (s) => [
    lathe([[0, 2.58, 0, 1], [0.06, 2.6], [0.095, 2.68], [0.1, 2.76, 1], [0.085, 2.77, 0.5]], seg, 'x', [0, 1.5, s * 1.08]),
    rod([2.64, 1.36, s * 1.08], [2.66, 1.46, s * 1.08], 0.02, 5),
  ]);
  bin.both('steel', (s) => [
    lathe([[0.085, 2.768, 0.3], [0, 2.775]], seg, 'x', [0, 1.5, s * 1.08]),
    pipe([[2.6, 1.46, s * 0.94], [2.8, 1.62, s * 0.96], [2.84, 1.66, s * 1.08], [2.8, 1.62, s * 1.2], [2.6, 1.46, s * 1.22]], 0.015, 4),
    pipe([[2.6, 1.47, s * 1.08], [2.84, 1.665, s * 1.08]], 0.014, 4),
  ]);
  // Spare track links on the front plate
  for (const z of [-0.66, -0.3]) spareLink(bin, 0.14, 0.34, (g) => g.rotateY(Math.PI / 2).rotateZ(-Math.PI / 4).translate(glacis(1.27) + 0.03, 1.3, z));
  // Lifting rings and the splash guard in front of the turret
  bin.both('steel', (s) => [2.52, -2.55].map((x) => pipe([[x - 0.06, x > 0 ? glacis(1.62) - 0.9 : 1.96, s * 1.12], [x, x > 0 ? 1.78 : 2.05, s * 1.12], [x + 0.06, x > 0 ? 1.58 : 1.96, s * 1.12]], 0.018, 4)));

  // Engine deck: two big doors with louvres, the grille at the back, filler caps
  for (const z of [-0.36, 0.36]) {
    bin.add('paint', box(-1.85, 1.975, z, 0.95, 0.035, 0.66, { bevel: 0.012, band: 0.02 }));
    for (const x of [-1.6, -2.1]) bin.add('paint', box(x, 2.0, z + (z > 0 ? 0.2 : -0.2), 0.06, 0.03, 0.16, { bevel: 0 }));
  }
  bin.add('dark', box(-2.54, 1.965, 0, 0.34, 0.012, 1.9, { bevel: 0 }));
  for (let i = 0; i < (full ? 5 : 3); i++) bin.add('paint', box(-2.4 - i * (full ? 0.072 : 0.14), 1.975, 0, 0.028, 0.03, 1.9, { bevel: 0 }));
  for (const z of [-0.63, 0, 0.63]) bin.add('paint', box(-2.54, 1.99, z, 0.36, 0.025, 0.035, { bevel: 0 }));
  bin.both('paint', (s) => [
    ...[-1.55, -2.25].map((x) => lathe([[0.13, 1.95], [0.12, 1.995, 1], [0.05, 2.01, 0.5], [0, 2.012]], seg, 'y', [x, 0, s * 1.0])),
    // Strip along the edge of the track housing
    box(-0.1, 1.16, s * 1.315, 5.3, 0.06, 0.025, { bevel: 0.006 }),
    box(-0.9, 1.985, s * 1.2, 0.12, 0.05, 0.14),
  ]);
  // Exhaust deflector under the overhang and the rear doors
  bin.add('paint', box(-3.02, 1.06, 0, 0.23, 0.05, 1.5, { bevel: 0.012, band: 0.015 }));
  for (const z of [-0.36, 0.36]) bin.add('paint', box(-2.84, 0.83, z, 0.06, 0.45, 0.66, { bevel: 0.02, band: 0.02 }));
  bin.add('dark', box(-2.97, 0.98, 0, 0.14, 0.11, 1.36, { bevel: 0 }));
  for (let i = 0; i < 9; i++) bin.add('steel', box(-3.04, 0.98, -0.6 + i * 0.15, 0.025, 0.12, 0.02, { bevel: 0 }));
  bin.both('dark', (s) => box(-2.955, 1.42, s * 1.12, 0.03, 0.08, 0.1, { bevel: 0 }));
  // Rolled tarpaulin and a bag
  bin.add('cloth', lathe([[0, -0.72], [0.1, -0.71], [0.13, -0.6], [0.11, -0.2], [0.14, 0.25], [0.12, 0.66], [0.09, 0.72], [0, 0.73]], seg, 'z', [-2.67, 2.11, 0.05]));
  bin.add('cloth', box(-2.3, 2.06, -0.95, 0.42, 0.18, 0.3, { bevel: 0.05 }));
  bin.add('dark', ...[-0.4, 0.45].map((z) => lathe([[0.145, -0.02], [0.145, 0.02]], seg, 'z', [-2.67, 2.11, z])));
  // Pioneer tools: shovel, axe and pick handle
  bin.add('wood', rod([-1.45, 2.0, 1.12], [-2.35, 2.0, 1.12], 0.022, 5), rod([-0.55, 1.62, 1.345], [-1.45, 1.62, 1.345], 0.022, 5),
    rod([-0.6, 1.74, -1.345], [-1.6, 1.74, -1.345], 0.025, 5));
  bin.add('steel', box(-2.45, 2.0, 1.12, 0.24, 0.022, 0.2), box(-0.5, 1.62, 1.34, 0.1, 0.18, 0.04), box(-1.6, 1.74, -1.345, 0.07, 0.28, 0.035),
    box(-1.75, 2.0, 1.12, 0.04, 0.05, 0.08, { bevel: 0 }));

  // Bogies: bracket on the hull, the housing of the volute springs outside the wheels, two arms, the arm of the roller
  for (const c of BOGIES)
    for (const s of [1, -1]) {
      const out = s * (TRACK + 0.165);
      bin.add('paint',
        box(c, 0.62, s * 0.87, 0.4, 0.34, 0.12, { bevel: 0 }),
        prism([[c - 0.17, 0.45], [c + 0.17, 0.45], [c + 0.13, 0.82], [c - 0.13, 0.82]], out - 0.06, out + 0.045, { bevel: 0.025 }),
        box(c, 0.845, out - 0.02, 0.36, 0.05, 0.13, { bevel: 0 }),
        box(c, 0.42, out - 0.01, 0.2, 0.1, 0.09, { bevel: 0 }),
        rod([c - 0.02, 0.8, s * 0.98], [c - 0.3, ROLLER.y, s * 0.98], 0.035, 6),
      );
      for (const d of [-1, 1]) {
        bin.add('paint',
          solid(arm(c + d * 0.08, 0.56, c + d * HALF, AXLE, out - 0.035, out + 0.035), { bevel: 0 }),
          lathe([[0.085, 0], [0.075, 0.05, 1], [0, 0.06]], 6, 'z', [0, 0, 0]).scale(1, 1, s).translate(c + d * HALF, AXLE, out + s * 0.025),
        );
        // The two volute springs, seen through the windows of the housing
        bin.add('dark', box(c + d * 0.085, 0.67, out + s * 0.045, 0.06, 0.16, 0.01, { bevel: 0 }));
      }
    }
  // Idler arm
  bin.both('paint', (s) => [rod([IDLER.x + 0.2, 0.7, s * 0.82], [IDLER.x, IDLER.y, s * 0.95], 0.08, 8), rod([IDLER.x, IDLER.y, s * 0.8], [IDLER.x, IDLER.y, s * 1.1], 0.05, 8)]);

  // The star on the upper front plate
  const n = v(1, 1, 0).normalize(), size = 0.5;
  bin.add('decal', decal(1, (s, t) => {
    const y = 1.66 - size * 0.354 + t * size * 0.707;
    return v(glacis(y), y, size / 2 - s * size);
  }, n));
  return bin.piece();
}
const mudguard = (s: number): V3[][] => {
  const z0 = s * 0.83, z1 = s * 1.32;
  const side: (readonly [number, number])[] = [[2.93, 1.17], [3.11, 1.0], [3.13, 1.02], [2.93, 1.2]];
  return [side.map(([x, y]) => [x, y, z0] as V3), side.map(([x, y]) => [x, y, z1] as V3),
    ...side.map(([x, y], i) => { const [a, b] = side[(i + 1) % 4]!; return [[x, y, z0], [a, b, z0], [a, b, z1], [x, y, z1]] as V3[]; })];
};
/** A flat lever from one pivot to another */
function arm(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number): V3[][] {
  const d = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / d, ny = (x1 - x0) / d;
  const side = [[x0 + nx * 0.085, y0 + ny * 0.085], [x1 + nx * 0.055, y1 + ny * 0.055], [x1 - nx * 0.055, y1 - ny * 0.055], [x0 - nx * 0.085, y0 - ny * 0.085]] as const;
  return [side.map(([x, y]) => [x, y, z0] as V3), side.map(([x, y]) => [x, y, z1] as V3),
    ...side.map(([x, y], i) => { const [a, b] = side[(i + 1) % 4]!; return [[x, y, z0], [a, b, z0], [a, b, z1], [x, y, z1]] as V3[]; })];
}

// ---- turret

const FRONT = 0.98, BACK = 1.3, WIDE = 0.97;
/** Height, size of the sides and back, size of the front, wear */
const RINGS = [[1.99, 0.88, 0.9, 0.4], [2.08, 0.96, 0.98, 0.1], [2.24, 1, 1, 0], [2.44, 0.975, 0.93, 0.1], [2.57, 0.92, 0.84, 0.6], [2.65, 0.84, 0.76, 1], [2.675, 0.74, 0.66, 0.2]] as const;
const power = (c: number): number => (c > 0 ? 3.2 : 2.5);
/** z of the turret wall beside x at height y */
function wall(x: number, y: number): number {
  const i = Math.max(0, Math.min(RINGS.length - 2, RINGS.findIndex((r) => r[0] >= y) - 1));
  const a = RINGS[i]!, b = RINGS[i + 1]!, t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
  const side = a[1] + (b[1] - a[1]) * t, front = a[2] + (b[2] - a[2]) * t;
  const p = power(x), reach = x > 0 ? FRONT * front : BACK * side;
  return WIDE * side * Math.max(0, 1 - Math.min(1, Math.abs(x) / reach) ** p) ** (1 / p);
}

function turret(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 10 : 7, n = full ? 26 : 18;
  const ring = ([y, side, front]: (typeof RINGS)[number]): V3[] =>
    Array.from({ length: n }, (_, i) => {
      const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), p = 2 / power(c);
      const x = Math.sign(c) * Math.abs(c) ** p * (c > 0 ? FRONT * front : BACK * side);
      return [x, y, Math.sign(s) * Math.abs(s) ** p * WIDE * side];
    });
  bin.add('paint', skin(RINGS.map((r) => ({ at: ring(r), wear: r[3] })), { floor: true, crease: 0.75 }));
  bin.add('paint', lathe([[0.9, 1.955], [0.9, 2.02, 0.5], [0.8, 2.03]], seg * 2, 'y'));

  // Commander's vision cupola, right rear
  const cx = -0.36, cz = 0.45;
  bin.add('paint', lathe([[0.35, 2.64], [0.35, 2.73, 0.8], [0.3, 2.75], [0.3, 2.77]], seg + 4, 'y', [cx, 0, cz]));
  bin.add('paint', lathe([[0.33, 2.85], [0.33, 2.89, 1], [0.27, 2.915, 0.6], [0.23, 2.915], [0.21, 2.935, 1], [0, 2.94]], seg + 4, 'y', [cx, 0, cz]));
  bin.add('dark', lathe([[0.285, 2.76], [0.285, 2.86]], seg + 4, 'y', [cx, 0, cz]));
  for (let i = 0; i < 6; i++) {
    const t = (i / 6) * Math.PI * 2 + 0.5;
    bin.add('paint', box(0, 0, 0, 0.07, 0.1, 0.09).rotateY(-t).translate(cx + Math.cos(t) * 0.295, 2.81, cz + Math.sin(t) * 0.295));
  }
  // Loader's hatch, periscopes, ventilator, lifting eyes
  bin.add('paint', lathe([[0.25, 2.65], [0.25, 2.71, 1], [0.21, 2.73, 0.5], [0, 2.74]], seg + 2, 'y').scale(1.15, 1, 1).translate(-0.3, 0, -0.43));
  bin.add('paint', box(-0.56, 2.72, -0.43, 0.07, 0.05, 0.2), box(0.3, 2.71, -0.42, 0.14, 0.09, 0.14), box(0.34, 2.71, 0.34, 0.14, 0.09, 0.14),
    lathe([[0.15, 2.66], [0.14, 2.72, 1], [0.08, 2.75, 0.5], [0, 2.76]], seg, 'y', [0.1, 0, -0.02]));
  bin.add('dark', box(0.373, 2.72, -0.42, 0.01, 0.045, 0.1, { bevel: 0 }), box(0.413, 2.72, 0.34, 0.01, 0.045, 0.1, { bevel: 0 }));
  for (const [x, z] of [[0.45, 0.6], [0.45, -0.6], [-1.02, 0]] as const)
    bin.add('steel', pipe([[x - 0.06, 2.65, z], [x - 0.03, 2.72, z], [x + 0.03, 2.72, z], [x + 0.06, 2.65, z]], 0.017, 4));
  // Pistol port on the left
  bin.add('paint', lathe([[0.14, 0], [0.13, 0.045, 1], [0.06, 0.06, 0.5], [0, 0.062]], seg, 'z').scale(1, 1, -1).translate(-0.72, 2.27, -wall(-0.72, 2.27) + 0.02));
  // Aerial on the bustle
  bin.add('steel', rod([-1.05, 2.66, -0.35], [-1.05, 2.76, -0.35], 0.035, 6), rod([-1.05, 2.75, -0.35], [-1.2, 3.75, -0.35], 0.008, 4));
  // The .50 on its pintle behind the hatches, travelling forwards
  const gx = -0.92, gz = 0.08;
  bin.add('steel',
    rod([gx, 2.66, gz], [gx, 2.96, gz], 0.035, 7),
    box(gx + 0.02, 3.02, gz, 0.48, 0.14, 0.085),
    rod([gx + 0.25, 3.04, gz], [gx + 1.28, 3.04, gz], 0.022, 6),
    rod([gx + 0.25, 3.04, gz], [gx + 0.62, 3.04, gz], 0.045, 8),
    box(gx - 0.27, 3.02, gz, 0.1, 0.05, 0.1, { bevel: 0 }),
  );
  bin.add('steel', box(gx + 0.02, 2.99, gz - 0.14, 0.24, 0.17, 0.13));

  for (const s of [1, -1]) {
    const side = v(0, 0, s);
    // To the viewer's right is forwards on the right side and backwards on the left
    const sheet = (x: number, y: number, size: number) => (u: number, t: number) => {
      const px = x + s * (u - 0.5) * size, py = y + (t - 0.5) * size;
      return v(px, py, s * (wall(px, py) + 0.004));
    };
    bin.add('decal', decal(0, sheet(-0.55, 2.3, 0.44), side, 3, 4), decal(1, sheet(0.14, 2.3, 0.44), side, 3, 4));
  }
  return bin.piece();
}

function gun(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 8;
  // M34A1: the wide shield that covers the whole front with sight and co-axial gun
  bin.add('paint', wedge([[0.86, 2.0, 0.6], [1.04, 2.02, 0.57], [1.12, 2.12, 0.53], [1.12, 2.36, 0.53], [1.02, 2.49, 0.5], [0.84, 2.52, 0.55]], { bevel: 0.05, band: 0.035 }));
  bin.add('paint', lathe([[0.19, 1.06], [0.18, 1.2, 0.4], [0.15, 1.3, 1], [0.11, 1.33]], seg, 'x', [0, GUN, 0]));
  bin.add('dark', lathe([[0.045, 1.123], [0, 1.124]], 8, 'x', [0, 2.27, 0.31]), lathe([[0.035, 1.123], [0, 1.124]], 8, 'x', [0, 2.27, -0.33]));
  bin.add('steel', rod([1.08, 2.27, 0.31], [1.19, 2.27, 0.31], 0.022, 6));
  bin.add('paint', lathe([[0.108, 1.3], [0.098, 1.55, 0.3], [0.064, 2.72], [0.072, 2.74, 1], [0.072, 2.845, 1], [0.042, 2.85, 0.6]], seg, 'x', [0, GUN, 0]));
  bin.add('dark', lathe([[0.042, 2.849], [0, 2.8]], seg, 'x', [0, GUN, 0]));
  return bin.piece();
}

function wheels(full: boolean): Wheel[] {
  const seg = full ? 12 : 9;
  const road = () => {
    const bin = new Bin();
    disc(bin, ROAD, 0, 0.22, 0.05, [[0.19, 0.045], [0.09, 0.025], [0, 0]], seg, full ? 5 : 0, 0.5);
    return bin.piece();
  };
  const sprocket = () => {
    const bin = new Bin();
    teeth(bin, 13, 0.3, 0.355, 0.17, 0.04, seg);
    bin.add('steel', lathe([[0.1, -0.17], [0.1, 0.19], [0, 0.19]], 8, 'z'));
    bin.add('paint', lathe([[0.26, 0.18], [0.17, 0.15, 0.3], [0.13, 0.22, 1], [0.07, 0.25], [0, 0.255]], seg, 'z'));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      bin.add('paint', box(Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.17, 0.04, 0.04, 0.035, { bevel: 0, wear: 1.8 }));
    }
    return bin.piece();
  };
  const idler = () => {
    const bin = new Bin();
    disc(bin, IDLER.r, 0, 0.22, 0.035, [[0.23, 0.07], [0.08, 0.03], [0, 0.01]], seg, full ? 5 : 0, 0.55);
    return bin.piece();
  };
  const roller = () => {
    const bin = new Bin();
    bin.add('rubber', lathe([[0.09, -0.09], [ROLLER.r, -0.08, 0.5], [ROLLER.r, 0.08, 0.5], [0.09, 0.09]], 8, 'z'));
    bin.add('paint', lathe([[0.09, 0.09, 1], [0.03, 0.08], [0, 0.11]], 7, 'z'));
    return bin.piece();
  };
  const axles = BOGIES.flatMap((c) => [[c + HALF, AXLE], [c - HALF, AXLE]] as [number, number][]);
  return [
    ...pair(road, ROAD, axles, TRACK),
    ...pair(sprocket, SPROCKET.r, [[SPROCKET.x, SPROCKET.y]], TRACK),
    ...pair(idler, IDLER.r, [[IDLER.x, IDLER.y]], TRACK),
    ...pair(roller, ROLLER.r, BOGIES.map((c) => [c - 0.3, ROLLER.y] as const), TRACK),
  ];
}

export function sherman(detail: number): Model {
  const full = detail >= 1;
  const round = (w: { x: number; y: number; r: number }) => ({ x: w.x, y: w.y, r: w.r + 0.025 });
  const road = BOGIES.flatMap((c) => [c + HALF, c - HALF]).map((x) => round({ x, y: AXLE, r: ROAD }));
  const rollers = [...BOGIES].reverse().map((c) => round({ x: c - 0.3, y: ROLLER.y, r: ROLLER.r }));
  return {
    hull: hull(full), turret: turret(full), gun: gun(full), turretAt: AT,
    wheels: wheels(full), link: linkSherman(), pitch: 0.152, trackAt: TRACK,
    way: trackWay([round(IDLER), ...rollers, round(SPROCKET), ...road], 4, 0.018),
    muzzle: 2.85, muzzleY: GUN,
    facts: { name: 'M4A3 (75) W Sherman', year: 1944, country: 'USA', length: 6.27, width: 2.67, height: 2.94, tons: 31.6, gun: '75 mm M3 L/40' },
  };
}
