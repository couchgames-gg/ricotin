/**
 * Panzerkampfwagen IV Ausf. H, 1943: long 7.5 cm gun with a muzzle brake and the skirts around hull and turret.
 *
 * Metres. Hull 5.92 long, 7.02 with the gun, 2.88 wide without skirts, 2.68 high (en.wikipedia.org/wiki/Panzer_IV). Eight
 * road wheels of 18.5 in = 470 mm sprung in pairs (lonesentry.com/ordnance/tag/panzer-iv), four return rollers on the earlier
 * H, track 400 wide. Gun 7.5 cm KwK 40 L/48 = 3.6. Taken from drawings: track centres 2.45, 3.33 over the skirts, sizes of
 * sprocket and idler, turret plan.
 */
import { Bin, box, lathe, prism, rod, slab, wedge } from './shape-kit';
import { barrel, cupola, fenders, grille, hatch, onWall, runningGear, around, tools } from './shape-parts';
import { linkPlain, trackWay } from './shape-track';
import type { Model } from './shape-model';
import type { Piece } from './kit';

const TRACK = 1.225, ROAD = 0.235, AXLE = 0.3, GUN = 2.06, AT = 0.16, ROOF = 1.72, SKIRT = 1.64;
const AXLES = [1.78, 1.29, 0.76, 0.27, -0.26, -0.75, -1.28, -1.77] as const;
const SPROCKET = { x: 2.6, y: 0.74, r: 0.36 }, IDLER = { x: -2.6, y: 0.62, r: 0.33 }, ROLLER = { y: 0.93, r: 0.125, x: [1.7, 0.55, -0.55, -1.7] };

function hull(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 8;
  bin.add('paint',
    prism([[2.55, 0.4], [2.96, 0.72], [2.9, 1.18], [-2.82, 1.18], [-2.96, 0.72], [-2.55, 0.4]], -0.98, 0.98, { bevel: 0.03, band: 0.03 }),
    prism([[2.05, 1.18], [1.98, ROOF], [-1.35, ROOF], [-1.35, 1.18]], -1.42, 1.42, { bevel: 0.03, band: 0.045, grid: 0.7 }),
    prism([[-1.3, 1.18], [-1.3, 1.66], [-2.76, 1.56], [-2.92, 1.18]], -1.34, 1.34, { bevel: 0.03, band: 0.04, grid: 0.7 }),
    prism([[2.0, 1.17], [2.0, 1.33], [2.9, 1.19], [2.9, 1.13]], -0.98, 0.98, { bevel: 0.012 }),
  );
  bin.add('dark', box(2.035, 1.5, -0.6, 0.02, 0.07, 0.38, { bevel: 0 }));
  bin.add('paint', lathe([[0.18, 2.0], [0.15, 2.07, 1], [0.06, 2.13], [0, 2.14]], seg, 'x', [0, 1.45, 0.6]));
  bin.add('steel', rod([2.1, 1.45, 0.6], [2.48, 1.45, 0.6], 0.028, 6));
  fenders(bin, [[2.96, 1.0], [2.8, 1.17], [-2.8, 1.17], [-2.96, 1.02]], 0.96, 1.5);
  bin.both('paint', (s) => [box(2.96, 0.8, s * 0.72, 0.1, 0.14, 0.08), box(-2.98, 0.8, s * 0.72, 0.1, 0.14, 0.08)]);
  for (const z of [-0.45, 0.45]) bin.add('paint', box(2.48, 1.27, z, 0.45, 0.045, 0.52, { bevel: 0.015 }));
  for (const z of [-0.65, 0.65]) hatch(bin, 1.5, ROOF, z, 0.25, seg);
  grille(bin, -1.55, -2.5, 0.55, 1.15, 1.6, full ? 6 : 3);
  grille(bin, -1.55, -2.5, -1.15, -0.55, 1.6, full ? 6 : 3);
  bin.add('paint', box(-2.05, 1.65, 0, 1.0, 0.06, 0.7, { bevel: 0.025, band: 0.02 }));
  bin.add('steel', rod([-2.82, 1.02, -0.3], [-2.82, 1.02, 0.95], 0.17, 10));
  // Spare wheels in their rack and links on the nose
  for (const x of [0.25, -0.5]) bin.add('rubber', lathe([[0, 1.2], [0.22, 1.2, 1], [0.22, 1.3, 1], [0, 1.31]], 10, 'y', [x, 0, -1.45]));
  tools(bin, 0.5, 1.185, 1.46);
  // The skirts: five plates on each side on their rail, a gap between each, the first one cut off at the corner
  bin.both('paint', (s) => [
    ...[1.82, 0.78, -0.26, -1.3, -2.34].map((x, i) => prism(i === 0
      ? [[x - 0.5, 0.62], [x + 0.2, 0.62], [x + 0.5, 0.95], [x + 0.5, SKIRT], [x - 0.5, SKIRT]]
      : [[x - 0.5, 0.62], [x + 0.5, 0.62], [x + 0.5, SKIRT], [x - 0.5, SKIRT]], s * 1.635, s * 1.665, { bevel: 0.006, band: 0.012 })),
    rod([2.4, SKIRT - 0.03, s * 1.6], [-2.85, SKIRT - 0.03, s * 1.6], 0.022, 5),
  ]);
  bin.both('steel', (s) => [2.0, 0.4, -1.2, -2.6].map((x) => box(x, SKIRT - 0.05, s * 1.5, 0.04, 0.03, 0.22, { bevel: 0 })));
  return bin.piece();
}

