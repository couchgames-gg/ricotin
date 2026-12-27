/**
 * The tin of the beetles, built from plain geometry. Everything that does not move against its neighbour is one mesh
 * with its colours in the vertices. A beetle looks along +x, stands on y = 0, z is its side. Tiles are 1.
 */
import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, ConeGeometry, CylinderGeometry, Quaternion, RingGeometry,
  SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MUZZLE, PLAYER } from '../core/content';
import type { KindId } from '../core/content';

export type Who = KindId | 'player';
export interface Shapes {
  body: BufferGeometry;
  /** Two sets of three that step against each other, null for those that stand on a base */
  legs: readonly [BufferGeometry, BufferGeometry] | null;
  key: BufferGeometry;
  /** Looks along +x, its muzzle ends MUZZLE from the middle */
  turret: BufferGeometry;
  /** The body has parts one can see through */
  clear: boolean;
}

const DARK = '#2b2438', BLACK = '#0d0a14', WHITE = '#ffffff', TIN = '#d3d9e3', BRASS = '#e6b84a';
/** Height of the rim of the wing cases and of the barrel */
const RIM = 0.13, BARREL = 0.335;
const UP = new Vector3(0, 1, 0);

/** f > 0 lighter, f < 0 darker, as in the flat picture */
export const tint = (hex: string, f: number): string => {
  const n = parseInt(hex.slice(1), 16), to = f > 0 ? 255 : 0, k = Math.abs(f);
  return '#' + [16, 8, 0].map((s) => Math.round(((n >> s) & 255) * (1 - k) + to * k).toString(16).padStart(2, '0')).join('');
};

function paint(g: BufferGeometry, color: string, alpha = 1): BufferGeometry {
  const c = new Color(color), n = g.getAttribute('position').count, a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b, alpha], i * 4);
  g.setAttribute('color', new BufferAttribute(a, 4));
  g.deleteAttribute('uv');
  return g;
}
function merge(list: BufferGeometry[]): BufferGeometry {
  const out = mergeGeometries(list)!;
  list.forEach((g) => g.dispose());
  return out;
}

const ball = (color: string, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, around = 10, down = 7): BufferGeometry =>
  paint(new SphereGeometry(1, around, down).scale(rx, ry, rz).translate(x, y, z), color);
/** A round bar from a to b, r0 thick at a and r1 at b */
function bar(color: string, a: Vector3, b: Vector3, r0: number, r1 = r0, sides = 5, open = true): BufferGeometry {
  const way = b.clone().sub(a), g = new CylinderGeometry(r1, r0, way.length(), sides, 1, open);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, way.normalize()));
  return paint(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), color);
}
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

// ---- the wing cases

