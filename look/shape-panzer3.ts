/**
 * Panzerkampfwagen III Ausf. L, 1942: the long 5 cm gun, spaced plates on mantlet and driver's front, stowage box behind
 * the turret, no skirts.
 *
 * Metres. Hull 5.56 long, 2.90 wide, 2.50 high (en.wikipedia.org/wiki/Panzer_III). Six road wheels of 520 mm on torsion bars,
 * three return rollers of 310 mm, sprocket in front, idler behind (panzernet.net/panzernet/en/tanky/pz3.php). Gun 5 cm KwK 39
 * L/60 = 3.0. Taken from drawings, not from a source: track 400 wide at 2.49 centres with 120 pitch, height of the gun,
 * sizes of sprocket and idler, the turret plan.
 */
import { Bin, box, lathe, pipe, prism, rod, slab, wedge } from './shape-kit';
import { barrel, cupola, fenders, grille, hatch, onWall, runningGear, around, tools, wallOf } from './shape-parts';
import { linkPlain, trackWay } from './shape-track';
import type { Model } from './shape-model';
import type { Piece } from './kit';

const TRACK = 1.245, ROAD = 0.26, AXLE = 0.325, GUN = 1.95, AT = 0.12, ROOF = 1.62;
const AXLES = [1.55, 0.9, 0.25, -0.4, -1.05, -1.7] as const;
const SPROCKET = { x: 2.42, y: 0.72, r: 0.34 }, IDLER = { x: -2.45, y: 0.66, r: 0.31 }, ROLLER = { y: 0.92, r: 0.135, x: [1.25, -0.2, -1.55] };

function hull(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 8;
  bin.add('paint',
    // Lower hull with the stepped nose
    prism([[2.3, 0.39], [2.76, 0.78], [2.72, 1.16], [-2.62, 1.16], [-2.78, 0.66], [-2.3, 0.39]], -0.98, 0.98, { bevel: 0.03, band: 0.03 }),
    // Superstructure with its upright driver's plate, out over the tracks
    prism([[1.62, 1.16], [1.54, ROOF], [-1.25, ROOF], [-1.25, 1.16]], -1.4, 1.4, { bevel: 0.03, band: 0.045, grid: 0.7 }),
    // The lower engine deck behind it
    prism([[-1.2, 1.16], [-1.2, 1.56], [-2.6, 1.46], [-2.74, 1.16]], -1.3, 1.3, { bevel: 0.03, band: 0.04, grid: 0.7 }),
    // Sloping plate from the nose up to the driver
    prism([[1.55, 1.15], [1.55, 1.3], [2.72, 1.17], [2.72, 1.1]], -0.98, 0.98, { bevel: 0.012 }),
    // The spaced plate in front of the driver
    box(1.72, 1.4, 0, 0.035, 0.36, 2.5, { bevel: 0.008, band: 0.015 }),
  );
  bin.add('dark', box(1.743, 1.42, -0.62, 0.012, 0.07, 0.4, { bevel: 0 }));
  bin.add('paint', lathe([[0.17, 1.74], [0.14, 1.8, 1], [0.06, 1.86], [0, 1.87]], seg, 'x', [0, 1.4, 0.62]));
  bin.add('steel', rod([1.83, 1.4, 0.62], [2.2, 1.4, 0.62], 0.028, 6));
  fenders(bin, [[2.78, 1.0], [2.62, 1.15], [-2.64, 1.15], [-2.78, 1.02]], 0.96, 1.45);
  bin.both('paint', (s) => [box(2.76, 0.86, s * 0.72, 0.1, 0.14, 0.08), box(-2.8, 0.78, s * 0.72, 0.1, 0.14, 0.08), box(2.55, 1.21, s * 1.18, 0.14, 0.1, 0.14)]);
  // Brake hatches on the front plate
  for (const z of [-0.45, 0.45]) bin.add('paint', box(2.3, 1.23, z, 0.42, 0.045, 0.5, { bevel: 0.015 }));
  for (const z of [-0.65, 0.65]) hatch(bin, 1.15, ROOF, z, 0.25, seg);
  grille(bin, -1.45, -2.3, 0.62, 1.15, 1.52, full ? 6 : 3);
  grille(bin, -1.45, -2.3, -1.15, -0.62, 1.52, full ? 6 : 3);
  bin.add('paint', box(-1.85, 1.55, 0, 1.0, 0.07, 0.8, { bevel: 0.025, band: 0.02 }));
  // Exhaust muffler across the tail
  bin.add('steel', rod([-2.86, 0.98, -0.72], [-2.86, 0.98, 0.72], 0.16, 10), rod([-2.86, 0.98, 0.72], [-3.02, 0.9, 0.92], 0.05, 6));
  tools(bin, 0.55, 1.165, 1.43);
  tools(bin, -0.5, 1.165, -1.43);
  bin.both('steel', (s) => pipe([[1.4, ROOF + 0.02, s * 1.25], [-0.2, ROOF + 0.02, s * 1.32], [-1.1, ROOF + 0.02, s * 1.2]], 0.022, 4));
  return bin.piece();
}

