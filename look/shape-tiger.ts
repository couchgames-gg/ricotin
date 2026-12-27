/**
 * Panzerkampfwagen VI Tiger Ausf. E, middle production of summer 1943: the new cast cupola, rubber tyred road wheels, one head
 * lamp, still with the Feifel air filters (given up that autumn).
 *
 * Metres. Hull 6.316 long, 8.45 with the gun forward, 3.56 over the combat tracks, 3.0 high, 0.47 clearance
 *   (en.wikipedia.org/wiki/Tiger_I); 3.71 over the side fenders. Track 725 mm with 130 mm pitch and 96 links, road wheels
 *   800 mm, sprocket with 20 teeth, idler 700 mm (alanhamby.com/suspension.shtml, panzerbasics.com/.../driving.htm).
 * Track centres 2.82, line of fire 2.195, hull roof 1.78, turret ring about 1.85, 3.6 on the ground (usual drawing figures).
 * Gun 8.8 cm KwK 36 L/56 = 4.93 (en.wikipedia.org/wiki/8.8_cm_KwK_36).
 */
import { Bin, box, decal, lathe, pipe, prism, rod, skin, solid, v } from './shape-kit';
import type { V3 } from './shape-kit';
import { disc, linkTiger, pair, spareLink, teeth, trackWay } from './shape-track';
import type { Wheel } from './shape-track';
import type { Model } from './shape-model';
import type { Piece } from './kit';

const TRACK = 1.415, ROAD = 0.4, AXLE = 0.47, GUN = 2.195, AT = 0.15, SIDE = 1.575, ROOF = 1.78;
const AXLES = Array.from({ length: 8 }, (_, i) => 1.74 - i * 0.51);
const SPROCKET = { x: 2.42, y: 0.79, r: 0.414 }, IDLER = { x: -2.4, y: 0.62, r: 0.35 };

