/**
 * What a tank of the campaign gets bolted on as it is built up: tracks, gun, loader, second weapon and hull, three stages each,
 * see PARTS in core/content.ts. All of it is worked out from the measures of a Model, so that every tank gets the same signs at its
 * own places. The metal says the stage, on every part: bronze, silver, titanium. And every stage is larger than the one before, or
 * there are more of it, so that it can be told from above without the colour. What is in slot seat has the colour of the player.
 *
 * Metres, as in shape-model.ts. In the game a metre is about eleven pixels on a large screen: nothing here is thinner than two. There,
 * on the coarse model, everything is BOLD times as large as on the pages and has a dark line around it. That is the picture only.
 */
import { Box3, BufferAttribute, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PARTS, type Parts } from '../core/content';
import type { Piece, Slot, TankShape } from './kit';
import { Bin, Shade, box, lathe, prism, rod, slab, type V3 } from './shape-kit';
import type { Model } from './shape-model';

const METAL = ['steel', 'bronze', 'silver', 'titanium'] as const satisfies readonly Slot[];
export const builtKey = (p: Parts | undefined): string => (p ? `${p.tracks}${p.gun}${p.loader}${p.second}${p.hull}${p.way?.[0] ?? ''}` : '');
export const plainParts = (p: Parts | undefined): boolean => !p || !(p.tracks || p.gun || p.loader || p.second || p.hull);

/** Which part a piece of geometry belongs to: 1 and up in the order of PARTS, 0 is the tank itself. The page of the choice shows one of them. */
const mark = (g: BufferGeometry, part: number): BufferGeometry => g.setAttribute('made', new BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(part), 1));
/** Adds the geometry of one piece to another that is at the same place and in the same lengths */
function put(to: Piece, more: Piece, part: number): void {
  for (const [slot, g] of Object.entries(more) as [Slot, BufferGeometry][]) {
    mark(g, part);
    const old = to[slot];
    if (!old) { to[slot] = g; continue; }
    if (!old.getAttribute('made')) mark(old, 0);
    to[slot] = mergeGeometries([old, g])!;
    old.dispose();
    g.dispose();
  }
}
function boxOf(piece: Piece, slots: readonly Slot[] = ['paint']): Box3 {
  const all = new Box3();
  for (const s of slots) if (piece[s]) { piece[s]!.computeBoundingBox(); all.union(piece[s]!.boundingBox!); }
  return all;
}

/** Larger in the game than it would be, so that one sees it from the sofa */
const BOLD = 1.45;
/** Metres of the dark line around it */
const LINE = 0.11;
/** How large a tank is drawn, for everything that has been built on */
export const massive = (p: Parts | undefined): number => 1 + (p ? PARTS.reduce((n, id) => n + p[id], 0) * 0.007 : 0);

/** The inside of the same geometry, a little larger: only its edge looks out from behind, as a line */
function lineAround(g: BufferGeometry): BufferGeometry {
  const out = g.clone(), at = out.getAttribute('position'), normal = out.getAttribute('normal'), sums = new Map<string, [number, number, number]>();
  const key = (i: number): string => `${Math.round(at.getX(i) * 200)} ${Math.round(at.getY(i) * 200)} ${Math.round(at.getZ(i) * 200)}`, keys = Array.from({ length: at.count }, (_, i) => key(i));
  // Corners have one point for every side, which must go the same way or the line has gaps
  keys.forEach((k, i) => { const n = sums.get(k) ?? [0, 0, 0]; n[0] += normal.getX(i); n[1] += normal.getY(i); n[2] += normal.getZ(i); sums.set(k, n); });
  keys.forEach((k, i) => { const [x, y, z] = sums.get(k)!, by = LINE / (Math.hypot(x, y, z) || 1); at.setXYZ(i, at.getX(i) + x * by, at.getY(i) + y * by, at.getZ(i) + z * by); });
  const turned = (a: { count: number }, swap: (i: number, j: number) => void): void => { for (let i = 0; i < a.count; i += 3) swap(i + 1, i + 2); };
  const index = out.getIndex();
  if (index) turned(index, (i, j) => { const a = index.getX(i); index.setX(i, index.getX(j)); index.setX(j, a); });
  else for (const a of Object.values(out.attributes) as BufferAttribute[]) turned(a, (i, j) => { for (let c = 0; c < a.itemSize; c++) { const v = a.getComponent(i, c); a.setComponent(i, c, a.getComponent(j, c)); a.setComponent(j, c, v); } });
  return out;
}
function lined(piece: Piece): Piece {
  const lines = Object.values(piece).map((g) => lineAround(g as BufferGeometry));
  const dark = [...(piece.dark ? [piece.dark] : []), ...lines];
  return { ...piece, dark: mergeGeometries(dark)! };
}

