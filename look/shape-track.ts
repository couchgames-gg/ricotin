/** Wheels, sprockets, track links and the closed way of a track. Metres, a wheel turns around z and shows its face to +z. */
import { Bin, box, lathe, rod, solid } from './shape-kit';
import type { Turn } from './shape-kit';
import type { BufferGeometry } from 'three';
import type { Piece } from './kit';

export interface Wheel { piece: Piece; radius: number; at: [number, number, number][] }

/** The same wheel for the right and the left track: turned around, not mirrored, so that its faces still look out */
export function pair(make: () => Piece, radius: number, at: readonly (readonly [number, number])[], trackAt: number): Wheel[] {
  return ([1, -1] as const).map((side) => {
    const piece = make();
    if (side < 0) for (const g of Object.values(piece)) (g as BufferGeometry).rotateY(Math.PI);
    return { piece, radius, at: at.map(([x, y]) => [x, y, side * trackAt] as [number, number, number]) };
  });
}

/**
 * One rubber tyred disc. z: where its middle is, from the middle of the track. face: the pressed steel from the rim to the hub,
 * [r, depth below the front of the tyre].
 */
export function disc(bin: Bin, r: number, z: number, wide: number, tyre: number, face: readonly (readonly [number, number])[], segments: number, bolts = 0, boltAt = 0.4): void {
  const h = wide / 2, rim = r - tyre;
  // No back: it looks at the hull
  bin.add('rubber', lathe([[r - 0.015, -h, 0.6, 0.8], [r, h * 0.55, 0.8], [rim, h, 0.3]], segments, 'z', [0, 0, z]));
  // The face ends in the cap over the bearing
  const turn: Turn[] = face.slice(0, -1).map(([fr, depth], i) => [fr, h - depth, i === 0 ? 1 : 0.4, depth > 0.04 ? 0.6 : 0.95]);
  const centre = h - face[face.length - 1]![1];
  bin.add('paint', lathe([[rim, h, 1], ...turn, [r * 0.15, centre, 0.3, 0.8], [r * 0.11, centre + 0.035, 1], [0, centre + 0.045, 0.6]], segments, 'z', [0, 0, z]));
  for (let i = 0; i < bolts; i++) {
    const a = (i / bolts) * Math.PI * 2, at = r * boltAt, deep = depthAt(face, at);
    bin.add('paint', lathe([[0.025, z + h - deep - 0.005, 0.8], [0, z + h - deep + 0.025, 1]], 4, 'z', [Math.cos(a) * at, Math.sin(a) * at, 0]));
  }
}
function depthAt(face: readonly (readonly [number, number])[], r: number): number {
  for (let i = 0; i + 1 < face.length; i++) {
    const [a, da] = face[i]!, [b, db] = face[i + 1]!;
    if (r <= a && r >= b) return da + ((db - da) * (a - r)) / (a - b || 1);
  }
  return face[0]![1];
}

/** A ring of teeth. tip is the outer radius, root where they start. */
export function teeth(bin: Bin, count: number, root: number, tip: number, z: number, thick: number, segments: number): void {
  const step = (Math.PI * 2) / count;
  bin.add('steel', lathe([[root - 0.05, z - thick / 2], [root, z - thick / 2, 0.6], [root, z + thick / 2, 0.6], [root - 0.05, z + thick / 2, 0.3]], segments, 'z'));
  for (let i = 0; i < count; i++) {
    const a = i * step, at = (r: number, turn: number, side: number): [number, number, number] => [Math.cos(a + turn) * r, Math.sin(a + turn) * r, z + (side * thick) / 2];
    const low = root - 0.012, w = step * 0.28, n = step * 0.12;
    bin.add('steel', solid([
      [at(low, -w, 1), at(tip, -n, 1), at(tip, n, 1), at(low, w, 1)],
      [at(low, -w, -1), at(tip, -n, -1), at(tip, -n, 1), at(low, -w, 1)],
      [at(tip, -n, -1), at(tip, n, -1), at(tip, n, 1), at(tip, -n, 1)],
      [at(tip, n, -1), at(low, w, -1), at(low, w, 1), at(tip, n, 1)],
    ], { bevel: 0, wear: 1.6 }));
  }
}

/** A wheel that the track goes around, with the thickness of half a link already in r */
export interface Round { x: number; y: number; r: number }
export interface Way { path: (way: number) => { x: number; y: number; angle: number }; around: number }

