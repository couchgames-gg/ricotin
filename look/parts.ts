/**
 * Which part of a tank belongs to each improvement, how the tank turns to show it, and the shader patch that paints that
 * part red while slightly dulling the rest. Used only by the card previews, never by the game on the table.
 *
 * All rules are derived from the geometry of TankShape in metres (divided by SCALE): x forward, y up, +z right.
 */
import { Box3, BufferAttribute, Color, Vector3, type BufferGeometry, type Material, type WebGLProgramParametersWithUniforms } from 'three';
import { PARTS, type PartId, type UpgradeId } from '../core/content';
import { SLOTS, type Piece, type Slot, type TankShape } from './kit';
import { SCALE } from './shapes';

export const HIGHLIGHT_RED = '#ff3b1f';
export const DEFAULT_POSE = { hull: 0.45, horn: 0 } as const;

/** What can be shown on a tank: an improvement of a battle, or a part of the campaign */
export type Lit = UpgradeId | PartId;
const isPart = (id: Lit): id is PartId => (PARTS as readonly string[]).includes(id);

export interface PoseAngle { hull: number; horn: number }
export interface HighlightUniforms {
  uDull: { value: number };
  uLit: { value: Color };
  uLitBy: { value: number };
}

/**
 * Patches one material from dress() so vertices with attribute `part = 1` are painted red while the rest is dulled.
 * Uses its own program cache key so the game's own tank shaders stay untouched.
 */
