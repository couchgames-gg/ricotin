/**
 * A27M Cromwell Mk IV, 1944: low, five large wheels on Christie suspension, and a flat box of a turret bolted together.
 *
 * Metres. 6.35 long, 2.91 wide, 2.49 high, 0.41 clearance; five road wheels, no return rollers, sprocket behind, idler in
 * front, track 14 to 15.5 in (en.wikipedia.org/wiki/Cromwell_tank). Taken from drawings or by analogy: wheels of 810 mm as on
 * the Crusader, track 390 at 2.5 centres, gun 75 mm QF about 2.74, turret sizes.
 */
import { Bin, box, lathe, prism, rod, slab, wedge } from './shape-kit';
import { barrel, cupola, fenders, grille, hatch, onWall, runningGear, around, tools, wallOf } from './shape-parts';
import { linkPlain, trackWay } from './shape-track';
import type { Model } from './shape-model';
import type { Piece } from './kit';

const TRACK = 1.255, ROAD = 0.405, AXLE = 0.47, GUN = 1.96, AT = 0.22, ROOF = 1.62;
const AXLES = [1.9, 0.95, 0.05, -0.9, -1.9] as const;
const IDLER = { x: 2.7, y: 0.68, r: 0.3 }, SPROCKET = { x: -2.72, y: 0.7, r: 0.33 };

function hull(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 8;
  bin.add('paint',
    prism([[2.72, 0.41], [3.1, 0.9], [3.0, 1.12], [-3.05, 1.12], [-3.1, 0.6], [-2.6, 0.41]], -0.94, 0.94, { bevel: 0.03, band: 0.03 }),
    // Upright driver's plate, stepped down to the nose
    prism([[2.05, 1.12], [2.05, ROOF], [-3.02, ROOF], [-3.02, 1.12]], -1.0, 1.0, { bevel: 0.025, band: 0.045, grid: 0.7 }),
    prism([[2.95, 1.1], [2.95, 1.24], [2.05, 1.3], [2.05, 1.1]], -0.94, 0.94, { bevel: 0.012 }),
  );
  // Long flat bins along both sides over the tracks, and the guards
  fenders(bin, [[3.18, 0.98], [2.85, 1.17], [-2.95, 1.17], [-3.2, 1.0]], 0.98, 1.455);
  bin.both('paint', (s) => [1.45, 0.3, -0.85, -2.0].map((x) => box(x, 1.32, s * 1.22, 1.08, 0.27, 0.44, { bevel: 0.025, band: 0.025 })));
  bin.add('dark', box(2.065, 1.47, 0.45, 0.012, 0.07, 0.34, { bevel: 0 }));
  bin.add('paint', box(2.08, 1.45, 0.45, 0.04, 0.2, 0.5, { bevel: 0.01 }), lathe([[0.17, 2.03], [0.14, 2.1, 1], [0.06, 2.16], [0, 2.17]], seg, 'x', [0, 1.42, -0.55]));
  bin.add('steel', rod([2.12, 1.42, -0.55], [2.52, 1.42, -0.55], 0.026, 6));
  hatch(bin, 1.62, ROOF, -0.55, 0.26, seg);
  hatch(bin, 1.62, ROOF, 0.55, 0.26, seg);
  grille(bin, -1.3, -1.9, -0.85, 0.85, ROOF, full ? 5 : 3);
  grille(bin, -2.15, -2.85, -0.85, 0.85, ROOF, full ? 6 : 3);
  bin.add('paint', box(-2.02, ROOF + 0.03, 0, 0.14, 0.06, 1.8, { bevel: 0.015 }), box(-3.12, 1.3, 0, 0.18, 0.36, 1.3, { bevel: 0.04, band: 0.03 }));
  bin.both('steel', (s) => [3.12, -3.1].map((x) => box(x, 0.82, s * 0.7, 0.08, 0.15, 0.08)));
  tools(bin, 0.2, ROOF, 0.9);
  return bin.piece();
}

const LOW = [[0.98, 0.74], [0.55, 0.9], [-0.98, 0.9], [-1.08, 0.72], [-1.08, -0.72], [-0.98, -0.9], [0.55, -0.9], [0.98, -0.74]] as const;
const TOP = 2.34;