function hull(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 10 : 7;
  bin.add('paint',
    // Superstructure out over the tracks, its driver plate nearly upright
    prism([[2.34, 1.27], [2.26, ROOF], [-2.93, ROOF], [-2.96, 1.27]], -SIDE, SIDE, { bevel: 0.035, band: 0.05, grid: 0.75 }),
    prism([[2.3, 0.47], [-2.7, 0.47], [-2.96, 0.7], [-2.95, 1.3], [2.3, 1.3]], -1.03, 1.03, { bevel: 0.025 }),
    // Nose: lower plate, then the almost flat plate up to the driver
    prism([[2.3, 0.47], [2.74, 0.47], [3.08, 1.02], [3.02, 1.17], [2.3, 1.2]], -1.03, 1.03, { bevel: 0.035, band: 0.04 }),
    prism([[2.3, 1.19], [3.03, 1.17], [2.35, 1.33], [2.3, 1.33]], -1.03, 1.03, { bevel: 0.015, band: 0.02 }),
  );
  // The side plates reach forward as towing eyes, with their shackles
  bin.both('paint', (s) => prism([[2.55, 0.72], [3.03, 0.86], [3.12, 1.0], [3.07, 1.14], [2.55, 1.3]], s * 0.96, s * 1.045, { bevel: 0.016, band: 0.012 }));
  bin.both('steel', (s) => [
    rod([3.04, 1.0, s * 0.93], [3.04, 1.0, s * 1.09], 0.035, 8),
    pipe([[3.04, 1.02, s * 0.945], [3.13, 1.0, s * 0.95], [3.158, 0.88, s * 1.0], [3.13, 1.0, s * 1.065], [3.04, 1.02, s * 1.06]], 0.024, 5),
  ]);
  // Side fenders in four lengths, mud flaps in front and behind
  bin.both('paint', (s) => [
    ...[-2.07, -0.74, 0.59, 1.92].map((x) => box(x, 1.285, s * 1.72, 1.31, 0.022, 0.27, { bevel: 0, wear: 1.6 })),
    flap([2.55, 1.296], [2.95, 1.27], s * 1.05, s * 1.855),
    flap([2.95, 1.27], [3.14, 1.08], s * 1.05, s * 1.855),
    flap([-2.73, 1.296], [-3.06, 1.16], s * 1.05, s * 1.855),
    ...[-2.7, -1.4, -0.07, 1.26, 2.56].map((x) => box(x, 1.25, s * 1.61, 0.05, 0.06, 0.09, { bevel: 0 })),
  ]);

  // Driver's visor on the left, the machine gun ball on the right
  bin.add('paint', box(2.34, 1.57, -0.55, 0.09, 0.2, 0.5, { bevel: 0.03, band: 0.02 }), box(2.34, 1.7, -0.55, 0.07, 0.05, 0.58),
    lathe([[0.21, 2.26], [0.21, 2.34, 1], [0.16, 2.39, 0.8], [0.09, 2.44], [0.05, 2.45, 0.6], [0, 2.45]], seg + 2, 'x', [0, 1.53, 0.55]));
  bin.add('dark', box(2.389, 1.57, -0.55, 0.012, 0.035, 0.34, { bevel: 0 }));
  bin.add('steel', rod([2.4, 1.53, 0.55], [2.72, 1.53, 0.55], 0.022, 6), rod([2.4, 1.53, 0.55], [2.55, 1.53, 0.55], 0.042, 8));
  if (full) for (let i = 0; i < 9; i++) bin.both('paint', (s) => box(2.325 - i * 0.0012, 1.71, s * (0.12 + i * 0.17), 0.035, 0.035, 0.035, { bevel: 0, wear: 1.8 }));
  // The two hatches of the front crew with periscopes, the head lamp between them
  bin.both('paint', (s) => [
    lathe([[0.29, ROOF], [0.29, ROOF + 0.045, 1], [0.24, ROOF + 0.065, 0.6], [0, ROOF + 0.07]], seg + 2, 'y', [1.72, 0, s * 0.68]),
    box(1.42, ROOF + 0.03, s * 0.68, 0.1, 0.045, 0.26),
    box(2.03, ROOF + 0.04, s * 0.68, 0.1, 0.07, 0.17, { bevel: 0.02 }),
    lathe([[0.08, ROOF + 0.065], [0.075, ROOF + 0.1, 1], [0, ROOF + 0.11]], 8, 'y', [1.66, 0, s * 0.68]),
  ]);
  bin.add('paint', lathe([[0, 2.03, 0], [0.07, 2.06], [0.1, 2.15], [0.1, 2.19, 1], [0.08, 2.195]], seg, 'x', [0, ROOF + 0.12, 0]), box(2.1, ROOF + 0.025, 0, 0.07, 0.06, 0.07));
  bin.add('dark', lathe([[0.08, 2.193], [0, 2.2]], seg, 'x', [0, ROOF + 0.12, 0]));

  // Engine deck: hatch, two pairs of radiator grilles with their fans, fuel caps
  bin.add('paint', box(-2.08, ROOF + 0.025, 0, 1.2, 0.05, 1.0, { bevel: 0.018, band: 0.025 }), box(-2.5, ROOF + 0.07, 0, 0.3, 0.06, 0.34, { bevel: 0.02 }),
    lathe([[0.17, ROOF + 0.05], [0.16, ROOF + 0.09, 1], [0.08, ROOF + 0.11, 0.5], [0, ROOF + 0.11]], seg + 2, 'y', [-1.9, 0, 0]));
  bin.both('dark', (s) => [-1.72, -2.47].map((x) => box(x, ROOF + 0.006, s * 1.09, 0.64, 0.012, 0.76, { bevel: 0 })));
  bin.both('paint', (s) => [-1.72, -2.47].flatMap((x) => [
    ...[-0.34, 0.34].flatMap((d) => [box(x + d, ROOF + 0.02, s * 1.09, 0.05, 0.04, 0.82, { bevel: 0 }), box(x, ROOF + 0.02, s * (1.09 + d * 1.18), 0.66, 0.04, 0.05, { bevel: 0 })]),
    ...Array.from({ length: full ? 5 : 3 }, (_, i) => box(x - 0.24 + i * (full ? 0.12 : 0.24), ROOF + 0.02, s * 1.09, 0.035, 0.025, 0.76, { bevel: 0 })),
  ]));
  bin.both('paint', (s) => lathe([[0.09, ROOF], [0.085, ROOF + 0.045, 1], [0, ROOF + 0.05]], seg, 'y', [-1.35, 0, s * 0.62]));

  // Rear plate: two tall exhausts inside their sheet metal shrouds
  for (const z of [-0.46, 0.46]) {
    bin.add('steel', rod([-3.02, 1.02, z], [-3.02, 1.99, z], 0.095, 10), rod([-2.95, 1.05, z], [-3.02, 1.05, z], 0.14, 10));
    bin.add('paint', lathe([[0.138, 1.18, 1], [0.146, 1.2], [0.146, 1.82], [0.138, 1.85, 1]], seg, 'y', [-3.012, 0, z], Math.PI / 2, Math.PI));
    bin.add('dark', lathe([[0.075, 1.992], [0, 1.99]], 10, 'y', [-3.02, 0, z]));
  }
  // Feifel filters at the corners and their pipes to the engine deck
  bin.both('paint', (s) => [-0.0, 0.32].map((d) => lathe([[0, 1.15], [0.1, 1.15, 1], [0.135, 1.19, 1], [0.14, 1.66, 0.8], [0.1, 1.72, 1], [0, 1.73]], 8, 'y', [-3.015, 0, s * (1.01 + d)])));
  bin.both('steel', (s) => [
    pipe([[-3.015, 1.71, s * 1.01], [-3.0, 1.86, s * 1.0], [-2.85, 1.87, s * 0.85], [-2.55, 1.84, s * 0.5], [-2.35, 1.82, s * 0.42]], 0.055, 7),
    pipe([[-3.015, 1.72, s * 1.33], [-3.0, 1.82, s * 1.3], [-3.0, 1.82, s * 1.05]], 0.045, 6),
    box(-2.975, 1.42, s * 1.17, 0.04, 0.05, 0.62, { bevel: 0 }),
    pipe([[-2.96, 0.9, s * 0.72], [-3.09, 0.84, s * 0.75], [-3.09, 0.84, s * 0.85], [-2.96, 0.9, s * 0.88]], 0.022, 5),
  ]);
  // Jack across the rear
  bin.add('steel', rod([-3.04, 0.82, -0.42], [-3.04, 0.82, 0.42], 0.075, 8), box(-3.02, 0.82, 0.5, 0.11, 0.17, 0.1), box(-3.02, 0.72, -0.3, 0.09, 0.06, 0.18));

  // Tow cables along both edges of the roof, their eyes in front
  bin.both('steel', (s) => [
    pipe([[2.13, ROOF + 0.04, s * 1.36], [1.8, ROOF + 0.035, s * 1.45], [0.6, ROOF + 0.035, s * 1.48], [-0.6, ROOF + 0.035, s * 1.38], [-1.1, ROOF + 0.035, s * 1.48], [-1.3, ROOF + 0.035, s * 1.4]], 0.025, 5),
    pipe([[2.13, ROOF + 0.04, s * 1.36], [2.18, ROOF + 0.04, s * 1.29], [2.1, ROOF + 0.04, s * 1.25], [2.04, ROOF + 0.04, s * 1.34], [2.13, ROOF + 0.04, s * 1.36]], 0.02, 4),
  ]);
  // Pioneer tools
  bin.add('wood', rod([2.4, 1.36, -0.45], [2.4, 1.36, 0.45], 0.024, 5), rod([-0.9, ROOF + 0.035, 1.3], [0.4, ROOF + 0.035, 1.3], 0.025, 5),
    rod([-1.0, ROOF + 0.035, -1.3], [0.1, ROOF + 0.035, -1.3], 0.025, 5), rod([0.5, ROOF + 0.035, 1.34], [1.4, ROOF + 0.035, 1.34], 0.022, 5));
  bin.add('steel', box(2.4, 1.36, 0.56, 0.2, 0.025, 0.2), box(0.45, ROOF + 0.05, 1.3, 0.09, 0.09, 0.22), box(-1.02, ROOF + 0.035, -1.3, 0.09, 0.05, 0.22),
    box(1.45, ROOF + 0.035, 1.34, 0.24, 0.025, 0.17), rod([-1.0, ROOF + 0.05, -1.14], [0.7, ROOF + 0.05, -1.14], 0.05, 7));

  // The cross on both flanks
  for (const s of [1, -1]) {
    const size = 0.46;
    bin.add('decal', decal(1, (u, t) => v(-0.15 + s * (u - 0.5) * size, 1.525 + (t - 0.5) * size, s * SIDE), v(0, 0, s)));
  }
  return bin.piece();
}
/** A thin sheet from one side view point to another */
function flap(a: readonly [number, number], b: readonly [number, number], z0: number, z1: number) {
  const t = 0.022;
  return solid([
    [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]],
    [[a[0], a[1] - t, z0], [b[0], b[1] - t, z0], [b[0], b[1] - t, z1], [a[0], a[1] - t, z1]],
    ...[z0, z1].map((z) => [[a[0], a[1], z], [b[0], b[1], z], [b[0], b[1] - t, z], [a[0], a[1] - t, z]] as V3[]),
    ...[a, b].map((p) => [[p[0], p[1], z0], [p[0], p[1], z1], [p[0], p[1] - t, z1], [p[0], p[1] - t, z0]] as V3[]),
  ], { bevel: 0 });
}