/**
 * The closed way around the wheels, listed as the links travel when the tank drives forward: from the rear wheel over the top
 * to the front and along the ground back. sag: how far the track hangs between the first `top` neighbours.
 */
export function trackWay(around: readonly Round[], top: number, sag: number): Way {
  const wheels = [...around];
  // Direction of the outside of the track on the straight piece from each wheel to the next
  const leans = (): number[] => wheels.map((a, i) => {
    const b = wheels[(i + 1) % wheels.length]!, dx = b.x - a.x, dy = b.y - a.y;
    return Math.atan2(dy, dx) + Math.acos(Math.max(-1, Math.min(1, (a.r - b.r) / Math.hypot(dx, dy))));
  });
  const turnAt = (lean: number[], i: number): number =>
    (((lean[(i + lean.length - 1) % lean.length]! - lean[i]!) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  // A wheel that would bend the track the other way does not touch it: it passes above
  let lean = leans();
  for (let i = wheels.findIndex((_, k) => turnAt(lean, k) > Math.PI * 1.7); i >= 0; i = wheels.findIndex((_, k) => turnAt(lean, k) > Math.PI * 1.7)) {
    wheels.splice(i, 1);
    if (i <= top) top--;
    lean = leans();
  }
  const n = wheels.length;
  const xs: number[] = [], ys: number[] = [];
  const put = (x: number, y: number): void => {
    if (xs.length && Math.hypot(x - xs[xs.length - 1]!, y - ys[ys.length - 1]!) < 1e-5) return;
    xs.push(x);
    ys.push(y);
  };
  wheels.forEach((a, i) => {
    const from = lean[(i + n - 1) % n]!;
    const turn = turnAt(lean, i);
    const steps = Math.max(1, Math.ceil((turn * a.r) / 0.04));
    for (let k = 0; k <= steps; k++) {
      const t = from - (turn * k) / steps;
      put(a.x + Math.cos(t) * a.r, a.y + Math.sin(t) * a.r);
    }
    const b = wheels[(i + 1) % n]!, out = lean[i]!;
    const drop = i < top ? sag : 0;
    for (let k = 1; k < 10; k++) {
      const t = k / 10;
      put(a.x + Math.cos(out) * a.r + (b.x + Math.cos(out) * b.r - a.x - Math.cos(out) * a.r) * t,
        a.y + Math.sin(out) * a.r + (b.y + Math.sin(out) * b.r - a.y - Math.sin(out) * a.r) * t - drop * 4 * t * (1 - t));
    }
  });
  const count = xs.length, far = [0];

  for (let i = 1; i <= count; i++) far.push(far[i - 1]! + Math.hypot(xs[i % count]! - xs[i - 1]!, ys[i % count]! - ys[i - 1]!));
  const length = far[count]!;
  const point = (way: number): [number, number] => {
    const d = ((way % length) + length) % length;
    let lo = 0, hi = count;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (far[mid]! <= d) lo = mid;
      else hi = mid;
    }
    const t = (d - far[lo]!) / (far[lo + 1]! - far[lo]! || 1), j = (lo + 1) % count;
    return [xs[lo]! + (xs[j]! - xs[lo]!) * t, ys[lo]! + (ys[j]! - ys[lo]!) * t];
  };
  return {
    around: length,
    path: (way) => {
      const [x, y] = point(way), [ax, ay] = point(way - 0.03), [bx, by] = point(way + 0.03);
      return { x, y, angle: Math.atan2(by - ay, bx - ax) };
    },
  };
}

/** A link hung on the armour as a spare: only what one sees of it. Lies like a link, grousers to +y. */
export function spareLink(bin: Bin, long: number, wide: number, place: (g: BufferGeometry) => BufferGeometry): void {
  bin.add('steel', place(box(0, 0, 0, long, 0.04, wide, { bevel: 0, wear: 0.8 })));
  for (const x of [-long * 0.25, long * 0.25]) bin.add('steel', place(box(x, 0.03, 0, long * 0.16, 0.025, wide * 0.92, { bevel: 0, wear: 1.8 })));
}

// ---- links: x along the track, y outwards (grousers), -y towards the wheels (guide horns), z across

const plate = (bin: Bin, long: number, wide: number, thick = 0.045): void => bin.add('steel', box(0, 0, 0, long, thick, wide, { bevel: 0.012, wear: 0.5 }));
const bar = (bin: Bin, x: number, y: number, z: number, sx: number, sy: number, sz: number, wear = 1.8): void => bin.add('steel', box(x, y, z, sx, sy, sz, { bevel: 0, wear }));
/** A tooth on the inside that runs between the wheels */
function horn(bin: Bin, z: number, long: number, high: number, thick: number): void {
  const a = long / 2, b = long * 0.18, c = thick / 2, y = -0.02;
  const low: [number, number, number][] = [[-a, y, z - c], [a, y, z - c], [a, y, z + c], [-a, y, z + c]];
  const up: [number, number, number][] = [[-b, y - high, z - c * 0.6], [b, y - high, z - c * 0.6], [b, y - high, z + c * 0.6], [-b, y - high, z + c * 0.6]];
  bin.add('steel', solid([up, ...low.map((p, i) => [p, low[(i + 1) % 4]!, up[(i + 1) % 4]!, up[i]!])], { bevel: 0, wear: 0.8 }));
}
/** Round ends of the pins, at both edges */
function pins(bin: Bin, x: number, wide: number, r: number): void {
  bin.add('steel', rod([x, 0, -wide / 2], [x, 0, wide / 2], r, 5, r, 0.8));
}

/** T48: rubber chevron block, end connectors with guide teeth at both edges */
export function linkSherman(): Piece {
  const bin = new Bin(), p = 0.152;
  plate(bin, p * 0.82, 0.34);
  for (const s of [1, -1]) {
    bin.add('rubber', solid([
      ...[0.0225, 0.048].map((y) => [[-0.045, y, 0], [0.005, y, s * 0.155], [0.05, y, s * 0.155], [0.005, y, 0]] as [number, number, number][]),
      [[-0.045, 0.0225, 0], [0.005, 0.0225, s * 0.155], [0.005, 0.048, s * 0.155], [-0.045, 0.048, 0]],
      [[0.005, 0.0225, 0], [0.05, 0.0225, s * 0.155], [0.05, 0.048, s * 0.155], [0.005, 0.048, 0]],
      [[0.005, 0.0225, s * 0.155], [0.05, 0.0225, s * 0.155], [0.05, 0.048, s * 0.155], [0.005, 0.048, s * 0.155]],
    ], { bevel: 0, wear: 0.8 }));
    bar(bin, p * 0.5, 0, s * 0.19, p * 0.55, 0.06, 0.04, 1.2);
    horn(bin, s * 0.175, 0.09, 0.085, 0.028);
  }
  return bin.piece();
}
/** The cast 500 mm waffle track of 1942: cross bar and ribs, one horn in the middle */
export function linkT34(): Piece {
  const bin = new Bin(), p = 0.172;
  plate(bin, p * 0.86, 0.5);
  bar(bin, -0.045, 0.032, 0, 0.022, 0.025, 0.47);
  bar(bin, 0.045, 0.032, 0, 0.022, 0.025, 0.47);
  for (const z of [-0.14, 0, 0.14]) bar(bin, 0, 0.03, z, 0.07, 0.02, 0.022, 1.2);
  horn(bin, 0, 0.1, 0.11, 0.035);
  return bin.piece();
}
/** The 725 mm combat track of the Tiger: deep cross cleats and two rows of horns */
export function linkTiger(): Piece {
  const bin = new Bin(), p = 0.13;
  plate(bin, p * 0.84, 0.725, 0.05);
  bar(bin, -0.025, 0.037, 0, 0.026, 0.025, 0.69);
  bar(bin, 0.028, 0.034, 0.17, 0.03, 0.019, 0.3, 1.2);
  bar(bin, 0.028, 0.034, -0.17, 0.03, 0.019, 0.3, 1.2);
  for (const z of [-0.155, 0.175]) horn(bin, z, 0.09, 0.1, 0.035);
  pins(bin, p * 0.48, 0.72, 0.02);
  return bin.piece();
}

/** A plain single pin link: cleats across and one or two rows of horns, for the other tracks */
export function linkPlain(pitch: number, wide: number, horns: 1 | 2, cleats: 1 | 2): Piece {
  const bin = new Bin();
  plate(bin, pitch * 0.84, wide);
  if (cleats === 1) bar(bin, 0, 0.032, 0, pitch * 0.24, 0.022, wide * 0.92);
  else for (const x of [-pitch * 0.24, pitch * 0.24]) bar(bin, x, 0.032, 0, pitch * 0.16, 0.022, wide * 0.94);
  for (const z of horns === 1 ? [0] : [-wide * 0.24, wide * 0.24]) horn(bin, z, pitch * 0.6, 0.075, 0.03);
  pins(bin, pitch * 0.46, wide, 0.016);
  return bin.piece();
}