interface Case {
  rx: number; ry: number; h: number;
  /** 2 is an egg, more is boxier, less is pointed */
  round: number;
  /** Bulges of the outline along the body */
  lobes?: number;
  stripes?: readonly number[];
  stripe?: string;
  /** Half the width of a stripe */
  wide?: number;
  seam?: false;
}
/** How wide and high the case is at x, 0 to 1 */
function girth(s: Case, x: number): number {
  const g = Math.max(0, 1 - Math.abs(x / s.rx) ** s.round) ** (1 / s.round);
  return s.lobes ? g * (0.9 + 0.13 * Math.abs(Math.sin(((x / s.rx + 1) / 2) * Math.PI * s.lobes))) : g;
}
/** Height of the case above x/z */
const top = (s: Case, x: number, z: number): number => {
  const g = girth(s, x), side = g ? z / (s.ry * g) : 1;
  return RIM + s.h * g * Math.sqrt(Math.max(0, 1 - side * side));
};
/** The domed shell, cut into slices so that stripes and the seam have sharp edges */
function wingCase(s: Case, color: string): BufferGeometry {
  const wide = s.wide ?? 0.035, stripes = s.stripes ?? [];
  const count = s.lobes ? 19 : 15, slices = Array.from({ length: count }, (_, i) => -s.rx * Math.cos((i / (count - 1)) * Math.PI));
  for (const x of stripes) slices.push(x - wide, x + wide);
  slices.sort((a, b) => a - b);
  const half = [0.09, 0.4, 0.72, 1.05, 1.36, Math.PI / 2], across = [...half.map((a) => -a).reverse(), ...half];
  const pos: number[] = [], normal: number[] = [], col: number[] = [], index: number[] = [];
  const base = new Color(color), band = new Color(s.stripe ?? DARK), seam = new Color(tint(color, -0.75));
  const point = (x: number, a: number): Vector3 => v(x, RIM + s.h * girth(s, x) * Math.cos(a), s.ry * girth(s, x) * Math.sin(a));
  for (let i = 0; i + 1 < slices.length; i++) {
    const x0 = slices[i]!, x1 = slices[i + 1]!, mid = (x0 + x1) / 2;
    if (x1 - x0 < 1e-4) continue;
    for (let j = 0; j + 1 < across.length; j++) {
      const a0 = across[j]!, a1 = across[j + 1]!, first = pos.length / 3;
      const c = stripes.some((x) => Math.abs(mid - x) < wide) ? band : s.seam !== false && a0 < 0 && a1 > 0 && mid < s.rx * 0.7 ? seam : base;
      for (const [x, a] of [[x0, a0], [x1, a0], [x1, a1], [x0, a1]] as const) {
        const p = point(x, a), e = 0.004;
        const along = point(Math.min(s.rx, x + e), a).sub(point(Math.max(-s.rx, x - e), a)), round = point(x, a + e).sub(point(x, a - e));
        const n = round.cross(along);
        // At the two ends the slices shrink to a point
        if (n.lengthSq() < 1e-12) n.set(Math.sign(x), 0, 0);
        n.normalize();
        if (Math.abs(x) > s.rx - 1e-4) n.set(Math.sign(x), 0, 0);
        pos.push(p.x, p.y, p.z); normal.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b, 1);
      }
      index.push(first, first + 2, first + 1, first, first + 3, first + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 4));
  g.setIndex(index);
  return g;
}
/** A spot of lacquer that lies on the case */
function dot(s: Case, color: string, x: number, z: number, r: number): BufferGeometry {
  const e = 0.005, n = v(top(s, x - e, z) - top(s, x + e, z), 2 * e, top(s, x, z - e) - top(s, x, z + e)).normalize();
  const g = new SphereGeometry(r, 10, 4).scale(1, 0.3, 1);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, n));
  return paint(g.translate(x, top(s, x, z), z), color);
}
/** The rolled edge of the tin around the case, and the belly inside it */
function rim(s: Case, color: string): BufferGeometry[] {
  const edge: Vector3[] = [];
  for (const side of [1, -1])
    for (let i = 0; i < 10; i++) {
      const x = -side * s.rx * Math.cos((i / 10) * Math.PI);
      edge.push(v(x, RIM, side * s.ry * girth(s, x)));
    }
  return [
    paint(new TubeGeometry(new CatmullRomCurve3(edge, true), 36, 0.022, 4, true), tint(color, -0.45)),
    ball(DARK, 0, RIM - 0.01, 0, s.rx * 0.85, 0.065, s.ry * 0.82, 10, 6),
  ];
}
/** The dark head with two white eyes, far enough forward to look out from under the barrel */
function head(x: number, wide: number, color: string): BufferGeometry[] {
  const out = [ball(tint(color, -0.68), x, 0.17, 0, 0.125, 0.1, wide, 12, 8)];
  for (const side of [1, -1]) {
    const z = side * Math.max(0.085, wide * 0.6);
    out.push(ball(WHITE, x + 0.055, 0.25, z, 0.062, 0.062, 0.062, 10, 7), ball(BLACK, x + 0.082, 0.297, z * 0.97, 0.028, 0.022, 0.028, 7, 5));
  }
  return out;
}