// ---- turret: the horseshoe, one plate bent around the back

const MIDDLE = -0.34, RADIUS = 1.05;
/** Right half of the outline seen from above, from the front plate to the middle of the back */
function half(full: boolean): [number, number][] {
  const steps = full ? 12 : 6;
  return [[0.98, 0.84], [0.72, 0.96], [0.3, 1.04], ...Array.from({ length: steps }, (_, i): [number, number] => {
    const t = Math.PI / 2 + (i / steps) * (Math.PI / 2);
    return [MIDDLE + Math.cos(t) * RADIUS, Math.sin(t) * RADIUS];
  })];
}
/** z of the wall beside x */
function wall(x: number): number {
  if (x < MIDDLE) return Math.sqrt(Math.max(0, RADIUS ** 2 - (x - MIDDLE) ** 2));
  const points = half(true).slice(0, 4).reverse();
  const i = points.findIndex((p) => p[0] >= x), b = points[i < 0 ? points.length - 1 : Math.max(1, i)]!, a = points[points.indexOf(b) - 1]!;
  return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
}

function turret(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 10 : 7;
  const right = half(full);
  const plan: [number, number][] = [...right, [MIDDLE - RADIUS, 0], ...right.map(([x, z]): [number, number] => [x, -z]).reverse()];
  const ring = (y: number, k: number): V3[] => plan.map(([x, z]) => [x * k, y, z * k]);
  bin.add('paint', skin([
    { at: ring(1.8, 0.985), wear: 0.4 }, { at: ring(1.84, 1), wear: 0.2 }, { at: ring(2.56, 1), wear: 0.5 },
    { at: ring(2.6, 0.985), wear: 1 }, { at: ring(2.615, 0.94), wear: 0.1 },
  ], { floor: true, crease: 0.65 }));
  bin.add('paint', lathe([[0.95, 1.775], [0.95, 1.81, 0.6], [0.9, 1.815]], seg * 2, 'y'));

  // The cast commander's cupola with its ring of periscopes, left rear
  const cx = -0.55, cz = -0.5;
  bin.add('paint', lathe([[0.42, 2.6], [0.4, 2.68, 0.7], [0.37, 2.82, 1], [0.34, 2.85, 0.5], [0.29, 2.86], [0.27, 2.9, 1], [0.24, 2.92], [0.1, 2.945], [0, 2.945]], seg + 4, 'y', [cx, 0, cz]));
  for (let i = 0; i < 7; i++) {
    const t = (i / 7) * Math.PI * 2;
    bin.add('paint', box(0, 0, 0, 0.08, 0.07, 0.17, { bevel: 0.02, wear: 0.9 }).rotateY(-t).translate(cx + Math.cos(t) * 0.385, 2.775, cz + Math.sin(t) * 0.385));
    bin.add('dark', box(0, 0, 0, 0.008, 0.028, 0.12, { bevel: 0 }).rotateY(-t).translate(cx + Math.cos(t) * 0.427, 2.775, cz + Math.sin(t) * 0.427));
  }
  bin.add('steel', pipe([[cx - 0.33, 2.88, cz - 0.2], [cx - 0.38, 2.93, cz], [cx - 0.33, 2.88, cz + 0.2]], 0.012, 4));
  // Loader's hatch, fan, periscope, lifting lugs
  bin.add('paint', box(-0.1, 2.64, 0.52, 0.52, 0.055, 0.46, { bevel: 0.025, band: 0.02 }), box(-0.4, 2.655, 0.52, 0.07, 0.05, 0.36),
    lathe([[0.19, 2.615], [0.18, 2.66, 1], [0.1, 2.69, 0.5], [0, 2.695]], seg, 'y', [-0.85, 0, 0.18]),
    box(0.32, 2.65, 0.45, 0.14, 0.07, 0.13, { bevel: 0.02 }), lathe([[0.1, 2.615], [0.09, 2.65, 1], [0, 2.655]], 10, 'y', [0.2, 0, -0.1]));
  bin.both('steel', (s) => [0.55, -0.95].map((x) => box(x, 2.63, s * (x > 0 ? 0.82 : 0.68), 0.14, 0.05, 0.035)));
  // Stowage bin that follows the curve of the back
  const arc = (r: number, y: number): V3[] => Array.from({ length: 9 }, (_, i) => {
    const t = Math.PI + (i - 4) * 0.2;
    return [MIDDLE + Math.cos(t) * r, y, Math.sin(t) * r];
  });
  const crescent = (y: number, out: number): V3[] => [...arc(out, y), ...arc(1.03, y).reverse()];
  bin.add('paint', skin([
    { at: crescent(1.93, 1.33), wear: 0.5 }, { at: crescent(1.98, 1.39), wear: 0.8 }, { at: crescent(2.4, 1.39), wear: 0.2 },
    { at: crescent(2.43, 1.41), wear: 1 }, { at: crescent(2.5, 1.37), wear: 1 },
  ], { floor: true, crease: 0.6 }));
  bin.both('steel', (s) => box(MIDDLE - 1.39 * Math.cos(0.4), 2.3, s * 1.39 * Math.sin(0.4), 0.05, 0.13, 0.07));
  // Spare track links on the walls behind the numbers
  for (const s of [1, -1])
    for (const a of [0.43, 0.6, 0.77]) {
      const t = s * (Math.PI / 2 + a), out = RADIUS + 0.025;
      // Standing on the wall: its length along the wall, its grousers outwards, its width upright
      spareLink(bin, 0.13, 0.52, (g) => g.rotateX(Math.PI / 2).rotateY(Math.PI / 2 - t).translate(MIDDLE + Math.cos(t) * out, 2.2, Math.sin(t) * out));
    }
  bin.both('steel', (s) => pipe([[-0.15, 1.91, s * 1.075], [-0.9, 1.91, s * 0.94]], 0.018, 4));
  // Turret number
  for (const s of [1, -1]) {
    const size = 0.62;
    bin.add('decal', decal(0, (u, t) => {
      const x = -0.1 + s * (u - 0.5) * size;
      return v(x, 2.22 + (t - 0.5) * size, s * (wall(x) + 0.004));
    }, v(0, 0, s), 8));
  }
  return bin.piece();
}