/** How much wider the track gets to the outside, on the pages and in the game */
const WIDER = { page: [0, 0.3, 0.4, 0.5], game: [0, 0.45, 0.6, 0.75] } as const;
const wider = (stage: number, coarse: boolean): number => WIDER[coarse ? 'game' : 'page'][stage]!;
/** All of the track in its metal, and wider: the links go on rolling as before. What is new about a link. */
function tracks(m: Measures, stage: number, more: number): Bin {
  const slot = METAL[stage]!, { min, max } = m.link, bin = new Bin();
  // The guide horns and the pad stay as they are in the middle, one plate across gives the new width
  const middle = (min.y + max.y) / 2, high = (max.y - min.y) * 0.34;
  bin.add(slot, box(0, middle, 0, (max.x - min.x) * 0.86, high, max.z - min.z + more, { bevel: 0, wear: 0.5 }));
  // A grouser at either end, where it can be seen from above and from the side
  for (const s of [1, -1]) bin.add(slot, box(0, middle + high * 0.8, s * ((max.z - min.z + more) / 2 - 0.07), (max.x - min.x) * 0.5, high * 1.3, 0.13, { bevel: 0, wear: stage === 3 ? 0.5 : 1.6 }));
  return bin;
}

/** No barrel ends further from the axis of the turret than this, unless it has done so before */
const LONGEST = 5.7;
const endOf = (m: Measures, stage: number): number => Math.max(m.muzzle + 0.3, Math.min(LONGEST, m.muzzle + [0, 0.7, 0.9, 1.1][stage]!));
function gun(m: Measures, stage: number, fat: number): Bin {
  const bin = new Bin(), slot = METAL[stage]!, seg = fat > 1 ? 8 : 14, at: V3 = [0, m.muzzleY, 0];
  const end = endOf(m, stage), root = m.gun.min.x, r = [0, 0.15, 0.21, 0.25][stage]! * fat;
  const from = [0, m.muzzle - 0.5, root + (m.muzzle - root) * 0.5, Math.max(root + 0.55, root + (m.muzzle - root) * 0.28)][stage]!;
  const brake = stage === 3 ? 0.62 : 0;
  bin.add(slot, lathe([[r * 0.7, from - 0.06, 0.6], [r * 1.12, from, 1], [r * 1.12, from + 0.16, 1], [r, from + 0.2], [r * 0.94, end - brake, 0.3], [0, end - brake]], seg, 'x', at));
  // Rings at the mouth: one, two, and a brake of two discs
  if (brake) bin.add(slot,
    lathe([[0, end - 0.66], [r * 1.55, end - 0.66, 1], [r * 1.55, end - 0.44, 1], [r * 0.9, end - 0.42], [r * 0.9, end - 0.24], [r * 1.55, end - 0.22, 1], [r * 1.45, end, 1], [r * 0.6, end, 0.5]], seg, 'x', at));
  else for (let i = 0; i < stage; i++) bin.add(slot, lathe([[r * 0.9, end - 0.17 - i * 0.24], [r * 1.25, end - 0.16 - i * 0.24, 1], [r * 1.25, end - i * 0.24, 1], [r * 0.5, end + 0.002 - i * 0.24]], seg, 'x', at));
  bin.add('dark', lathe([[r * 0.6, end + 0.004], [0, end - 0.02]], seg, 'x', at));
  // The band of the player goes around the new barrel, as thick as it is
  const band = Math.min(from + 0.36, end - 0.9);
  bin.add('seat', lathe([[r * 0.9, band - 0.01], [r * 1.16, band, 0.3], [r * 1.16, band + 0.42, 0.3], [r * 0.9, band + 0.43]], seg, 'x', at));
  return bin;
}

/** One, two, three boxes of shells behind the turret */
function loader(m: Measures, stage: number, bold: number): Bin {
  const bin = new Bin(), slot = METAL[stage]!, t = m.turret, long = 0.62 * bold, x = t.min.x + 0.11 - long / 2, y = m.muzzleY + 0.05, wide = 0.56 * (bold + 1) / 2, high = 0.5 * bold;
  for (let i = 0; i < stage; i++) {
    const z = (i - (stage - 1) / 2) * (wide + 0.07);
    bin.add(slot, box(x, y, z, long, high, wide, { bevel: 0.03, band: 0.05, wear: 1.4 }));
    bin.add('seat', box(x, y + high / 2 + 0.01, z, 0.16 * bold, 0.05, wide + 0.03, { bevel: 0 }));
    // The tips of the shells look out at the back
    for (const d of [-0.14, 0.14]) bin.add('dark', box(x - long / 2 - 0.015, y + 0.08, z + d, 0.03, 0.16, 0.16, { bevel: 0 }));
  }
  return bin;
}

