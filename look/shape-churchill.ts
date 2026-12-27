/**
 * Infantry Tank Mk IV Churchill Mk VII, 1944: tracks all around the hull, many small wheels, the heavy turret with the 75 mm.
 *
 * Metres. 7.44 long, 3.25 wide, 2.49 high; eleven bogies on each side with two wheels of 10 in = 254 mm each, the end ones
 * clear of the ground (en.wikipedia.org/wiki/Churchill_tank). Sprocket behind, idler in front. Taken from drawings: track
 * 22 in wide at 2.3 centres with 200 pitch, gun 75 mm QF about 2.74, the shapes of hull sides and turret.
 */
import { Bin, box, lathe, pipe, prism, rod, slab, wedge } from './shape-kit';
import { barrel, cupola, grille, hatch, onWall, around, runningGear, sheet, tools, wallOf } from './shape-parts';
import { linkPlain, trackWay } from './shape-track';
import type { Model } from './shape-model';
import type { Piece } from './kit';

const TRACK = 1.16, ROAD = 0.127, AXLE = 0.19, GUN = 1.96, AT = 0.22, ROOF = 1.66;
/** Eleven bogies; the outermost are held up and carry nothing on level ground */
const BOGIES = Array.from({ length: 11 }, (_, i) => 2.6 - i * 0.52);
const AXLES: readonly (readonly [number, number])[] = BOGIES.flatMap((x, i) => {
  const lift = i === 0 ? 0.2 : i === 10 ? 0.16 : 0;
  return [[x + 0.128, AXLE + lift], [x - 0.128, AXLE + (i === 0 || i === 10 ? lift * 0.5 : 0)]] as const;
});
const IDLER = { x: 3.3, y: 1.0, r: 0.38 }, SPROCKET = { x: -3.28, y: 0.98, r: 0.4 };

function hull(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 8;
  bin.add('paint',
    // The box between the tracks, up to the deck
    prism([[2.75, 0.45], [2.95, 0.9], [2.95, 1.2], [-2.95, 1.2], [-3.0, 0.7], [-2.7, 0.45]], -0.84, 0.84, { bevel: 0.03, band: 0.03 }),
    // The driver's upright plate and the deck across the tracks
    prism([[2.15, 1.19], [2.15, ROOF], [-3.0, ROOF - 0.06], [-3.0, 1.19]], -0.88, 0.88, { bevel: 0.03, band: 0.045, grid: 0.7 }),
    prism([[2.95, 1.19], [2.95, 1.3], [2.15, 1.32], [2.15, 1.19]], -0.84, 0.84, { bevel: 0.012 }),
  );
  // Side plates inside the loop of the track, with the round escape doors
  bin.both('paint', (s) => [
    prism([[3.0, 0.62], [3.1, 1.0], [2.8, 1.36], [-2.85, 1.36], [-3.05, 1.0], [-2.75, 0.45], [2.7, 0.42]], s * 0.86, s * 0.91, { bevel: 0.012, band: 0.015 }),
    lathe([[0.34, 0], [0.33, 0.05, 1], [0, 0.06]], seg, 'z').scale(1, 1, s).translate(0.55, 0.92, s * 0.91),
    // Track guards flat on top of the upper run
    box(-0.05, 1.55, s * 1.17, 6.3, 0.035, 0.62, { bevel: 0.01, band: 0.02 }),
    sheet([3.1, 1.565], [3.68, 1.36], s * 0.86, s * 1.48),
    sheet([-3.2, 1.565], [-3.72, 1.3], s * 0.86, s * 1.48),
    // Air intake louvres standing out at the sides
    box(-1.55, 1.66, s * 1.34, 1.2, 0.2, 0.56, { bevel: 0.04, band: 0.03 }),
  ]);
  // The chutes through which mud from the upper run falls out, and the rail along the foot of the panniers
  bin.both('paint', (s) => [box(0, 0.56, s * 0.93, 5.0, 0.09, 0.06, { bevel: 0.01 }), ...[-2.2, -1.45, -0.7, 1.35, 2.1].map((x) => box(x, 1.2, s * 0.93, 0.5, 0.2, 0.05, { bevel: 0.02, band: 0.02 }))]);
  bin.both('dark', (s) => [0, 1, 2, 3, 4].map((i) => box(-2.02 + i * 0.23, 1.766, s * 1.34, 0.1, 0.012, 0.46, { bevel: 0 })));
  bin.both('steel', (s) => [2.9, -2.9].map((x) => box(x, 1.45, s * 0.93, 0.07, 0.22, 0.1)));
  hatch(bin, 1.78, ROOF, -0.5, 0.25, seg);
  hatch(bin, 1.78, ROOF, 0.5, 0.25, seg);
  bin.add('dark', box(2.165, 1.5, -0.45, 0.012, 0.07, 0.34, { bevel: 0 }));
  bin.add('paint', lathe([[0.17, 2.13], [0.14, 2.2, 1], [0.06, 2.26], [0, 2.27]], seg, 'x', [0, 1.45, 0.45]));
  bin.add('steel', rod([2.22, 1.45, 0.45], [2.62, 1.45, 0.45], 0.026, 6));
  grille(bin, -1.5, -2.2, -0.75, 0.75, ROOF - 0.035, full ? 6 : 3);
  bin.add('paint', box(-2.65, ROOF - 0.02, 0, 0.55, 0.07, 1.4, { bevel: 0.025, band: 0.02 }));
  bin.add('steel', rod([-3.1, 1.2, -0.5], [-3.1, 1.2, 0.5], 0.15, 9));
  // Stowage boxes and tools on the track guards
  bin.both('paint', (s) => [box(1.3, 1.68, s * 1.2, 0.75, 0.22, 0.44, { bevel: 0.03, band: 0.02 }), box(-2.65, 1.66, s * 1.2, 0.55, 0.18, 0.42, { bevel: 0.03 })]);
  tools(bin, 2.35, 1.575, 1.15);
  bin.both('steel', (s) => pipe([[2.7, 1.6, s * 0.98], [2.0, 1.59, s * 1.42], [0.3, 1.59, s * 1.44], [-0.6, 1.59, s * 1.3]], 0.022, 4));
  return bin.piece();
}