function turret(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 18 : 12;
  // Vertical walls and a flat roof plate that stands out a little
  bin.add('paint', slab(LOW, ROOF + 0.05, TOP, { bevel: 0.015, band: 0.04, grid: 0.55 }));
  bin.add('paint', slab(LOW.map(([x, z]) => [x * 1.035, z * 1.035] as const), TOP - 0.01, TOP + 0.04, { bevel: 0.01, band: 0.02, grid: 0.55 }));
  bin.add('paint', lathe([[0.88, ROOF], [0.88, ROOF + 0.06, 0.6], [0.82, ROOF + 0.07]], seg, 'y'));
  cupola(bin, -0.3, -0.45, TOP + 0.04, 2.49, 0.34, seg, full ? 8 : 4);
  hatch(bin, -0.25, TOP + 0.04, 0.45, 0.26, seg);
  bin.add('paint', box(0.5, TOP + 0.09, 0.42, 0.18, 0.1, 0.16, { bevel: 0.02 }), box(0.5, TOP + 0.09, -0.45, 0.18, 0.1, 0.16, { bevel: 0.02 }),
    lathe([[0.16, TOP + 0.04], [0.14, TOP + 0.09, 1], [0, TOP + 0.1]], 10, 'y', [-0.72, 0, 0.15]));
  // The big heads of the bolts that hold the plates
  const bolts = full ? 6 : 4;
  bin.both('paint', (s) => Array.from({ length: bolts }, (_, i) => {
    const x = 0.45 - (i * 1.35) / (bolts - 1);
    return [ROOF + 0.14, TOP - 0.08].map((y) => box(x, y, s * 0.92, 0.07, 0.07, 0.05, { bevel: 0, wear: 1.8 }));
  }).flat());
  bin.add('paint', box(-1.24, 1.98, 0, 0.3, 0.34, 1.2, { bevel: 0.04, band: 0.03 }));
  const wall = wallOf(2, 1, LOW, LOW, ROOF + 0.05, TOP);
  onWall(bin, 0, wall, 0.3, 0.5, 0.34);
  onWall(bin, 1, wall, 0.73, 0.5, 0.25);
  return bin.piece();
}

function gun(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 8;
  // A flat inner mantlet with its two slits
  bin.add('paint', box(1.03, GUN, 0, 0.14, 0.5, 1.0, { bevel: 0.03, band: 0.025 }), wedge([[1.08, 1.8, 0.24], [1.3, 1.85, 0.18], [1.3, 2.07, 0.18], [1.08, 2.12, 0.24]], { bevel: 0.04 }));
  for (const z of [-0.33, 0.33]) bin.add('dark', box(1.105, GUN + 0.05, z, 0.012, 0.09, 0.11, { bevel: 0 }));
  barrel(bin, GUN, 1.22, 3.3, 0.095, 0.068, seg, 1);
  return bin.piece();
}

export function cromwell(detail: number): Model {
  const full = detail >= 1;
  const road = AXLES.map((x) => around(x, AXLE, ROAD));
  return {
    hull: hull(full), turret: turret(full), gun: gun(full), turretAt: AT,
    wheels: runningGear({
      trackAt: TRACK,
      road: { r: ROAD, at: AXLES.map((x) => [x, AXLE] as const), wide: 0.24, z: 0.02, face: [[0.33, 0.02], [0.28, 0.08], [0.14, 0.05], [0.1, 0], [0, 0]], bolts: 6, segments: 16 },
      sprocket: { ...SPROCKET, teeth: 20, wide: 0.3 },
      idler: { ...IDLER, spokes: 6 },
    }, full),
    link: linkPlain(0.14, 0.39, 1, 1), pitch: 0.14, trackAt: TRACK,
    way: trackWay([around(SPROCKET.x, SPROCKET.y, SPROCKET.r), ...[...road].reverse(), around(IDLER.x, IDLER.y, IDLER.r), ...road], 6, 0.025),
    muzzle: 3.3, muzzleY: GUN, deck: [-2.9, -1.35, 0.95],
    facts: { name: 'Cromwell Mk IV', year: 1944, country: 'Britain', length: 6.35, width: 2.91, height: 2.49, tons: 28, gun: '75 mm QF Mk V' },
  };
}