interface Mount { x: number; y: number; z: number }
const nose = (r: number, x: number, at: V3, seg: number): BufferGeometry => lathe([[r, x], [r, x + r * 0.5, 0.5], [r * 0.62, x + r * 1.5, 0.6], [0, x + r * 2.1, 1]], seg, 'x', at);
/** On the right side of the turret, and never in the way of the gun */
const ROCKETS: readonly ((bin: Bin, at: Mount, seg: number) => void)[] = [
  // One on a rail
  (bin, { x, y, z }, seg) => {
    bin.add('bronze', rod([x - 0.85, y, z + 0.24], [x + 0.55, y, z + 0.24], 0.17, seg), box(x - 0.1, y - 0.2, z + 0.16, 1.7, 0.1, 0.34));
    bin.add('seat', nose(0.17, x + 0.55, [0, y, z + 0.24], seg));
  },
  // A large one with fins: it is steered
  (bin, { x, y, z }, seg) => {
    const c = z + 0.34;
    bin.add('silver', rod([x - 1.0, y, c], [x + 0.6, y, c], 0.25, seg), box(x - 0.2, y - 0.3, c - 0.08, 1.5, 0.12, 0.44));
    for (const s of [1, -1]) bin.add('silver', slab([[x - 1.15, c + s * 0.2], [x - 0.55, c + s * 0.2], [x - 0.85, c + s * 0.56], [x - 1.15, c + s * 0.56]], y - 0.03, y + 0.04, { bevel: 0, wear: 1.5 }));
    bin.add('silver', box(x - 0.9, y + 0.36, c, 0.45, 0.4, 0.07, { bevel: 0 }));
    bin.add('seat', nose(0.25, x + 0.6, [0, y, c], seg));
  },
  // A box with four
  (bin, { x, y, z }, seg) => {
    const c = z + 0.48;
    bin.add('titanium', box(x - 0.15, y + 0.1, c, 1.9, 0.92, 0.94, { bevel: 0.04, band: 0.06, wear: 1.5 }));
    for (const [h, d] of [[0.32, -0.23], [0.32, 0.23], [-0.12, -0.23], [-0.12, 0.23]] as const) bin.add('seat', nose(0.18, x + 0.79, [0, y + h, c + d], seg));
    bin.add('seat', box(x - 0.45, y + 0.57, c, 0.3, 0.05, 0.96, { bevel: 0 }));
  },
];
/** A tube that looks up: from so far back to so far ahead */
const mortar = (bin: Bin, slot: Slot, x: number, y: number, z: number, r: number, long: number, seg: number): void => {
  const c = Math.cos(0.62) * long, s = Math.sin(0.62) * long, at = (k: number): V3 => [x + c * k, y + s * k, z];
  bin.add(slot, rod(at(-0.35), at(0.65), r, seg, r * 1.04, 0.8), rod(at(-0.42), at(-0.2), r * 1.2, seg));
  bin.add('seat', rod(at(0.28), at(0.46), r * 1.14, seg));
  bin.add('dark', rod(at(0.64), at(0.655), r * 0.78, seg));
};
const GRENADES: readonly ((bin: Bin, at: Mount, seg: number) => void)[] = [
  (bin, { x, y, z }, seg) => { bin.add('bronze', box(x, y - 0.28, z + 0.24, 0.8, 0.14, 0.5)); mortar(bin, 'bronze', x, y, z + 0.28, 0.25, 0.85, seg); },
  (bin, { x, y, z }, seg) => {
    bin.add('silver', box(x - 0.05, y - 0.34, z + 0.34, 1.1, 0.16, 0.72));
    mortar(bin, 'silver', x, y, z + 0.38, 0.35, 1.15, seg);
  },
  (bin, { x, y, z }, seg) => {
    bin.add('titanium', box(x - 0.2, y - 0.3, z + 0.36, 1.9, 0.16, 0.76));
    for (const d of [-0.78, -0.06, 0.66]) mortar(bin, 'titanium', x + d, y, z + 0.38, 0.3, 0.95, seg);
  },
];