function gun(full: boolean): Piece {
  const bin = new Bin(), seg = full ? 12 : 9;
  // The thick mantlet across nearly the whole front
  bin.add('paint', prism([[0.96, 1.87], [1.13, 1.89], [1.2, 1.98], [1.2, 2.43], [1.11, 2.51], [0.96, 2.52]], -0.8, 0.8, { bevel: 0.045, band: 0.04, grid: 0.6 }));
  bin.add('paint', prism([[1.1, 1.92], [1.3, 2.0], [1.3, 2.4], [1.1, 2.48]], -0.33, 0.33, { bevel: 0.05, band: 0.03 }));
  bin.add('paint', lathe([[0.24, 1.28], [0.235, 1.42, 0.7], [0.2, 1.45], [0.2, 1.82, 1], [0.165, 1.85], [0.148, 2.92, 0.8], [0.12, 2.96], [0.093, 4.66], [0.11, 4.68, 1], [0.11, 4.72]], seg, 'x', [0, GUN, 0]));
  // Double baffle muzzle brake
  bin.add('paint', lathe([[0.1, 4.71], [0.155, 4.73, 1], [0.162, 4.84, 1], [0.15, 4.86, 0.5], [0.09, 4.86, 0, 0.35], [0.09, 4.95, 0, 0.35], [0.15, 4.95, 0.5], [0.162, 4.97, 1], [0.152, 5.11, 1], [0.11, 5.14, 0.8], [0.062, 5.14, 0.3]], seg, 'x', [0, GUN, 0]));
  bin.add('dark', lathe([[0.062, 5.139], [0, 5.08]], seg, 'x', [0, GUN, 0]));
  for (const z of [-0.57, -0.45]) bin.add('dark', lathe([[0.033, 1.201], [0, 1.203]], 8, 'x', [0, 2.3, z]));
  bin.add('dark', lathe([[0.038, 1.201], [0, 1.203]], 8, 'x', [0, GUN, 0.5]));
  bin.add('steel', rod([1.18, GUN, 0.5], [1.3, GUN, 0.5], 0.022, 6));
  return bin.piece();
}

