/**
 * Panzerkampfwagen V Panther Ausf. G, 1944: straight flanks with thin skirts, one long sloped front plate, the rounded mantlet.
 *
 * Metres. Hull 6.87 long, 8.66 with the gun, 3.42 over the skirts, 2.99 high (en.wikipedia.org/wiki/Panther_tank). Eight
 * interleaved road wheels of 860 mm on each side, no return rollers, sprocket in front; track 660 wide, about 3.92 on the
 * ground (tanks-encyclopedia.com/ww2/germany/panzer-v_panther.php). Gun 7.5 cm KwK 42 L/70 = 5.25. Taken from drawings:
 * track centres 2.61, pitch 150, sizes of sprocket and idler, turret plan.
 */
import { Bin, box, lathe, pipe, prism, rod, slab, wedge } from './shape-kit';
import { barrel, cupola, fenders, grille, hatch, onWall, runningGear, around, tools, wallOf } from './shape-parts';
import { linkPlain, trackWay } from './shape-track';
import type { Model } from './shape-model';
import type { Piece } from './kit';

const TRACK = 1.305, ROAD = 0.43, AXLE = 0.51, GUN = 2.3, AT = 0.22, ROOF = 1.92, SIDE = 1.62;
const AXLES = Array.from({ length: 8 }, (_, i) => 1.9 - i * 0.54);
const SPROCKET = { x: 2.82, y: 0.85, r: 0.42 }, IDLER = { x: -2.9, y: 0.72, r: 0.34 };

function hull(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 8;
  bin.add('paint',
    prism([[2.62, 0.55], [3.4, 1.1], [3.38, 1.2], [-3.2, 1.2], [-3.02, 0.55]], -0.98, 0.98, { bevel: 0.03, band: 0.03 }),
    // The one long front plate, and the sloping flanks over the tracks
    wedge([[3.42, 1.14, 1.62], [2.25, ROOF, 1.34], [-2.85, ROOF, 1.34], [-3.42, 1.22, 1.62]], { bevel: 0.035, band: 0.045, grid: 0.75 }),
  );
  fenders(bin, [[3.45, 1.16], [-3.43, 1.2]], 0.98, SIDE);
  // Thin skirts over the top of the wheels
  bin.both('paint', (s) => [2.28, 1.16, 0.04, -1.08, -2.2].map((x) => box(x, 1.02, s * 1.69, 1.09, 0.36, 0.022, { bevel: 0, wear: 1.5 })));
  bin.both('paint', (s) => [box(-3.02, 0.78, s * 0.7, 0.1, 0.16, 0.09), box(3.0, 0.8, s * 0.7, 0.14, 0.14, 0.09)]);
  // Driver's and radio operator's hatches at the front edge of the roof, the machine gun ball in the front plate
  for (const z of [-0.8, 0.8]) {
    hatch(bin, 1.85, ROOF, z, 0.27, seg);
    bin.add('paint', box(2.2, ROOF + 0.03, z * 0.75, 0.13, 0.07, 0.19, { bevel: 0.02 }));
  }
  bin.add('paint', lathe([[0.19, -0.05], [0.15, 0.08, 1], [0.07, 0.14], [0, 0.15]], seg, 'y').rotateZ(-0.99).translate(2.75, 1.58, 0.58));
  bin.add('steel', rod([2.85, 1.63, 0.58], [3.22, 1.63, 0.58], 0.028, 6));
  // Engine deck: the hatch with two round fans on each side of it
  bin.add('paint', box(-1.95, ROOF + 0.02, 0, 1.3, 0.04, 0.8, { bevel: 0.015, band: 0.02 }));
  bin.both('dark', (s) => [-1.55, -2.35].map((x) => lathe([[0.3, ROOF + 0.004], [0, ROOF + 0.012]], seg, 'y', [x, 0, s * 0.85])));
  bin.both('paint', (s) => [-1.55, -2.35].flatMap((x) => [
    lathe([[0.34, ROOF], [0.34, ROOF + 0.035, 1], [0.3, ROOF + 0.02]], seg, 'y', [x, 0, s * 0.85]),
    box(x, ROOF + 0.028, s * 0.85, 0.62, 0.025, 0.05, { bevel: 0 }),
    box(x, ROOF + 0.028, s * 0.85, 0.05, 0.025, 0.62, { bevel: 0 }),
  ]));
  grille(bin, -1.2, -1.02, -1.05, 1.05, ROOF, 2);
  // Two exhaust pipes on the tail between their stowage boxes
  bin.both('steel', (s) => [rod([-3.3, 1.05, s * 0.34], [-3.34, 1.85, s * 0.34], 0.1, 10), rod([-3.15, 1.05, s * 0.34], [-3.3, 1.05, s * 0.34], 0.12, 8)]);
  bin.both('paint', (s) => box(-3.36, 1.4, s * 1.1, 0.3, 0.55, 0.62, { bevel: 0.05, band: 0.03 }));
  bin.both('steel', (s) => pipe([[1.6, ROOF + 0.02, s * 1.25], [0, ROOF + 0.02, s * 1.3], [-1.1, ROOF + 0.02, s * 1.22]], 0.022, 4));
  tools(bin, -0.2, 1.205, 1.54);
  tools(bin, 0.6, 1.205, -1.54);
  return bin.piece();
}

