/**
 * T-34/76 model 1942 with the hexagonal turret.
 *
 * Metres. Hull 5.92 long, 3.0 wide, 2.45 to the turret roof, 0.40 clearance; with the gun 5.96: the F-34 hardly sticks out
 *   (ru.wikipedia.org/wiki/Т-34; onwar.com/wwii/tanks/ussr/su044t3476m42.html).
 * Track centres 2.45, cast track 500 mm with 172 mm pitch and 72 links, 3.84 on the ground
 *   (T-34 manual, valka.cz/attachments/78/T-34-manual.pdf). Road wheels 830 mm (panzernet.net/.../tanky/t34.php).
 * Armour 60 degrees from upright in front, about 40 at the flanks. Gun 76.2 mm F-34, about 41.5 calibres = 3.16.
 * Not found in a source and taken from the look of drawings: height of the gun (1.90), sizes of sprocket (about 0.63) and
 * idler (0.50), place of the turret and its plan.
 */
import { Bin, box, decal, lathe, pipe, prism, rod, slab, solid, v, wedge } from './shape-kit';
import type { V3 } from './shape-kit';
import { disc, linkT34, pair, spareLink, trackWay } from './shape-track';
import type { Wheel } from './shape-track';
import type { Model } from './shape-model';
import type { Piece } from './kit';

const TRACK = 1.225, ROAD = 0.415, AXLE = 0.49, GUN = 1.9, AT = 0.36;
const AXLES = [1.82, 0.9, -0.13, -1.05, -1.97] as const;
const SPROCKET = { x: -2.64, y: 0.73, r: 0.3 }, IDLER = { x: 2.55, y: 0.67, r: 0.25 };
/** Half width of the upper hull at height y: the flanks lean 40 degrees */
const flank = (y: number): number => 1.36 - (y - 1.08) * 0.84;
/** The upper front plate, 60 degrees from upright: height at x, and its normal */
const glacis = (x: number): number => 1.06 + (2.92 - x) * 0.557;
const SLOPE = -Math.atan(0.557), REAR = Math.atan(0.976);

