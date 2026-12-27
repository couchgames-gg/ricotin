/**
 * KV-1 model 1941: tall and heavy, a welded turret with a long rounded overhang, six small wheels under broad tracks.
 *
 * Metres. 6.75 long, 3.32 wide, 2.71 high (en.wikipedia.org/wiki/KV-1_(tank)). Six road wheels of steel, three return
 * rollers, sprocket behind, track 700 wide (panzernet.net/tankist/en/tanky/kv1.php); wheels of 600 mm as on the chassis of
 * the KV family (en.wikipedia.org/wiki/SU-152). Gun 76.2 mm ZiS-5 L/41.6 = 3.17. Taken from drawings: track centres 2.62,
 * pitch 160, sizes of idler and sprocket, turret plan.
 */
import { Bin, box, lathe, pipe, prism, rod, slab, wedge } from './shape-kit';
import { barrel, fenders, grille, hatch, onWall, runningGear, around, tools, wallOf } from './shape-parts';
import { linkPlain, trackWay } from './shape-track';
import type { Model } from './shape-model';
import type { Piece } from './kit';

const TRACK = 1.31, ROAD = 0.3, AXLE = 0.39, GUN = 2.16, AT = 0.34, ROOF = 1.72;
const AXLES = [1.95, 1.17, 0.39, -0.39, -1.17, -1.95] as const;
const IDLER = { x: 2.78, y: 0.72, r: 0.33 }, SPROCKET = { x: -2.8, y: 0.8, r: 0.37 }, ROLLER = { y: 1.0, r: 0.16, x: [1.6, 0, -1.6] };

function hull(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 8;
  bin.add('paint',
    prism([[2.6, 0.45], [3.3, 0.98], [3.3, 1.14], [-3.1, 1.14], [-3.3, 0.9], [-2.75, 0.45]], -0.94, 0.94, { bevel: 0.03, band: 0.03 }),
    // Narrow front, then the upright driver's plate and the roof out over the tracks
    prism([[3.3, 1.12], [2.5, 1.3], [2.3, 1.3], [2.3, 1.12]], -0.95, 0.95, { bevel: 0.015 }),
    prism([[2.3, 1.14], [2.18, ROOF], [-2.7, ROOF], [-3.34, 1.3], [-3.3, 1.14]], -1.3, 1.3, { bevel: 0.035, band: 0.045, grid: 0.7 }),
  );
  bin.add('dark', box(2.27, 1.52, 0, 0.012, 0.08, 0.3, { bevel: 0 }));
  bin.add('paint', box(2.26, 1.52, 0, 0.05, 0.2, 0.46, { bevel: 0.015 }), lathe([[0.2, 2.2], [0.17, 2.28, 1], [0.07, 2.35], [0, 2.36]], seg, 'x', [0, 1.46, 0.75]));
  bin.add('steel', rod([2.34, 1.46, 0.75], [2.7, 1.46, 0.75], 0.028, 6));
  // The broad guards with their flat tool bins
  fenders(bin, [[3.34, 1.02], [2.95, 1.21], [-3.0, 1.21], [-3.36, 1.02]], 0.94, 1.66);
  bin.both('paint', (s) => [1.6, 0.0, -1.6].map((x) => box(x, 1.34, s * 1.48, 0.95, 0.23, 0.32, { bevel: 0.035, band: 0.025 })));
  bin.both('steel', (s) => [box(3.34, 0.92, s * 0.62, 0.12, 0.2, 0.1), box(-3.34, 0.86, s * 0.62, 0.12, 0.2, 0.1)]);
  hatch(bin, 1.75, ROOF, 0, 0.27, seg);
  // Engine deck with its round hatch and the raised grilles
  hatch(bin, -1.65, ROOF, 0, 0.42, seg + 2);
  grille(bin, -1.25, -1.95, 0.55, 1.18, ROOF, full ? 5 : 3);
  grille(bin, -1.25, -1.95, -1.18, -0.55, ROOF, full ? 5 : 3);
  grille(bin, -2.2, -2.62, -1.1, 1.1, ROOF, full ? 4 : 2);
  bin.both('steel', (s) => [rod([-3.0, 1.55, s * 0.55], [-3.3, 1.5, s * 0.55], 0.12, 9), pipe([[1.9, ROOF + 0.02, s * 1.18], [0.2, ROOF + 0.02, s * 1.22], [-1.0, ROOF + 0.02, s * 1.15]], 0.025, 4)]);
  tools(bin, 0.9, 1.225, 1.2);
  return bin.piece();
}