const LOW = [[0.95, 0.6], [0.6, 0.98], [-1.28, 0.9], [-1.4, 0.55], [-1.4, -0.55], [-1.28, -0.9], [0.6, -0.98], [0.95, -0.6]] as const;
const HIGH = [[0.74, 0.46], [0.42, 0.7], [-1.14, 0.62], [-1.22, 0.42], [-1.22, -0.42], [-1.14, -0.62], [0.42, -0.7], [0.74, -0.46]] as const;
const TOP = 2.72;

function turret(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 18 : 12;
  bin.add('paint', slab(LOW, ROOF + 0.02, TOP, { bevel: 0.045, band: 0.045, grid: 0.55 }, HIGH));
  bin.add('paint', lathe([[0.94, ROOF - 0.02], [0.94, ROOF + 0.05, 0.6], [0.88, ROOF + 0.06]], seg, 'y'));
  cupola(bin, -0.6, -0.34, TOP, 2.99, 0.34, seg, full ? 7 : 4);
  hatch(bin, -0.55, TOP, 0.36, 0.2, seg);
  bin.add('paint', lathe([[0.17, TOP], [0.15, TOP + 0.05, 1], [0, TOP + 0.06]], 10, 'y', [0.05, 0, 0.1]), box(0.4, TOP + 0.03, -0.35, 0.16, 0.07, 0.14, { bevel: 0.02 }));
  bin.add('paint', lathe([[0.27, 0], [0.26, 0.05, 1], [0, 0.06]], 12, 'x', [-1.34, 2.3, 0]).rotateY(0));
  const wall = wallOf(2, 1, LOW, HIGH, ROOF + 0.02, TOP);
  onWall(bin, 0, wall, 0.34, 0.5, 0.42);
  onWall(bin, 1, wall, 0.72, 0.48, 0.3);
  return bin.piece();
}

function gun(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 14 : 9;
  // The half round mantlet across the whole narrow front
  bin.add('paint', lathe([[0, -0.6], [0.3, -0.59, 1], [0.34, -0.5], [0.34, 0.5], [0.3, 0.59, 1], [0, 0.6]], seg + 4, 'z', [0, 0, 0]).scale(1, 1.05, 1).translate(0.95, GUN - 0.02, 0));
  bin.add('paint', lathe([[0.2, 1.2], [0.19, 1.55, 1], [0.14, 1.6]], seg, 'x', [0, GUN, 0]));
  barrel(bin, GUN, 1.5, 5.22, 0.115, 0.072, seg, 1);
  return bin.piece();
}

export function panther(detail: number): Model {
  const full = detail >= 1;
  const road = AXLES.map((x) => around(x, AXLE, ROAD));
  const axles = (odd: number) => AXLES.filter((_, i) => i % 2 === odd).map((x) => [x, AXLE] as const);
  return {
    hull: hull(full), turret: turret(full), gun: gun(full), turretAt: AT,
    wheels: runningGear({
      trackAt: TRACK,
      road: { r: ROAD, at: axles(0), inner: axles(1), wide: 0.11, z: 0.2, face: [[0.36, 0.015], [0.32, 0.045], [0.16, 0.012], [0.1, 0.03], [0, 0]], bolts: 8, segments: 14 },
      sprocket: { ...SPROCKET, teeth: 17, wide: 0.48 },
      idler: { ...IDLER, spokes: 6 },
    }, full),
    link: linkPlain(0.162, 0.66, 2, 2), pitch: 0.162, trackAt: TRACK,
    way: trackWay([around(IDLER.x, IDLER.y, IDLER.r), ...[...road].reverse(), around(SPROCKET.x, SPROCKET.y, SPROCKET.r), ...road], 9, 0.03),
    muzzle: 5.22, muzzleY: GUN, deck: [-2.82, -1.35, 1.1],
    facts: { name: 'Panther Ausf. G', year: 1944, country: 'Germany', length: 6.87, width: 3.42, height: 2.99, tons: 45.5, gun: '7.5 cm KwK 42 L/70' },
  };
}