function hull(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 10 : 7;
  const side = (x: number, y: number) => [x, y, flank(y)] as const;
  bin.add('paint',
    wedge([side(2.92, 1.06), side(1.93, 1.61), side(-2.55, 1.61), side(-2.96, 1.21), side(-2.86, 1.08)], { bevel: 0.035, band: 0.045, grid: 0.7 }),
    prism([[2.92, 1.06], [2.38, 0.42], [-2.5, 0.4], [-2.88, 0.75], [-2.96, 1.2], [-2.86, 1.1]], -0.75, 0.75, { bevel: 0.03, band: 0.03 }),
    // The nose where the two front plates are welded, and its towing hooks
    rod([2.915, 1.055, -1.36], [2.915, 1.055, 1.36], 0.045, 8),
  );
  bin.both('paint', (s) => [box(2.93, 0.92, s * 0.55, 0.14, 0.2, 0.07), box(-2.93, 0.83, s * 0.55, 0.14, 0.14, 0.09)]);
  bin.both('steel', (s) => pipe([[2.98, 0.92, s * 0.6], [3.02, 0.8, s * 0.6], [2.98, 0.8, s * 0.5]], 0.02, 4));
  // Fenders over the whole track, rounded down at both ends
  bin.both('paint', (s) => [
    box(-0.1, 1.085, s * 1.29, 5.3, 0.025, 0.44, { bevel: 0.008, band: 0.015 }),
    ...[[2.55, 1.097, 2.82, 1.04], [2.82, 1.04, 2.96, 0.9], [-2.75, 1.097, -2.96, 0.93]].map(([x0, y0, x1, y1]) => plate([x0!, y0!], [x1!, y1!], s * 1.07, s * 1.51)),
    ...[1.5, 0.4, -0.7, -1.8].map((x) => box(x, 1.12, s * 1.39, 0.04, 0.045, 0.2, { bevel: 0 })),
  ]);
  // Driver's hatch with its two periscopes, on the left
  const onFront = (g: ReturnType<typeof box>, x: number, z: number) => g.rotateZ(SLOPE).translate(x, glacis(x), z);
  bin.add('paint',
    onFront(box(0, 0.035, 0, 0.62, 0.07, 0.6, { bevel: 0.025, band: 0.025 }), 2.42, -0.4),
    onFront(box(0, 0.085, 0, 0.14, 0.07, 0.16, { bevel: 0.02 }), 2.3, -0.53),
    onFront(box(0, 0.085, 0, 0.14, 0.07, 0.16, { bevel: 0.02 }), 2.3, -0.27),
    onFront(box(0, 0.09, 0, 0.07, 0.05, 0.34), 2.62, -0.4),
  );
  bin.add('dark', onFront(box(0.073, 0.092, 0, 0.012, 0.035, 0.11, { bevel: 0 }), 2.3, -0.53), onFront(box(0.073, 0.092, 0, 0.012, 0.035, 0.11, { bevel: 0 }), 2.3, -0.27));
  // Hull machine gun in its ball, on the right
  bin.add('paint', onFront(lathe([[0.2, -0.02], [0.18, 0.05, 1], [0.11, 0.12], [0.06, 0.15, 0.5], [0, 0.155]], seg, 'y'), 2.4, 0.5));
  bin.add('steel', rod([2.46, 1.42, 0.5], [2.8, 1.42, 0.5], 0.025, 6), rod([2.44, 1.42, 0.5], [2.6, 1.42, 0.5], 0.05, 8));
  // Lamp and horn on the left flank
  bin.add('paint', lathe([[0, 1.9, 0], [0.07, 1.93], [0.1, 2.02], [0.1, 2.08, 1], [0.08, 2.085]], seg, 'x', [0, 1.52, -1.14]), rod([2.0, 1.36, -1.06], [2.0, 1.48, -1.14], 0.025, 5));
  bin.add('steel', lathe([[0.08, 2.083], [0, 2.09]], seg, 'x', [0, 1.52, -1.14]), lathe([[0.06, 0], [0.07, 0.07, 1], [0, 0.08]], 8, 'x', [1.78, 1.5, -1.12]));

  // Hand rails along both flanks
  bin.both('steel', (s) => [[1.45, 0.45], [0.05, -0.95]].flatMap(([a, b]) => {
    const z = s * (flank(1.45) + 0.09), in0 = s * (flank(1.45) - 0.02);
    return [pipe([[a!, 1.45, in0], [a! - 0.05, 1.45, z], [b! + 0.05, 1.45, z], [b!, 1.45, in0]], 0.018, 5)];
  }));
  // Round fuel drums on their brackets: two on the right, one on the left
  for (const [x, s] of [[-1.55, 1], [-2.4, 1], [-2.0, -1]] as const) {
    const y = 1.43, z = s * (flank(y) + 0.2);
    bin.add('paint', lathe([[0, -0.39], [0.17, -0.39, 1], [0.205, -0.36, 1], [0.205, 0.36, 1], [0.17, 0.39, 1], [0, 0.39]], 10, 'x', [x, y, z]));
    for (const dx of [-0.18, 0.18])
      bin.add('steel', lathe([[0.205, -0.025], [0.222, 0, 0.7], [0.205, 0.025]], 10, 'x', [x + dx, y, z]), box(x + dx, 1.22, s * (flank(y) + 0.08), 0.05, 0.03, 0.3, { bevel: 0 }));
    bin.add('steel', lathe([[0.04, 0], [0.04, 0.035, 1], [0, 0.04]], 7, 'x', [x + 0.39, y + 0.1, z]));
  }
  // Saw box on the right fender, tool boxes on the left one, the two-man saw and a shovel
  bin.add('paint', box(0.6, 1.23, 1.36, 1.55, 0.21, 0.24, { bevel: 0.02, band: 0.02 }), box(0.15, 1.21, -1.36, 0.62, 0.18, 0.26, { bevel: 0.02, band: 0.02 }),
    box(1.45, 1.19, -1.36, 0.42, 0.14, 0.26, { bevel: 0.02, band: 0.02 }));
  bin.add('steel', ...[0.25, 0.95].map((x) => box(x, 1.335, 1.36, 0.05, 0.012, 0.25, { bevel: 0 })), box(1.75, 1.12, 1.36, 0.22, 0.025, 0.18));
  bin.add('wood', rod([0.9, 1.12, 1.44], [1.65, 1.12, 1.36], 0.022, 5), rod([-1.0, 1.12, -1.42], [-0.3, 1.12, -1.42], 0.024, 5));
  // Spare track links on the fenders and tow cables
  for (const [x, s] of [[2.3, -1], [2.1, -1], [2.25, 1]] as const) spareLink(bin, 0.16, 0.4, (g) => g.translate(x, 1.12, s * 1.3));
  bin.both('steel', (s) => pipe([[1.9, 1.62, s * 0.62], [1.55, 1.63, s * 0.8], [0.6, 1.3, s * (flank(1.3) + 0.03)], [-0.9, 1.29, s * (flank(1.29) + 0.03)], [-1.15, 1.45, s * (flank(1.45) + 0.02)]], 0.022, 5));

  // Engine deck: raised cover in the middle, grilles with louvres at both sides and across the back
  bin.add('paint', box(-1.55, 1.66, 0, 1.0, 0.11, 0.7, { bevel: 0.035, band: 0.03 }), box(-0.9, 1.625, 0, 0.22, 0.05, 1.5, { bevel: 0.015 }),
    ...[-1.3, -1.8].map((x) => lathe([[0.1, 1.71], [0.09, 1.735, 1], [0, 1.74]], seg, 'y', [x, 0, 0])));
  bin.both('dark', (s) => box(-1.55, 1.615, s * 0.63, 1.0, 0.012, 0.4, { bevel: 0 }));
  bin.add('dark', box(-2.3, 1.615, 0, 0.36, 0.012, 1.4, { bevel: 0 }));
  for (let i = 0; i < (full ? 8 : 4); i++) bin.both('paint', (s) => box(-1.12 - i * (full ? 0.123 : 0.27), 1.63, s * 0.63, 0.045, 0.03, 0.42, { bevel: 0 }));
  for (let i = 0; i < 4; i++) bin.add('paint', box(-2.16 - i * 0.095, 1.63, 0, 0.03, 0.03, 1.42, { bevel: 0 }));
  // Rear plate: round hatch to the gearbox with its hinges and bolts, the two armoured exhausts
  const onRear = (g: ReturnType<typeof box>) => g.rotateZ(REAR).translate(-2.755, 1.41, 0);
  bin.add('paint', onRear(lathe([[0.3, -0.01], [0.3, 0.035, 1], [0.25, 0.05, 0.6], [0, 0.055]], seg + 2, 'y')));
  for (let i = 0; i < 10; i++) bin.add('paint', onRear(box(Math.cos(i * 0.628) * 0.33, 0.012, Math.sin(i * 0.628) * 0.33, 0.035, 0.03, 0.035, { bevel: 0, wear: 1.8 })));
  bin.both('paint', (s) => [
    onRear(box(0.22, 0.04, s * 0.24, 0.12, 0.04, 0.05)),
    lathe([[0.19, -2.8], [0.175, -2.9, 0.7], [0.13, -2.95, 1], [0.08, -2.96, 0.3]], seg, 'x', [0, 1.34, s * 0.57]),
  ]);
  bin.both('steel', (s) => rod([-2.78, 1.33, s * 0.57], [-3.0, 1.22, s * 0.57], 0.07, 8));
  bin.both('dark', (s) => lathe([[0.05, 0], [0, 0.005]], 8, 'x', [-3.012, 1.214, s * 0.57]));
  return bin.piece();
}
/** A thin sheet from one side view point to another */
function plate(a: readonly [number, number], b: readonly [number, number], z0: number, z1: number) {
  const t = 0.022;
  return solid([
    [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]],
    [[a[0], a[1] - t, z0], [b[0], b[1] - t, z0], [b[0], b[1] - t, z1], [a[0], a[1] - t, z1]],
    ...[z0, z1].map((z) => [[a[0], a[1], z], [b[0], b[1], z], [b[0], b[1] - t, z], [a[0], a[1] - t, z]] as V3[]),
    ...[a, b].map((p) => [[p[0], p[1], z0], [p[0], p[1], z1], [p[0], p[1] - t, z1], [p[0], p[1] - t, z0]] as V3[]),
  ], { bevel: 0 });
}