/** What is bolted on in front: a bar, all of the front and around the corners, and twice as much of it. */
function hull(m: Measures, stage: number, outer: number, bold: number): Bin {
  const bin = new Bin(), slot = METAL[stage]!, h = m.hull, x = h.max.x, half = Math.max(h.max.z, outer);
  const side = 0.07 * (bold * 2 - 1);
  const plate = (at: number, thick: number, z0: number, z1: number, low = 0.5, top = 1.3): BufferGeometry => {
    thick *= bold;
    const high = top + (bold - 1) * 0.4;
    return prism([[at, low + 0.12], [at + thick * 0.8, low], [at + thick, low + 0.1], [at + thick * 0.7, high], [at - 0.06, high + 0.05]], z0, z1, { bevel: 0.03, band: 0.06, wear: 1.3 });
  };
  if (stage === 1) { bin.add(slot, plate(x - 0.06, 0.34, -half * 0.62, half * 0.62)); }
  else {
    bin.add(slot, plate(x - 0.06, 0.4, -half - 0.1, half + 0.1));
    // Around the corners, and in the third stage all along the tracks
    const back = stage === 3 ? h.min.x + 0.5 : x - 1.7;
    for (const s of [1, -1]) {
      const z = s * (half + 0.1);
      bin.add(slot, slab([[back, z - side], [x + 0.1, z - side], [x + 0.1, z + side], [back, z + side]], 0.62, 1.42 + (bold - 1) * 0.4, { bevel: 0.02, band: 0.05, wear: 1.4 }));
    }
  }
  // A second one before the first, with a gap between them
  if (stage === 3) {
    bin.add(slot, plate(x + 0.5 * bold, 0.3, -half * 0.72, half * 0.72, 0.55, 1.2));
    for (const s of [1, -1]) bin.add('steel', box(x + 0.42, 0.9, s * half * 0.45, 0.3, 0.14, 0.14, { bevel: 0 }));
  }
  return bin;
}

/** What has to be known about a tank to build it up, in metres, taken before its shape is scaled */
export interface Measures { hull: Box3; turret: Box3; gun: Box3; link: Box3; muzzle: number; muzzleY: number; trackAt: number }
export const measure = (m: Model): Measures => ({ hull: boxOf(m.hull), turret: boxOf(m.turret), gun: boxOf(m.gun), link: boxOf(m.link, ['steel']), muzzle: m.muzzle, muzzleY: m.muzzleY, trackAt: m.trackAt });
/** trackAt and muzzle as they are afterwards, in metres */
export function measured(m: Measures, p: Parts, coarse: boolean): { trackAt: number; muzzle: number; wider: number } {
  return { trackAt: m.trackAt + wider(p.tracks, coarse) / 2, muzzle: p.gun ? endOf(m, p.gun) : m.muzzle, wider: wider(p.tracks, coarse) };
}

/** Builds up a tank that has its shades already: the new parts get theirs from each other alone, which is quick. coarse: the light one of the game, whose barrels are thicker. */
export function buildUp(s: TankShape, m: Measures, p: Parts, coarse: boolean, scale: number): TankShape {
  const seg = coarse ? 8 : 14, bold = coarse ? BOLD : 1, { trackAt, muzzle, wider: more } = measured(m, p, coarse), nr = (id: (typeof PARTS)[number]): number => PARTS.indexOf(id) + 1;
  const add = (to: Piece, bin: Bin, id: (typeof PARTS)[number], height?: number, grow?: (g: BufferGeometry) => void): void => {
    const own = bin.piece(), shade = new Shade();
    if (grow) Object.values(own).forEach((g) => grow(g as BufferGeometry));
    // The links of a track lie too close together for one
    const piece = coarse && height === undefined ? lined(own) : own;
    if (height === undefined) shade.add(piece);
    shade.bake(piece, scale, 0, 0, 0, height);
    put(to, piece, nr(id));
  };
  if (p.tracks) {
    const link: Piece = { [METAL[p.tracks]!]: s.link.steel! };
    mark(s.link.steel!, nr('tracks'));
    add(link, tracks(m, p.tracks, more), 'tracks', 0.5);
    s.link = link;
  }
  if (p.hull) add(s.hull, hull(m, p.hull, trackAt + (m.link.max.z - m.link.min.z + more) / 2, bold), 'hull');
  if (p.loader) add(s.turret, loader(m, p.loader, bold), 'loader');
  if (p.second) {
    const t = m.turret, bin = new Bin();
    const at = { x: Math.max(-0.5, (t.min.x + t.max.x) / 2), y: m.muzzleY + 0.22, z: t.max.z - 0.06 };
    (p.way === 'grenades' ? GRENADES : ROCKETS)[p.second - 1]!(bin, at, seg);
    add(s.turret, bin, 'second', undefined, (g) => g.translate(-at.x, -at.y, -at.z).scale(bold, bold, bold).translate(at.x, at.y, at.z));
  }
  if (p.gun) add(s.gun, gun(m, p.gun, coarse ? BOLD : 0.8), 'gun');
  s.trackAt = trackAt * scale;
  s.muzzle = muzzle * scale;
  return s;
}