// ---- legs, key, turret

/** reach: how far from the middle line the feet stand */
function legs(rx: number, ry: number, reach: number): [BufferGeometry, BufferGeometry] {
  const sets: [BufferGeometry[], BufferGeometry[]] = [[], []];
  for (const side of [1, -1])
    for (let i = 0; i < 3; i++) {
      const x = rx * (0.5 - i * 0.52), lean = (1 - i) * 0.06;
      const hip = v(x, 0.13, side * ry * 0.6), knee = v(x + lean * 0.6, 0.19, side * (ry + (reach - ry) * 0.6)), foot = v(x + lean * 1.8, 0.025, side * reach);
      // Three feet stay on the desk: front and back of one side with the middle of the other
      sets[(i + (side > 0 ? 0 : 1)) % 2]!.push(bar('#6f6888', hip, knee, 0.04), bar('#a7a1c0', knee, foot, 0.036, 0.028), ball(TIN, foot.x, foot.y, foot.z, 0.042, 0.027, 0.042, 6, 4));
    }
  return [merge(sets[0]), merge(sets[1])];
}
/** A brass key that sticks out at the back, turns around its shaft (the x axis at y = 0) */
function key(back: number): BufferGeometry {
  const list = [bar(BRASS, v(back + 0.06, 0, 0), v(back - 0.08, 0, 0), 0.028, 0.028, 6, false)];
  for (const side of [1, -1]) {
    list.push(paint(new TorusGeometry(0.052, 0.024, 5, 10).rotateX(Math.PI / 2).translate(back - 0.115, 0, side * 0.066), BRASS));
  }
  list.push(ball(BRASS, back - 0.09, 0, 0, 0.038, 0.038, 0.045, 7, 5));
  return merge(list).translate(-back, 0, 0);
}
function turret(color: string): BufferGeometry {
  const dome = tint(color, 0.2);
  return merge([
    paint(new CylinderGeometry(0.175, 0.19, 0.07, 16, 1, true).translate(0, 0.29, 0), tint(color, -0.5)),
    paint(new SphereGeometry(0.168, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.82, 1).translate(0, 0.323, 0), dome),
    ball(BRASS, -0.02, 0.462, 0, 0.042, 0.022, 0.042, 8, 5),
    bar(tint(color, -0.1), v(0.08, BARREL, 0), v(MUZZLE - 0.11, BARREL, 0), 0.064, 0.064, 9),
    // The muzzle: a collar of light tin with a dark bore
    bar(TIN, v(MUZZLE - 0.12, BARREL, 0), v(MUZZLE, BARREL, 0), 0.094, 0.094, 12),
    paint(new RingGeometry(0.052, 0.094, 12).rotateY(Math.PI / 2).translate(MUZZLE, BARREL, 0), TIN),
    paint(new CircleGeometry(0.052, 12).rotateY(Math.PI / 2).translate(MUZZLE, BARREL, 0), BLACK),
    paint(new CircleGeometry(0.094, 12).rotateY(-Math.PI / 2).translate(MUZZLE - 0.12, BARREL, 0), TIN),
  ]);
}

// ---- what only one kind has