// ---- turret: six walls that lean inwards, seen from above [x, z]

const LOW = [[1.0, -0.43], [1.0, 0.43], [0.18, 0.86], [-1.0, 0.6], [-1.0, -0.6], [0.18, -0.86]] as const;
const HIGH = [[0.72, -0.36], [0.72, 0.36], [0.08, 0.66], [-0.86, 0.47], [-0.86, -0.47], [0.08, -0.66]] as const;
const FLOOR = 1.66, ROOF = 2.36;

function turret(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 10 : 7;
  bin.add('paint', slab(LOW, FLOOR, ROOF, { bevel: 0.05, band: 0.045, grid: 0.6 }, HIGH));
  bin.add('paint', lathe([[0.72, 1.6], [0.72, 1.67, 0.6], [0.66, 1.68]], seg * 2, 'y'));
  // Two round hatches side by side, periscopes and ventilator
  bin.both('paint', (s) => [
    lathe([[0.27, ROOF], [0.27, ROOF + 0.055, 1], [0.23, ROOF + 0.085, 0.8], [0.1, ROOF + 0.095], [0, ROOF + 0.09]], seg + 2, 'y', [-0.2, 0, s * 0.31]),
    box(-0.5, ROOF + 0.035, s * 0.31, 0.08, 0.06, 0.14),
    box(0.3, ROOF + 0.05, s * 0.34, 0.17, 0.1, 0.13, { bevel: 0.025 }),
    box(0.27, ROOF + 0.105, s * 0.34, 0.09, 0.02, 0.09),
  ]);
  bin.both('dark', (s) => box(0.39, ROOF + 0.06, s * 0.34, 0.012, 0.035, 0.085, { bevel: 0 }));
  bin.add('paint', lathe([[0.15, ROOF], [0.14, ROOF + 0.05, 1], [0.09, ROOF + 0.075, 0.5], [0, ROOF + 0.08]], seg, 'y', [-0.68, 0, 0]));
  bin.both('steel', (s) => [
    pipe([[-0.2, ROOF + 0.09, s * 0.14], [-0.2, ROOF + 0.13, s * 0.11], [-0.2, ROOF + 0.13, s * 0.05], [-0.2, ROOF + 0.09, s * 0.02]], 0.012, 4),
    // Rails for the riders along the rear walls
    pipe([[0.05, 1.8, s * 0.8], [0.02, 1.8, s * 0.9], [-0.8, 1.8, s * 0.74], [-0.81, 1.8, s * 0.64]], 0.017, 4),
    // Pistol port plug and lifting lug
    lathe([[0.07, 0], [0.06, 0.04, 1], [0, 0.045]], 8, 'z').scale(1, 1, s).translate(-0.82, 2.16, s * 0.54),
    box(0.45, ROOF + 0.02, s * 0.4, 0.14, 0.05, 0.04),
  ]);
  bin.add('steel', rod([-1.02, 2.0, 0.2], [-1.07, 2.0, 0.2], 0.05, 8));
  // Number on the long rear wall, star on the front one
  for (const s of [1, -1]) {
    const sheet = (a: number, b: number, from: number, to: number, half: 0 | 1) => {
      const at = (i: number, high: boolean): [number, number, number] => {
        const p = (high ? HIGH : LOW)[i]!;
        return [p[0], high ? ROOF : FLOOR, p[1]];
      };
      const b0 = v(...at(a, false)), b1 = v(...at(b, false)), t0 = v(...at(a, true)), t1 = v(...at(b, true));
      const n = b1.clone().sub(b0).cross(t0.clone().sub(b0)).normalize();
      if (n.z * s < 0) n.negate();
      bin.add('decal', decal(half, (u, w) => {
        const k = from + u * (to - from), high = 0.14 + w * 0.68;
        return b0.clone().lerp(b1, k).lerp(t0.clone().lerp(t1, k), high);
      }, n));
    };
    // a to b runs towards the right of whoever looks at that wall
    if (s > 0) {
      sheet(3, 2, 0.3, 0.73, 0);
      sheet(2, 1, 0.14, 0.82, 1);
    } else {
      sheet(5, 4, 0.27, 0.7, 0);
      sheet(0, 5, 0.18, 0.86, 1);
    }
  }
  return bin.piece();
}