/** Flat plates at the sides, rounded front and back corners */
const LOW = [[1.08, 0.55], [0.82, 0.92], [-0.65, 0.94], [-1.12, 0.62], [-1.12, -0.62], [-0.65, -0.94], [0.82, -0.92], [1.08, -0.55]] as const;
const HIGH = [[1.0, 0.5], [0.76, 0.84], [-0.6, 0.86], [-1.03, 0.56], [-1.03, -0.56], [-0.6, -0.86], [0.76, -0.84], [1.0, -0.5]] as const;
const TOP = 2.32;

function turret(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 18 : 12;
  bin.add('paint', slab(LOW, ROOF + 0.02, TOP, { bevel: 0.1, band: 0.05, grid: 0.55 }, HIGH));
  bin.add('paint', lathe([[0.9, ROOF - 0.01], [0.9, ROOF + 0.05, 0.6], [0.84, ROOF + 0.06]], seg, 'y'));
  cupola(bin, -0.25, -0.42, TOP, 2.49, 0.38, seg, full ? 8 : 4);
  hatch(bin, -0.2, TOP, 0.45, 0.28, seg);
  bin.add('paint', lathe([[0.17, TOP], [0.15, TOP + 0.05, 1], [0, TOP + 0.06]], 10, 'y', [-0.75, 0, 0.1]), box(0.55, TOP + 0.04, 0.4, 0.17, 0.09, 0.15, { bevel: 0.025 }));
  bin.add('steel', rod([-0.85, TOP, -0.35], [-0.95, 2.95, -0.35], 0.012, 4));
  // Stowage bin across the back
  bin.add('paint', wedge([[-1.48, 1.86, 0.66], [-1.5, 2.22, 0.7], [-1.08, 2.22, 0.7], [-1.08, 1.86, 0.66]], { bevel: 0.035, band: 0.025 }));
  const wall = wallOf(2, 1, LOW, HIGH, ROOF + 0.02, TOP);
  onWall(bin, 0, wall, 0.28, 0.5, 0.36);
  onWall(bin, 1, wall, 0.74, 0.5, 0.26);
  return bin.piece();
}

function gun(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 8;
  bin.add('paint', wedge([[1.04, 1.7, 0.42], [1.22, 1.76, 0.36], [1.22, 2.16, 0.36], [1.02, 2.2, 0.42]], { bevel: 0.05, band: 0.03 }));
  barrel(bin, GUN, 1.18, 3.55, 0.11, 0.075, seg, 1);
  return bin.piece();
}

export function churchill(detail: number): Model {
  const full = detail >= 1;
  return {
    hull: hull(full), turret: turret(full), gun: gun(full), turretAt: AT,
    wheels: runningGear({
      trackAt: TRACK,
      road: { r: ROAD, at: AXLES, wide: 0.16, z: 0.08, face: [[0.08, 0.01], [0, 0]], bolts: 0, segments: 9 },
      sprocket: { ...SPROCKET, teeth: 16, wide: 0.44 },
      idler: { ...IDLER, spokes: 6 },
    }, full),
    link: linkPlain(0.2, 0.56, 2, 1), pitch: 0.2, trackAt: TRACK,
    // The end wheels that are held up do not touch the track
    way: trackWay([around(SPROCKET.x, SPROCKET.y, SPROCKET.r), around(IDLER.x, IDLER.y, IDLER.r), around(AXLES[2]![0], AXLE, ROAD), around(AXLES[19]![0], AXLE, ROAD)], 1, 0),
    muzzle: 3.55, muzzleY: GUN, deck: [-2.85, -1.3, 0.85],
    facts: { name: 'Churchill Mk VII', year: 1944, country: 'Britain', length: 7.44, width: 3.25, height: 2.49, tons: 40.7, gun: '75 mm QF' },
  };
}