const LOW = [[0.86, 0.6], [0.2, 0.98], [-1.05, 0.95], [-1.55, 0.55], [-1.55, -0.55], [-1.05, -0.95], [0.2, -0.98], [0.86, -0.6]] as const;
const HIGH = [[0.74, 0.5], [0.16, 0.82], [-0.98, 0.8], [-1.42, 0.46], [-1.42, -0.46], [-0.98, -0.8], [0.16, -0.82], [0.74, -0.5]] as const;
const TOP = 2.6;

function turret(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 18 : 12;
  bin.add('paint', slab(LOW, ROOF + 0.08, TOP, { bevel: 0.07, band: 0.05, grid: 0.55 }, HIGH));
  bin.add('paint', lathe([[0.94, ROOF], [0.94, ROOF + 0.09, 0.6], [0.88, ROOF + 0.1]], seg, 'y'));
  hatch(bin, -0.55, TOP, -0.36, 0.33, seg);
  hatch(bin, -0.6, TOP, 0.38, 0.22, seg);
  for (const z of [-0.45, 0.45]) bin.add('paint', lathe([[0.1, TOP], [0.09, TOP + 0.11, 1], [0, TOP + 0.11]], 9, 'y', [0.12, 0, z]));
  // Hand rails for the riders, and the machine gun in the back of the turret
  bin.both('steel', (s) => pipe([[0.1, 2.05, s * 0.93], [0.06, 2.05, s * 1.02], [-0.96, 2.05, s * 0.99], [-0.98, 2.05, s * 0.9]], 0.022, 4));
  bin.add('paint', lathe([[0.17, 0], [0.13, -0.06, 1], [0, -0.07]], 10, 'x', [-1.5, 2.18, 0]));
  bin.add('steel', rod([-1.52, 2.18, 0], [-1.85, 2.18, 0], 0.028, 6));
  const wall = wallOf(2, 1, LOW, HIGH, ROOF + 0.08, TOP);
  onWall(bin, 0, wall, 0.34, 0.56, 0.4);
  onWall(bin, 1, wall, 0.73, 0.56, 0.28);
  return bin.piece();
}

function gun(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 8;
  // The rounded cast mantlet
  bin.add('paint', lathe([[0, -0.45], [0.3, -0.44, 1], [0.33, -0.3], [0.33, 0.3], [0.3, 0.44, 1], [0, 0.45]], seg + 4, 'z').translate(0.82, GUN, 0));
  bin.add('paint', wedge([[1.0, GUN - 0.23, 0.26], [1.32, GUN - 0.16, 0.19], [1.32, GUN + 0.16, 0.19], [1.0, GUN + 0.23, 0.26]], { bevel: 0.06, band: 0.02 }));
  barrel(bin, GUN, 1.25, 3.7, 0.11, 0.07, seg, 0);
  return bin.piece();
}

export function kv1(detail: number): Model {
  const full = detail >= 1;
  const road = AXLES.map((x) => around(x, AXLE, ROAD));
  return {
    hull: hull(full), turret: turret(full), gun: gun(full), turretAt: AT,
    wheels: runningGear({
      trackAt: TRACK,
      road: { r: ROAD, at: AXLES.map((x) => [x, AXLE] as const), wide: 0.26, z: 0.02, face: [[0.23, 0.02], [0.19, 0.08], [0.1, 0.04], [0, 0]], bolts: 8, segments: 14 },
      sprocket: { ...SPROCKET, teeth: 16, wide: 0.52 },
      idler: { ...IDLER, spokes: 6 },
      rollers: ROLLER,
    }, full),
    link: linkPlain(0.16, 0.7, 1, 1), pitch: 0.16, trackAt: TRACK,
    way: trackWay([around(SPROCKET.x, SPROCKET.y, SPROCKET.r), ...[...ROLLER.x].reverse().map((x) => around(x, ROLLER.y, ROLLER.r)), around(IDLER.x, IDLER.y, IDLER.r), ...road], 4, 0.03),
    muzzle: 3.7, muzzleY: GUN, deck: [-2.7, -1.4, 1.05],
    facts: { name: 'KV-1 model 1941', year: 1941, country: 'USSR', length: 6.75, width: 3.32, height: 2.71, tons: 45, gun: '76.2 mm ZiS-5 L/41.6' },
  };
}