const LOW = [[0.82, 0.62], [0.2, 1.0], [-0.72, 0.9], [-1.02, 0.55], [-1.02, -0.55], [-0.72, -0.9], [0.2, -1.0], [0.82, -0.62]] as const;
const HIGH = [[0.76, 0.54], [0.18, 0.86], [-0.68, 0.78], [-0.92, 0.48], [-0.92, -0.48], [-0.68, -0.78], [0.18, -0.86], [0.76, -0.54]] as const;
const TOP = 2.3;

function turret(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 18 : 12;
  bin.add('paint', slab(LOW, ROOF + 0.03, TOP, { bevel: 0.045, band: 0.045, grid: 0.55 }, HIGH));
  bin.add('paint', lathe([[0.82, ROOF], [0.82, ROOF + 0.06, 0.6], [0.76, ROOF + 0.07]], seg, 'y'));
  cupola(bin, -0.56, 0, TOP, 2.5, 0.37, seg, full ? 6 : 4);
  for (const z of [-0.45, 0.45]) bin.add('paint', box(0.3, TOP + 0.025, z, 0.16, 0.06, 0.16, { bevel: 0.02 }));
  bin.add('paint', lathe([[0.15, TOP], [0.13, TOP + 0.05, 1], [0, TOP + 0.06]], 10, 'y', [0.22, 0, 0]));
  // The big stowage box on the back
  bin.add('paint', wedge([[-1.42, 1.8, 0.55], [-1.46, 2.2, 0.62], [-0.98, 2.22, 0.66], [-0.98, 1.78, 0.6]], { bevel: 0.04, band: 0.03 }));
  const wall = wallOf(2, 1, LOW, HIGH, ROOF + 0.03, TOP);
  onWall(bin, 0, wall, 0.28, 0.5, 0.34);
  onWall(bin, 1, wall, 0.73, 0.5, 0.24);
  return bin.piece();
}

function gun(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 8;
  bin.add('paint', wedge([[0.76, 1.7, 0.6], [1.0, 1.74, 0.55], [1.0, 2.18, 0.55], [0.76, 2.22, 0.6]], { bevel: 0.05, band: 0.03 }));
  // Spaced armour in front of the mantlet, open in the middle for the gun
  for (const z of [-0.34, 0.34]) bin.add('paint', box(1.17, GUN, z, 0.045, 0.5, 0.42, { bevel: 0.012, band: 0.015 }));
  bin.add('paint', box(1.17, GUN + 0.19, 0, 0.045, 0.12, 0.3), box(1.17, GUN - 0.19, 0, 0.045, 0.12, 0.3));
  barrel(bin, GUN, 1.0, 3.45, 0.085, 0.052, seg, 0);
  bin.add('steel', rod([1.15, GUN, 0.3], [1.34, GUN, 0.3], 0.025, 6));
  return bin.piece();
}

export function panzer3(detail: number): Model {
  const full = detail >= 1;
  const road = AXLES.map((x) => around(x, AXLE, ROAD));
  return {
    hull: hull(full), turret: turret(full), gun: gun(full), turretAt: AT,
    wheels: runningGear({
      trackAt: TRACK,
      road: { r: ROAD, at: AXLES.map((x) => [x, AXLE] as const), wide: 0.19, z: 0.04, face: [[0.19, 0.03], [0.12, 0.05], [0.07, 0.01], [0, 0]], bolts: 6, segments: 12 },
      sprocket: { ...SPROCKET, teeth: 21, wide: 0.3 },
      idler: { ...IDLER, spokes: 8 },
      rollers: ROLLER,
    }, full),
    link: linkPlain(0.13, 0.4, 1, 2), pitch: 0.13, trackAt: TRACK,
    way: trackWay([around(IDLER.x, IDLER.y, IDLER.r), ...[...ROLLER.x].reverse().map((x) => around(x, ROLLER.y, ROLLER.r)), around(SPROCKET.x, SPROCKET.y, SPROCKET.r), ...road], 4, 0.02),
    muzzle: 3.45, muzzleY: GUN, deck: [-2.55, -1.3, 0.9],
    facts: { name: 'Panzer III Ausf. L', year: 1942, country: 'Germany', length: 5.56, width: 2.9, height: 2.5, tons: 22.7, gun: '5 cm KwK 39 L/60' },
  };
}