const LOW = [[0.9, 0.62], [0.15, 0.9], [-0.95, 0.78], [-1.1, 0.5], [-1.1, -0.5], [-0.95, -0.78], [0.15, -0.9], [0.9, -0.62]] as const;
const HIGH = [[0.82, 0.55], [0.13, 0.78], [-0.9, 0.68], [-1.02, 0.45], [-1.02, -0.45], [-0.9, -0.68], [0.13, -0.78], [0.82, -0.55]] as const;
const TOP = 2.44;
/** The skirts of the turret: a horseshoe of thin plates, open at the front. Right half from the front to the middle of the back. */
const APRON = [[0.2, 1.3], [-0.85, 1.28], [-1.48, 0.9], [-1.66, 0]] as const;

function turret(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 18 : 12;
  bin.add('paint', slab(LOW, ROOF + 0.03, TOP, { bevel: 0.045, band: 0.045, grid: 0.55 }, HIGH));
  bin.add('paint', lathe([[0.86, ROOF], [0.86, ROOF + 0.06, 0.6], [0.8, ROOF + 0.07]], seg, 'y'));
  cupola(bin, -0.64, 0, TOP, 2.68, 0.36, seg, full ? 5 : 4);
  for (const z of [-0.42, 0.42]) hatch(bin, 0.0, TOP, z, 0.2, seg);
  bin.add('paint', lathe([[0.16, TOP], [0.14, TOP + 0.06, 1], [0, TOP + 0.07]], 10, 'y', [0.45, 0, 0]));
  for (const s of [1, -1])
    for (let i = 0; i + 1 < APRON.length; i++) {
      const [x0, z0] = APRON[i]!, [x1, z1] = APRON[i + 1]!, long = Math.hypot(x1 - x0, z1 - z0);
      const turn = -Math.atan2(s * (z1 - z0), x1 - x0);
      bin.add('paint', box(0, 0, 0, long - 0.02, 0.62, 0.028, { bevel: 0.006, band: 0.012 }).rotateY(turn).translate((x0 + x1) / 2, 2.06, s * (z0 + z1) / 2));
    }
  bin.both('steel', (s) => [-0.6, 0].map((x) => box(x, 2.3, s * 1.05, 0.04, 0.03, 0.46, { bevel: 0 })));
  const wall = [[-0.82, 1.75, 1.297], [0.18, 1.75, 1.315], [-0.82, 2.37, 1.297], [0.18, 2.37, 1.315]] as const;
  onWall(bin, 0, wall, 0.3, 0.5, 0.36);
  onWall(bin, 1, wall, 0.74, 0.5, 0.26);
  return bin.piece();
}

function gun(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 8;
  bin.add('paint', wedge([[0.84, 1.8, 0.55], [1.08, 1.85, 0.5], [1.12, 2.26, 0.5], [0.84, 2.32, 0.55]], { bevel: 0.05, band: 0.03 }));
  bin.add('paint', lathe([[0.2, 1.05], [0.19, 1.45, 1], [0.13, 1.5]], seg, 'x', [0, GUN, 0]));
  barrel(bin, GUN, 1.4, 4.06, 0.105, 0.072, seg, 1);
  return bin.piece();
}

export function panzer4(detail: number): Model {
  const full = detail >= 1;
  const road = AXLES.map((x) => around(x, AXLE, ROAD));
  return {
    hull: hull(full), turret: turret(full), gun: gun(full), turretAt: AT,
    wheels: runningGear({
      trackAt: TRACK,
      road: { r: ROAD, at: AXLES.map((x) => [x, AXLE] as const), wide: 0.19, z: 0.04, face: [[0.16, 0.025], [0.09, 0.05], [0, 0.01]], bolts: 4, segments: 10 },
      sprocket: { ...SPROCKET, teeth: 20, wide: 0.3 },
      idler: { ...IDLER, spokes: 8 },
      rollers: ROLLER,
    }, full),
    link: linkPlain(0.13, 0.4, 1, 1), pitch: 0.13, trackAt: TRACK,
    way: trackWay([around(IDLER.x, IDLER.y, IDLER.r), ...[...ROLLER.x].reverse().map((x) => around(x, ROLLER.y, ROLLER.r)), around(SPROCKET.x, SPROCKET.y, SPROCKET.r), ...road], 5, 0.018),
    muzzle: 4.06, muzzleY: GUN, deck: [-2.7, -1.45, 0.98],
    facts: { name: 'Panzer IV Ausf. H', year: 1943, country: 'Germany', length: 5.92, width: 3.33, height: 2.68, tons: 25, gun: '7.5 cm KwK 40 L/48' },
  };
}