/** A flat piece of tin in x/z, cut along a smooth outline around a middle point */
function sheet(color: string, points: readonly (readonly [number, number])[], middle: readonly [number, number], y: number, lift: number, side: number, alpha = 1): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => v(x, 0, z)), true).getPoints(28).slice(0, -1);
  const far = Math.max(...curve.map((p) => Math.abs(p.z)));
  const at = (x: number, z: number): number[] => [x, y + (lift * Math.abs(z)) / far, z * side];
  const pos: number[] = [...at(...middle)], index: number[] = [];
  for (const p of curve) pos.push(...at(p.x, p.z));
  curve.forEach((_, i) => {
    const a = 1 + i, b = 1 + ((i + 1) % curve.length);
    // Both faces up: the sheet is only ever seen from above
    const [p, q] = [curve[i]!, curve[(i + 1) % curve.length]!], turn = ((p.z - middle[1]) * (q.x - middle[0]) - (p.x - middle[0]) * (q.z - middle[1])) * side;
    index.push(0, ...(turn > 0 ? [a, b] : [b, a]));
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(index);
  // Bent like a real wing: a flat piece would mirror the lamp all over and turn white
  const normal: number[] = [0, 1, 0];
  for (const p of curve) {
    const n = v(p.x - middle[0], 0, (p.z - middle[1]) * side).normalize().multiplyScalar(0.7).setY(1).normalize();
    normal.push(n.x, n.y, n.z);
  }
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  return paint(g, color, alpha);
}
/** A line of tin along the edge of a sheet or as a vein */
const wire = (color: string, points: readonly Vector3[], r: number, closed = false, steps = 24): BufferGeometry =>
  paint(new TubeGeometry(new CatmullRomCurve3([...points], closed), steps, r, 4, closed), color);

function base(corners: number, r: number, color: string): BufferGeometry[] {
  return [
    paint(new CylinderGeometry(r - 0.05, r, 0.09, corners, 1, false).toNonIndexed(), color),
    paint(new CylinderGeometry(r - 0.13, r - 0.11, 0.05, corners, 1, false).toNonIndexed().translate(0, 0.07, 0), tint(color, 0.3)),
  ].map((g) => {
    // Flat faces: the corners must show
    g.computeVertexNormals();
    g.setIndex([...Array(g.getAttribute('position').count).keys()]);
    return g.translate(0, 0.045, 0);
  });
}

interface Look {
  shell: Case;
  /** Feet from the middle line, null: it has none */
  reach: number | null;
  headX?: number;
  headWide?: number;
  extra?: (color: string, s: Case) => BufferGeometry[];
  clear?: true;
}
const spots = (s: Case, color: string, at: readonly (readonly [number, number])[], r: number): BufferGeometry[] => at.map(([x, z]) => dot(s, color, x, z, r));

const LOOKS: Record<Who, Look> = {
  player: {
    shell: { rx: 0.42, ry: 0.355, h: 0.19, round: 2.1 }, reach: 0.5,
    extra: (_, s) => spots(s, BLACK, [[-0.24, 0.17], [-0.24, -0.17], [0.07, 0.25], [0.07, -0.25], [-0.36, 0]], 0.068),
  },
  // A drawing pin: it stands where it is
  tack: { shell: { rx: 0.31, ry: 0.3, h: 0.17, round: 2 }, reach: null, headX: 0.3, extra: (c) => base(24, 0.49, tint(c, -0.28)) },
  // Boxy, with one broad band
  crank: { shell: { rx: 0.42, ry: 0.33, h: 0.18, round: 3.6, stripes: [-0.2], wide: 0.055 }, reach: 0.48 },
  // A ball with dots
  crumb: {
    shell: { rx: 0.39, ry: 0.39, h: 0.24, round: 2 }, reach: 0.5,
    extra: (_, s) => spots(s, '#fff3d6', [0, 1, 2, 3, 4, 5].map((i) => [Math.cos(i * 1.05 + 0.5) * 0.27, Math.sin(i * 1.05 + 0.5) * 0.27] as const), 0.055),
  },
  needle: {
    shell: { rx: 0.49, ry: 0.17, h: 0.15, round: 1.6 }, reach: 0.34, headX: 0.45, headWide: 0.11,
    extra: (c) => [paint(new ConeGeometry(0.055, 0.2, 7).rotateZ(Math.PI / 2).translate(-0.53, RIM + 0.02, 0), tint(c, -0.4))],
  },
  // Three bulges and three light stripes
  trio: { shell: { rx: 0.43, ry: 0.37, h: 0.18, round: 2.4, lobes: 3, stripes: [-0.27, -0.04, 0.21], stripe: '#ffe1d6', wide: 0.04 }, reach: 0.51 },
  // Cut like a gem, on six corners
  prism: {
    shell: { rx: 0.3, ry: 0.3, h: 0.14, round: 2, seam: false }, reach: null, headX: 0.29,
    extra: (c) => [
      ...base(6, 0.54, tint(c, -0.45)),
      ...[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2;
        return ball('#d9fffa', Math.cos(a) * 0.39, 0.13, Math.sin(a) * 0.39, 0.05, 0.04, 0.05, 4, 2);
      }),
    ],
  },
  hornet: {
    shell: { rx: 0.43, ry: 0.24, h: 0.18, round: 1.8, stripes: [-0.24, -0.04, 0.16], stripe: BLACK, wide: 0.048 }, reach: 0.4, headX: 0.39, headWide: 0.13, clear: true,
    extra: () => {
      const out = [paint(new ConeGeometry(0.05, 0.18, 7).rotateZ(Math.PI / 2).translate(-0.47, RIM + 0.03, 0.001), BLACK)];
      // Long narrow wings swept back, after everything solid so that it shows through
      const rimOf = [[0.1, 0.12], [-0.06, 0.37], [-0.34, 0.54], [-0.57, 0.51], [-0.46, 0.33], [-0.18, 0.14]] as const;
      for (const side of [1, -1]) {
        const at = (x: number, z: number): Vector3 => v(x, 0.265 + z * 0.12, z * side);
        out.push(wire('#f4fbff', rimOf.map(([x, z]) => at(x, z)), 0.013, true), wire('#cfe2f5', [at(0.04, 0.14), at(-0.22, 0.34), at(-0.48, 0.47)], 0.008, false, 8));
      }
      for (const side of [1, -1]) out.push(sheet('#cfe9ff', rimOf, [-0.25, 0.32], 0.265, 0.07, side, 0.4));
      return out;
    },
  },
  moth: {
    shell: { rx: 0.38, ry: 0.15, h: 0.16, round: 2 }, reach: 0.34, headX: 0.33, headWide: 0.12,
    extra: (c) => {
      const out: BufferGeometry[] = [];
      for (const side of [1, -1]) {
        out.push(
          sheet(tint(c, -0.18), [[0.22, 0.08], [0.34, 0.38], [0.22, 0.6], [-0.05, 0.54], [-0.1, 0.24], [-0.04, 0.08]], [0.09, 0.3], 0.175, 0.07, side),
          sheet(tint(c, -0.4), [[-0.06, 0.08], [-0.1, 0.36], [-0.28, 0.54], [-0.47, 0.4], [-0.38, 0.14]], [-0.24, 0.28], 0.16, 0.05, side),
          ball('#3a2f57', 0.1, 0.228, side * 0.42, 0.085, 0.015, 0.085, 10, 4), ball('#ffd98a', 0.1, 0.24, side * 0.42, 0.038, 0.012, 0.038, 8, 4),
          ball('#4b3f6b', -0.29, 0.205, side * 0.36, 0.055, 0.012, 0.055, 8, 4),
          // Feelers with a tuft at the end
          wire('#efe9fa', [v(0.38, 0.22, side * 0.05), v(0.52, 0.29, side * 0.12), v(0.58, 0.28, side * 0.23)], 0.012, false, 8),
          ball('#efe9fa', 0.58, 0.28, side * 0.23, 0.04, 0.025, 0.04, 6, 4),
        );
      }
      return out;
    },
  },
  stag: {
    shell: { rx: 0.4, ry: 0.37, h: 0.18, round: 2.8, stripes: [0.2], stripe: '#b89cff', wide: 0.035 }, reach: 0.53, headX: 0.4, headWide: 0.21,
    extra: () => {
      const out: BufferGeometry[] = [];
      for (const side of [1, -1]) {
        const jaw = [v(0.42, 0.17, side * 0.16), v(0.58, 0.18, side * 0.31), v(0.73, 0.18, side * 0.27), v(0.79, 0.18, side * 0.09)];
        out.push(
          wire('#9a7fd6', jaw, 0.047, false, 14),
          ball('#d9c9ff', 0.79, 0.18, side * 0.09, 0.048, 0.048, 0.048, 6, 5),
          bar('#d9c9ff', v(0.65, 0.18, side * 0.3), v(0.63, 0.18, side * 0.14), 0.033, 0.006, 5, false),
        );
      }
      return out;
    },
  },
};