function gun(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 8;
  // The curved shield of the F-34, round in the side view
  const side: [number, number, number][] = [[0.82, GUN - 0.23, 0.35], [1.04, GUN - 0.2, 0.33], [1.18, GUN - 0.1, 0.27], [1.22, GUN, 0.25], [1.18, GUN + 0.11, 0.27], [1.04, GUN + 0.21, 0.32], [0.8, GUN + 0.26, 0.34]];
  bin.add('paint', wedge(side, { bevel: 0.04, band: 0.02 }));
  bin.add('paint', lathe([[0.16, 1.14], [0.15, 1.27, 0.5], [0.125, 1.45, 1], [0.09, 1.47]], seg, 'x', [0, GUN, 0]));
  bin.add('paint', lathe([[0.088, 1.45], [0.062, 2.5], [0.07, 2.52, 1], [0.07, 2.615, 1], [0.04, 2.62, 0.6]], seg, 'x', [0, GUN, 0]));
  bin.add('dark', lathe([[0.04, 2.619], [0, 2.57]], seg, 'x', [0, GUN, 0]), lathe([[0.03, 1.19], [0, 1.195]], 8, 'x', [0, GUN, 0.2]));
  return bin.piece();
}

function wheels(full: boolean): Wheel[] {
  const seg = full ? 12 : 9;
  const road = () => {
    const bin = new Bin();
    // Two discs with the guide horns running between them; stamped with a raised ring and bolts
    disc(bin, ROAD, 0.12, 0.13, 0.065, [[0.33, 0.02], [0.3, 0.055], [0.19, 0.05], [0.17, 0.02], [0, 0.015]], seg, full ? 6 : 0, 0.6);
    bin.add('rubber', lathe([[0.3, -0.18], [ROAD, -0.16], [ROAD, -0.07], [0.33, -0.05]], 9, 'z'));
    return bin.piece();
  };
  const idler = () => {
    const bin = new Bin();
    disc(bin, IDLER.r, 0.12, 0.12, 0.03, [[0.21, 0.05], [0.08, 0.03], [0, 0.01]], seg, full ? 5 : 0, 0.55);
    return bin.piece();
  };
  // Two discs with rollers between them that catch the horns
  const sprocket = () => {
    const bin = new Bin();
    for (const z of [0.11, -0.11])
      bin.add('paint', lathe([[0.3, z - 0.035], [0.32, z, 1], [0.29, z + 0.035, 0.6], [0.2, z + 0.01, 0.2, 0.7], [0.08, z + 0.06, 1], [0, z + 0.07]], z > 0 ? seg : 9, 'z'));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      bin.add('steel', rod([Math.cos(a) * 0.245, Math.sin(a) * 0.245, -0.11], [Math.cos(a) * 0.245, Math.sin(a) * 0.245, 0.165], 0.04, 5));
    }
    return bin.piece();
  };
  return [
    ...pair(road, ROAD, AXLES.map((x) => [x, AXLE] as const), TRACK),
    ...pair(sprocket, SPROCKET.r, [[SPROCKET.x, SPROCKET.y]], TRACK),
    ...pair(idler, IDLER.r, [[IDLER.x, IDLER.y]], TRACK),
  ];
}

export function t34(detail: number): Model {
  const full = detail >= 1;
  const round = (w: { x: number; y: number; r: number }) => ({ x: w.x, y: w.y, r: w.r + 0.025 });
  const road = AXLES.map((x) => round({ x, y: AXLE, r: ROAD }));
  return {
    hull: hull(full), turret: turret(full), gun: gun(full), turretAt: AT,
    wheels: wheels(full), link: linkT34(), pitch: 0.172, trackAt: TRACK,
    // No return rollers: the upper run lies on the road wheels
    way: trackWay([round(SPROCKET), ...[...road].reverse(), round(IDLER), ...road], 6, 0.028),
    muzzle: 2.62, muzzleY: GUN,
    facts: { name: 'T-34/76 model 1942', year: 1942, country: 'USSR', length: 5.92, width: 3.0, height: 2.45, tons: 28.5, gun: '76.2 mm F-34 L/41.5' },
  };
}