function wheels(full: boolean): Wheel[] {
  const seg = full ? 14 : 10;
  const face = [[0.335, 0.02], [0.3, 0.07], [0.14, 0.04], [0.11, 0.01], [0, 0.005]] as const;
  // Every axle carries its disc in another layer than its neighbours: they overlap without touching
  const road = (z: number, around: number, bolts: number) => () => {
    const bin = new Bin();
    disc(bin, ROAD, z, 0.1, 0.05, face, around, bolts, 0.76);
    return bin.piece();
  };
  const idler = () => {
    const bin = new Bin();
    disc(bin, IDLER.r, 0.2, 0.1, 0.03, [[0.29, 0.07], [0.09, 0.03], [0, 0.01]], seg, full ? 6 : 0, 0.6);
    return bin.piece();
  };
  const sprocket = () => {
    const bin = new Bin();
    teeth(bin, 20, 0.4, 0.455, 0.27, 0.045, seg);
    bin.add('steel', lathe([[0.12, -0.25], [0.12, 0.27], [0, 0.27]], 8, 'z'));
    bin.add('paint', lathe([[0.36, 0.28, 1], [0.31, 0.25, 0.2, 0.7], [0.18, 0.28], [0.15, 0.34, 1], [0.09, 0.36], [0, 0.37]], seg, 'z'));
    for (let i = 0; i < (full ? 8 : 0); i++) {
      const a = (i / 8) * Math.PI * 2;
      bin.add('paint', box(Math.cos(a) * 0.245, Math.sin(a) * 0.245, 0.27, 0.05, 0.05, 0.04, { bevel: 0, wear: 1.8 }));
    }
    return bin.piece();
  };
  const even = AXLES.filter((_, i) => i % 2 === 0), odd = AXLES.filter((_, i) => i % 2 === 1);
  return [
    ...pair(road(0.25, seg, full ? 6 : 0), ROAD, even.map((x) => [x, AXLE] as const), TRACK),
    ...pair(road(0.09, seg - 3, 0), ROAD, odd.map((x) => [x, AXLE] as const), TRACK),
    ...pair(sprocket, SPROCKET.r, [[SPROCKET.x, SPROCKET.y]], TRACK),
    ...pair(idler, IDLER.r, [[IDLER.x, IDLER.y]], TRACK),
  ];
}

export function tiger(detail: number): Model {
  const full = detail >= 1;
  const round = (w: { x: number; y: number; r: number }) => ({ x: w.x, y: w.y, r: w.r + 0.025 });
  const road = AXLES.map((x) => round({ x, y: AXLE, r: ROAD }));
  return {
    hull: hull(full), turret: turret(full), gun: gun(full), turretAt: AT,
    wheels: wheels(full), link: linkTiger(), pitch: 0.13, trackAt: TRACK,
    way: trackWay([round(IDLER), ...[...road].reverse(), round(SPROCKET), ...road], 9, 0.02),
    muzzle: 5.14, muzzleY: GUN,
    facts: { name: 'Tiger I Ausf. E', year: 1943, country: 'Germany', length: 6.316, width: 3.56, height: 3.0, tons: 57, gun: '8.8 cm KwK 36 L/56' },
  };
}