export function buildShapes(who: Who, color: string): Shapes {
  const look = LOOKS[who], s = look.shell, x = look.headX ?? s.rx * 0.9;
  const body = [wingCase(s, color), ...rim(s, color), ...head(x, look.headWide ?? 0.165, color)];
  // Last, so that what one can see through is drawn over the rest
  body.push(...(look.extra?.(color, s) ?? []));
  return {
    body: merge(body),
    legs: look.reach === null ? null : legs(s.rx, s.ry, look.reach),
    key: key(-s.rx),
    turret: turret(color),
    clear: !!look.clear,
  };
}
export const keyAt = (who: Who): number => -LOOKS[who].shell.rx;

// ---- what a player has left, marked on the desk around them

/** One place for every shell, clockwise from the top (-z). MID: how far a place is from the middle of the beetle, beyond its muzzle. */
export const PLACE = (Math.PI * 2) / PLAYER.most, FIRST = -Math.PI / 2 + PLACE / 2, MID = 0.75;
/** Between two places, in radians at the middle of the ring */
const GAP = 0.17, EDGE = 0.026;
/** A ring in x/y turned flat onto the desk */
const flat = (from: number, to: number, around: number, start = 0, length = Math.PI * 2): BufferGeometry =>
  new RingGeometry(from, to, around, 1, start, length).rotateX(-Math.PI / 2);