export function lightable<T extends Material>(m: T): T {
  const base = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  const own: HighlightUniforms = { uDull: { value: 0 }, uLit: { value: new Color(HIGHLIGHT_RED) }, uLitBy: { value: 0 } };
  m.userData.highlight = own;
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    base(shader, renderer);
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float part; varying float vPart;\nvoid main() { vPart = part;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uDull, uLitBy; uniform vec3 uLit; varying float vPart;\nvoid main() {')
      .replace('diffuseColor.rgb = dSurface;', 'float lit = vPart * uLitBy; diffuseColor.rgb = mix(dSurface, uLit * (0.94 + 0.12 * fine.r) * mix(0.45, 1.0, open), lit); dHeight *= 1.0 - lit; dRough = mix(dRough, 0.34, lit);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uLit * lit * 0.16;\n#include <emissivemap_fragment>')
      .replace('#include <tonemapping_fragment>', 'float grey = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11)); gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(gl_FragColor.rgb, vec3(grey) * vec3(1.04, 1.0, 0.92), 0.6) * 0.72, uDull * (1.0 - lit));\n#include <tonemapping_fragment>');
  };
  m.customProgramCacheKey = () => `${key()}-lit`;
  return m;
}

export function setHighlight(materials: Record<Slot, Material>, litBy: number, dull: number): void {
  for (const slot of SLOTS) {
    const own = materials[slot].userData.highlight as HighlightUniforms | undefined;
    if (!own) continue;
    own.uLitBy.value = litBy;
    own.uDull.value = dull;
  }
}

/** Ensures a geometry is non-indexed so every triangle and connected component can carry its own part mask. */
export function flatten(g: BufferGeometry): BufferGeometry {
  return g.index ? g.toNonIndexed() : g;
}

export interface Component {
  indices: number[];
  low: Vector3;
  high: Vector3;
  mid: Vector3;
  size: Vector3;
}

/** Splits a non-indexed geometry into connected primitives (triangles sharing a vertex) in tank metres. */
export function pieces(g: BufferGeometry): Component[] {
  const p = g.getAttribute('position'), n = p.count;
  const up = Int32Array.from({ length: n }, (_, i) => i), seen = new Map<string, number>();
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  for (let i = 0; i < n; i++) {
    if (i % 3) up[root(i)] = root(i - 1);
    const key = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`;
    const prev = seen.get(key);
    if (prev !== undefined) up[root(i)] = root(prev);
    else seen.set(key, i);
  }
  const all = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const r = root(i);
    let list = all.get(r);
    if (!list) all.set(r, (list = []));
    list.push(i);
  }
  const out: Component[] = [];
  const at = new Vector3();
  for (const indices of all.values()) {
    const low = new Vector3(1e9, 1e9, 1e9), high = new Vector3(-1e9, -1e9, -1e9);
    for (const i of indices) {
      at.fromBufferAttribute(p, i);
      low.min(at);
      high.max(at);
    }
    low.divideScalar(SCALE);
    high.divideScalar(SCALE);
    out.push({ indices, low, high, mid: low.clone().add(high).multiplyScalar(0.5), size: high.clone().sub(low) });
  }
  return out;
}

export interface TankMeasures {
  hull: Box3;
  turret: Box3;
  gun: Box3;
  /** The draped deck flag bounds in tank metres, locating the engine deck exactly */
  deck: Box3;
  turretAt: number;
  turretFront: number;
  turretRoof: number;
  turretBodyMinX: number;
  turretBodyLen: number;
  hasBustleBin: boolean;
  trackAt: number;
  sprocketX: number;
  /** Offset along +x in tiles so the middle of hull and gun sits at the origin */
  ahead: number;
}

function pieceBox(piece: Piece): Box3 {
  const b = new Box3();
  for (const [slot, g] of Object.entries(piece)) {
    if (slot === 'decal' || !g) continue;
    g.computeBoundingBox();
    b.union(g.boundingBox!);
  }
  b.min.divideScalar(SCALE);
  b.max.divideScalar(SCALE);
  return b;
}

/** True for the drive sprocket wheel group: on every tank it is the single-axle wheel with steel teeth or pins. */
export function isSprocket(wheel: TankShape['wheels'][number]): boolean {
  return wheel.at.length === 1 && 'steel' in wheel.piece;
}

const measuresCache = new WeakMap<TankShape, TankMeasures>();

export function measure(shape: TankShape): TankMeasures {
  const cached = measuresCache.get(shape);
  if (cached) return cached;
  const hull = pieceBox(shape.hull), turret = pieceBox(shape.turret), gun = pieceBox(shape.gun);
  const deck = new Box3();
  if (shape.hull.decal) {
    shape.hull.decal.computeBoundingBox();
    deck.copy(shape.hull.decal.boundingBox!);
    deck.min.divideScalar(SCALE);
    deck.max.divideScalar(SCALE);
  } else {
    deck.set(new Vector3(hull.min.x + 0.3, hull.max.y - 0.1, -0.9), new Vector3(-1.2, hull.max.y, 0.9));
  }
  const turretAt = shape.turretAt / SCALE;
  const tComps = shape.turret.paint ? pieces(flatten(shape.turret.paint)) : [];
  // Main turret body pieces span both x and z; Cromwell also has a thin roof slab on top of its walls
  const bodyPieces = tComps.filter((c) => c.size.x > 1.2 && c.size.z > 1.0);
  const turretRoof = bodyPieces.reduce((top, c) => Math.max(top, c.high.y), turret.min.y + 0.5);
  const mainBody = bodyPieces.reduce((best, c) => (c.indices.length > best.indices.length ? c : best), tComps[0]!);
  const turretBodyMinX = mainBody ? mainBody.low.x : turret.min.x;
  const turretBodyLen = mainBody ? mainBody.size.x : turret.max.x - turret.min.x;
  const hasBustleBin = tComps.some((c) => c !== mainBody && c.indices.length >= 120 && c.high.x < turretBodyMinX + 0.35 && c.high.y < turretRoof + 0.02);
  const sprocket = shape.wheels.find(isSprocket);
  const sprocketX = sprocket ? sprocket.at[0]![0] / SCALE : 2;
  const maxFront = Math.max(hull.max.x, turretAt + gun.max.x);
  const ahead = ((hull.min.x + maxFront) / 2) * SCALE;
  const m: TankMeasures = {
    hull, turret, gun, deck, turretAt, turretFront: turretAt + turret.max.x, turretRoof,
    turretBodyMinX, turretBodyLen, hasBustleBin, trackAt: shape.trackAt / SCALE, sprocketX, ahead,
  };
  measuresCache.set(shape, m);
  return m;
}

/** Where the tank turns so the highlighted part faces the camera cleanly */
export function poseOf(shape: TankShape, upgrade: Lit | null): PoseAngle {
  if (!upgrade) return DEFAULT_POSE;
  const m = measure(shape);
  switch (upgrade) {
    case 'shell': return { hull: 0.3, horn: 0 };
    case 'bounce': return { hull: 0.3, horn: 0 };
    case 'magazine': return { hull: -1.05, horn: 0 };
    case 'reload': return { hull: 0.42, horn: 0 };
    case 'drive': return { hull: -0.58, horn: 0 };
    case 'turn': return { hull: m.sprocketX > 0 ? 0.22 : -0.22, horn: 0 };
    case 'mine': return { hull: -0.98, horn: 0 };
    case 'blast': return { hull: -0.98, horn: 0 };
    case 'rocket': return { hull: 0.42, horn: 0 };
    case 'homing': return { hull: 0.42, horn: 0 };
    case 'straight': return { hull: 0.3, horn: 0 };
    case 'launcher': return { hull: 0.42, horn: 0 };
    case 'armour': return { hull: 0.78, horn: 0 };
    // What the campaign builds on: the launcher is on the right side, the shells are behind the turret
    case 'tracks': return { hull: 0.32, horn: 0 };
    case 'gun': return { hull: 0.3, horn: 0 };
    case 'loader': return { hull: -0.75, horn: 0 };
    case 'second': return { hull: 0.2, horn: 0 };
    case 'hull': return { hull: 0.72, horn: 0 };
  }
}

type TriTest = (cx: number, cy: number, cz: number, nx: number, ny: number, nz: number) => boolean;
type CompTest = (c: Component, slot: Slot) => boolean;

/** Marks vertices of a non-indexed geometry from component rules and/or triangle-face rules (in tank metres). */
function markGeometry(g: BufferGeometry, slot: Slot, compTest: CompTest | null, triTest: TriTest | null): Float32Array {
  const p = g.getAttribute('position'), n = p.count;
  const part = new Float32Array(n);
  if (slot === 'decal' || (!compTest && !triTest)) return part;
  if (compTest) {
    for (const c of pieces(g)) {
      if (!compTest(c, slot)) continue;
      for (const i of c.indices) part[i] = 1;
    }
  }
  if (triTest) {
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), ab = new Vector3(), ac = new Vector3(), fn = new Vector3();
    for (let i = 0; i < n; i += 3) {
      if (part[i] && part[i + 1] && part[i + 2]) continue;
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1);
      c.fromBufferAttribute(p, i + 2);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      fn.crossVectors(ab, ac);
      const len = fn.length();
      if (len < 1e-12) continue;
      fn.divideScalar(len);
      const cx = (a.x + b.x + c.x) / (3 * SCALE), cy = (a.y + b.y + c.y) / (3 * SCALE), cz = (a.z + b.z + c.z) / (3 * SCALE);
      if (triTest(cx, cy, cz, fn.x, fn.y, fn.z)) part[i] = part[i + 1] = part[i + 2] = 1;
    }
  }
  return part;
}

interface Rule {
  hull?: { comp?: CompTest; tri?: TriTest };
  turret?: { comp?: CompTest; tri?: TriTest };
  gun?: { comp?: CompTest; tri?: TriTest };
  wheels?: (wheel: TankShape['wheels'][number]) => boolean;
}

const ALL: CompTest = () => true;

/** Thin side skirts or track fenders should not light up as frontal armour */
function isFrontArmourPiece(c: Component, slot: Slot, m: TankMeasures): boolean {
  if (slot === 'wood' || slot === 'cloth') return false;
  // Exclude narrow side skirts and fenders outside the main hull body
  if (Math.abs(c.mid.z) > m.trackAt - 0.08 && (c.size.z < 0.1 || c.size.y < 0.25)) return false;
  // Exclude fenders spanning most of the tank length
  if (c.size.x > 2.0) return false;
  return c.low.x > m.turretFront + 0.3 && Math.abs(c.mid.z) < m.trackAt + 0.15;
}

function ruleFor(m: TankMeasures, upgrade: UpgradeId): Rule {
  switch (upgrade) {
    case 'shell':
    case 'bounce':
      return { gun: { comp: ALL } };

    case 'rocket':
    case 'homing':
    case 'straight':
    case 'launcher':
      return { turret: { comp: ALL } };

    case 'turn':
      return { wheels: isSprocket };

    case 'reload':
      return {
        turret: {
          comp: (c, slot) => {
            if (slot === 'steel' && c.size.y > 0.5) return false;
            return c.low.y >= m.turretRoof - 0.05 && c.size.x < 1.2;
          },
          tri: (_cx, cy, _cz, _nx, ny) => ny > 0.75 && cy >= m.turretRoof - 0.06,
        },
      };

    case 'magazine':
      if (m.hasBustleBin) {
        return {
          turret: {
            comp: (c) => c.high.x < m.turretBodyMinX + 0.35 && c.high.y < m.turretRoof + 0.02,
          },
        };
      }
      return {
        turret: {
          comp: (c, slot) => slot !== 'steel' && c.mid.x < m.turretBodyMinX + 0.18 && c.high.y < m.turretRoof + 0.02 && c.size.x < 0.8,
          tri: (cx, cy, _cz, nx, ny) =>
            cy < m.turretRoof - 0.01 && ny < 0.65 && (cx < m.turretBodyMinX + m.turretBodyLen * 0.36 || (nx < -0.18 && cx < m.turretBodyMinX + m.turretBodyLen * 0.48)),
        },
      };

    case 'drive':
      return {
        hull: {
          comp: (c, slot) => {
            if (slot === 'wood' || slot === 'cloth') return false;
            if (c.size.x > 2.2) return false;
            // Engine deck grilles, cooling fans, hatches, side air intakes
            const onDeck = c.high.x < m.deck.max.x + 0.4 && c.low.y >= m.deck.min.y - 0.25 && c.mid.x < m.deck.max.x + 0.15;
            // Rear exhaust pipes, mufflers and filters
            const exhaust = slot === 'steel' && c.mid.x < m.deck.min.x + 0.2 && c.low.y >= m.deck.min.y - 0.85 && c.size.x < 1.2;
            return onDeck || exhaust;
          },
          tri: (cx, cy, cz, nx, ny) =>
            cx <= m.deck.max.x + 0.08 && cx >= m.deck.min.x - 0.45 && cy >= m.deck.min.y - 0.5 && ny > -0.2 && nx > -0.42 && Math.abs(cz) <= m.trackAt + 0.45,
        },
      };

    case 'mine':
    case 'blast':
      return {
        hull: {
          comp: (c, slot) => {
            if (slot === 'wood' || slot === 'cloth') return false;
            if (c.size.x > 1.2) return false;
            return c.mid.x < m.deck.min.x - 0.02 && c.low.y < m.deck.min.y - 0.02;
          },
          tri: (cx, cy, cz, nx) =>
            nx < -0.42 && cx < m.deck.min.x + 0.15 && cy < m.deck.min.y + 0.04 && Math.abs(cz) <= m.trackAt + 0.55,
        },
      };

    case 'armour':
      return {
        hull: {
          comp: (c, slot) => isFrontArmourPiece(c, slot, m),
          tri: (cx, cy, cz, nx) =>
            nx > 0.3 && cx > m.turretFront + 0.45 && cy > m.hull.min.y + 0.02 && Math.abs(cz) <= m.trackAt + 0.28,
        },
      };
  }
}

export interface ShapeMasks {
  hull: Partial<Record<Slot, BufferAttribute>>;
  turret: Partial<Record<Slot, BufferAttribute>>;
  gun: Partial<Record<Slot, BufferAttribute>>;
  wheels: boolean[];
  /** The tracks as well */
  link?: boolean;
}

/** What has been built on for one part: the geometry says so itself, see shape-built.ts */
function madeMasks(shape: TankShape, part: PartId): ShapeMasks {
  const nr = PARTS.indexOf(part) + 1, of = (piece: Piece): Partial<Record<Slot, BufferAttribute>> => Object.fromEntries(Object.entries(piece).map(([slot, g]) => {
    const made = (g as BufferGeometry).getAttribute('made') as BufferAttribute | undefined, n = (g as BufferGeometry).getAttribute('position').count;
    return [slot, new BufferAttribute(Float32Array.from({ length: n }, (_, i) => (made?.getX(i) === nr ? 1 : 0)), 1)];
  }));
  return { hull: of(shape.hull), turret: of(shape.turret), gun: of(shape.gun), wheels: shape.wheels.map(() => false), link: part === 'tracks' };
}

function pieceMasks(piece: Piece, rule?: { comp?: CompTest; tri?: TriTest }): Partial<Record<Slot, BufferAttribute>> {
  const out: Partial<Record<Slot, BufferAttribute>> = {};
  for (const slot of SLOTS) {
    const g = piece[slot];
    if (!g) continue;
    const data = rule ? markGeometry(g, slot, rule.comp ?? null, rule.tri ?? null) : new Float32Array(g.getAttribute('position').count);
    out[slot] = new BufferAttribute(data, 1);
  }
  return out;
}

/**
 * Computes the `part` vertex attributes for all pieces of a non-indexed TankShape for one upgrade (or null for unlit).
 * Every geometry in `shape` should already be flattened via flatten().
 */
export function masksFor(shape: TankShape, upgrade: Lit | null): ShapeMasks {
  if (upgrade && isPart(upgrade)) return madeMasks(shape, upgrade);
  const rule = upgrade ? ruleFor(measure(shape), upgrade) : null;
  return {
    hull: pieceMasks(shape.hull, rule?.hull),
    turret: pieceMasks(shape.turret, rule?.turret),
    gun: pieceMasks(shape.gun, rule?.gun),
    wheels: shape.wheels.map((w) => !!(rule?.wheels && rule.wheels(w))),
  };
}

export interface Spot { on: 'hull' | 'turret' | 'gun'; point: Vector3 }

function litCenter(piece: Piece, masks: Partial<Record<Slot, BufferAttribute>>): Vector3 | null {
  const sum = new Vector3(), at = new Vector3();
  let count = 0;
  for (const slot of SLOTS) {
    if (slot === 'decal') continue;
    const g = piece[slot], mask = masks[slot];
    if (!g || !mask) continue;
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      if (mask.getX(i) < 0.5) continue;
      at.fromBufferAttribute(p, i);
      sum.add(at);
      count++;
    }
  }
  return count ? sum.divideScalar(count) : null;
}

/**
 * Center of the highlighted part in the local space of hull, turret or gun (in tiles),
 * so a thread can start directly on the red part of the tank.
 */
export function spotOf(shape: TankShape, upgrade: Lit | null, masks?: ShapeMasks): Spot | null {
  if (!upgrade) return null;
  const m = masks ?? masksFor(shape, upgrade);
  const gunPt = litCenter(shape.gun, m.gun);
  if (gunPt) return { on: 'gun', point: gunPt };
  const turretPt = litCenter(shape.turret, m.turret);
  if (turretPt) return { on: 'turret', point: turretPt };
  const hullPt = litCenter(shape.hull, m.hull);
  if (hullPt) return { on: 'hull', point: hullPt };
  // The upper run of the right track, towards the front
  if (m.link) return { on: 'hull', point: new Vector3(shape.around * 0.12, shape.path(shape.around * 0.1).y, shape.trackAt) };
  // Wheel highlight (drive sprocket): pick the camera-facing (+z) side
  for (let i = 0; i < shape.wheels.length; i++) {
    if (!m.wheels[i]) continue;
    const w = shape.wheels[i]!;
    const right = w.at.find((a) => a[2] > 0) ?? w.at[0];
    if (right) return { on: 'hull', point: new Vector3(right[0], right[1], right[2]) };
  }
  return null;
}

/** Flattens every geometry of a TankShape in place so it is ready for per-part highlighting. */
export function flattenShape(shape: TankShape): TankShape {
  const flatPiece = (p: Piece): void => {
    for (const slot of SLOTS) {
      const g = p[slot];
      if (!g || !g.index) continue;
      p[slot] = g.toNonIndexed();
      g.dispose();
    }
  };
  flatPiece(shape.hull);
  flatPiece(shape.turret);
  flatPiece(shape.gun);
  flatPiece(shape.link);
  for (const w of shape.wheels) flatPiece(w.piece);
  return shape;
}