/**
 * The first place with its own middle at 0/0, so that it can grow and shrink where it is. A black edge lies under a white
 * face: the colour of an instance tints the face and leaves the edge black, which keeps it readable on any ground.
 */
export function buildPlace(): BufferGeometry {
  // Turned flat the angles of a ring run the other way round
  const arc = (from: number, to: number, spare: number, color: string): BufferGeometry =>
    paint(flat(from, to, 9, -(FIRST + PLACE / 2 - spare), PLACE - spare * 2), color);
  return merge([arc(MID - 0.062 - EDGE, MID + 0.062 + EDGE, GAP / 2 - EDGE / MID, '#000000'), arc(MID - 0.062, MID + 0.062, GAP / 2, WHITE)])
    .translate(-Math.cos(FIRST) * MID, 0, -Math.sin(FIRST) * MID);
}

/** Where the caps lie: side by side below the ring, so far from the middle and from each other */
export const CAP_Z = 1.01, CAP_APART = 0.33;
const CAP = 0.14;
/** A small bottle cap, as the mines are. Its one morph target is the used one: only the outline is left of it. */
export function buildCap(): BufferGeometry {
  const layers = (used: boolean): BufferGeometry => {
    const teeth = flat(CAP * 0.8, CAP, 24), at = teeth.getAttribute('position');
    // Every other corner of the outer edge stands back
    for (let i = 25; i < at.count; i += 2) at.setXYZ(i, at.getX(i) * 0.86, 0, at.getZ(i) * 0.86);
    return merge([
      paint(teeth, '#1a0d10'),
      paint(flat(used ? CAP * 0.6 : 0.001, CAP * 0.8, 24), '#e2452c'),
      paint(flat(0.001, used ? 0.0015 : CAP * 0.34, 24), '#ffd9a0'),
    ]);
  };
  const full = layers(false), used = layers(true);
  full.morphAttributes.position = [used.getAttribute('position')];
  used.dispose();
  return full;
}
