/**
 * Around the tank of a player: shells left as a ring, mines left or the sign of the rocket below it, the armour as a plate before the hull,
 * and with several players the number of the seat above it. Those of bots are thinner and fainter, so that people find theirs.
 */
import { BufferAttribute, type BufferGeometry, CircleGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, RingGeometry, Shape, ShapeGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARMOUR_FRONT } from '../core/content';
import { kitOf, MAGAZINE_FADE, minesLeft, shotsLeft, type Frame } from '../core/frame';
import type { Pose } from '../scene/parts';
import { placeAngle, UPRIGHT } from './plain';

/** How far the ring is from the middle of the tank, beyond its gun */
export const MID = 0.75;
/** Where the mines lie: side by side below the ring, so far from the middle and from each other */
const CAP_Z = 1.01, CAP_APART = 0.3, CAP = 0.125, BADGE_X = -0.64, BADGE_Z = -0.64, BADGE = 0.15;
const SEATS = 8, MOST_MINES = 4;
/** How far the plate is from the middle of the tank, half its width and that of its dark edge */
const PLATE = 0.56, PLATE_HALF = 0.036, PLATE_RIM = 0.02;
/** Seconds the two halves of a plate fly off */
const BREAK = 0.6;
/** The dashed circle around a tank that stands still because its crew steers */
const IDLE = 0.5, IDLE_DASHES = 10;
const QUIET = 0.5, QUIET_BAND = 0.55;
const DIM = 0.2, SMALL = 0.84, POP = 0.35, SPENT = 0.5;
/** Half the width of the ring, of its dark edge, and the gap between two places in radians */
const BAND = 0.036, RIM = 0.018, GAP = 0.15;
const WHITE = new Color('#ffffff'), STEEL = new Color('#b9d4f2'), GREY = new Color('#8b8a86');


function tint<T extends BufferGeometry>(g: T, shade: number): T {
  g.setAttribute('color', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(shade), 3));
  return g;
}
function join(layers: BufferGeometry[]): BufferGeometry {
  const made = mergeGeometries(layers)!;
  layers.forEach((g) => g.dispose());
  return made;
}

/** One place of a ring of n with its own middle at 0/0: a white face on a dark edge, the colour of the instance tints the face */
function buildPlace(n: number, thin = 1): BufferGeometry {
  const step = (Math.PI * 2) / n, first = placeAngle(0, n), parts = Math.ceil(step * 8) + 4;
  const arc = (half: number, spare: number, shade: number, y: number): BufferGeometry =>
    tint(new RingGeometry(MID - half, MID + half, parts, 1, -(first + step / 2 - spare), step - spare * 2).rotateX(-Math.PI / 2).translate(0, y, 0), shade);
  const band = BAND * thin, rim = RIM * thin;
  return join([arc(band + rim, GAP / 2 - rim / MID, 0, 0), arc(band, GAP / 2, 1, 0.0005)]).translate(-Math.cos(first) * MID, 0, -Math.sin(first) * MID);
}

const disc = (radius: number, shade: number, y: number): BufferGeometry => tint(new CircleGeometry(radius, 24).rotateX(-Math.PI / 2).translate(0, y, 0), shade);

/** A mine seen from above. The used one: only the outline is left of it. */
const buildMine = (used: boolean): BufferGeometry => join([disc(CAP, 0, 0), disc(CAP * 0.78, 1, 0.0005), disc(used ? CAP * 0.62 : CAP * 0.34, 0, 0.001)]);

/** A small wire guided rocket seen from above, nose to the right: ready in the colour of the player, otherwise hollow */
function buildSign(used: boolean): BufferGeometry {
  const outline = (grow: number, shade: number, y: number): BufferGeometry => {
    const shape = new Shape(), at: readonly (readonly [number, number])[] = [
      [0.2, 0], [0.12, 0.055], [0.02, 0.055], [-0.07, 0.15], [-0.13, 0.15], [-0.1, 0.055], [-0.19, 0.075], [-0.19, -0.075], [-0.1, -0.055], [-0.13, -0.15], [-0.07, -0.15], [0.02, -0.055], [0.12, -0.055]];
    at.forEach(([x, z], i) => (i ? shape.lineTo(x * grow, z * grow) : shape.moveTo(x * grow, z * grow)));
    shape.closePath();
    return tint(new ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y, 0), shade);
  };
  return join([outline(1.22, 0, 0), outline(1, 1, 0.0005), ...(used ? [outline(0.62, 0, 0.001)] : [])]);
}

/** The straight rocket, see UPRIGHT: ready in the colour of the player, otherwise hollow */
function buildUpright(used: boolean): BufferGeometry {
  const outline = (grow: number, shade: number, y: number): BufferGeometry => {
    const shape = new Shape();
    // A shape lies with its y away from the camera once it is turned flat
    UPRIGHT.forEach(([x, z], i) => (i ? shape.lineTo(x * grow, -z * grow) : shape.moveTo(x * grow, -z * grow)));
    shape.closePath();
    return tint(new ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y, 0), shade);
  };
  return join([outline(1.22, 0, 0), outline(1, 1, 0.0005), ...(used ? [outline(0.58, 0, 0.001)] : [])]);
}

/** A plate that covers the front of the hull as far as the armour holds, or one half of it. Looks along +x. */
function buildPlate(from: number, to: number): BufferGeometry {
  const arc = (half: number, spare: number, shade: number, y: number): BufferGeometry =>
    tint(new RingGeometry(PLATE - half, PLATE + half, 16, 1, from + spare, to - from - spare * 2).rotateX(-Math.PI / 2).translate(0, y, 0), shade);
  // Three pieces of plate, riveted side by side
  const step = (to - from) / Math.max(1, Math.round((to - from) / (ARMOUR_FRONT * 2 / 3)));
  const faces: BufferGeometry[] = [];
  for (let a = from; a < to - 0.01; a += step) faces.push(tint(new RingGeometry(PLATE - PLATE_HALF, PLATE + PLATE_HALF, 6, 1, a + 0.02, step - 0.04).rotateX(-Math.PI / 2).translate(0, 0.0005, 0), 1));
  return join([arc(PLATE_HALF + PLATE_RIM, -PLATE_RIM, 0, 0), ...faces]);
}

/** Dashes all around: the tank waits */
function buildIdle(): BufferGeometry {
  const step = (Math.PI * 2) / IDLE_DASHES;
  return join(Array.from({ length: IDLE_DASHES }, (_, i) =>
    [tint(new RingGeometry(IDLE - 0.03, IDLE + 0.03, 4, 1, i * step, step * 0.55).rotateX(-Math.PI / 2), 0),
      tint(new RingGeometry(IDLE - 0.014, IDLE + 0.014, 4, 1, i * step + 0.03, step * 0.55 - 0.06).rotateX(-Math.PI / 2).translate(0, 0.0005, 0), 1)]).flat());
}

/** Which of the seven bars of a digit are lit: top, upper right, lower right, bottom, lower left, upper left, middle */
const BARS = ['', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111'];
const AT: readonly (readonly [x: number, z: number, upright: boolean])[] = [[0, -1, false], [0.5, -0.5, true], [0.5, 0.5, true], [0, 1, false], [-0.5, 0.5, true], [-0.5, -0.5, true], [0, 0, false]];
/** The number of a seat on a disc: told apart by shape, for those who cannot tell the colours apart */
function buildBadge(n: number): BufferGeometry {
  const w = BADGE * 0.72, h = BADGE * 0.6, thick = BADGE * 0.17;
  const bars = AT.filter((_, i) => BARS[n]![i] === '1').map(([x, z, upright]) =>
    tint(new PlaneGeometry(upright ? thick : w, upright ? h : thick).rotateX(-Math.PI / 2).translate(x * w, 0.001, z * h), 0));
  return join([disc(BADGE, 0, 0), disc(BADGE * 0.86, 1, 0.0005), ...bars]);
}

/** What is remembered about the marks of one tank, to flash what changes */
export interface Marked { shots: number; mines: number; flash: Float32Array; armoured: boolean; /** Seconds the plate still flies, and which way the hull looked */ broke: number; hull: number; idle: number }
const FLASHES = 16;
export const marked = (): Marked => ({ shots: -1, mines: -1, flash: new Float32Array(FLASHES + MOST_MINES), armoured: false, broke: 0, hull: 0, idle: 0 });

export function createMarks(group: Group) {
  const full = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const faint = full.clone();
  faint.opacity = QUIET;
  const made = new Map<string, InstancedMesh>();
  /** One mesh for every shape, made when it is first needed. They all share one program. */
  const many = (name: string, geometry: () => BufferGeometry, most: number, material = full): InstancedMesh => {
    let mesh = made.get(name);
    if (mesh) return mesh;
    mesh = new InstancedMesh(geometry(), material, most);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = material === full ? 11 : 10;
    for (let i = 0; i < most; i++) mesh.setColorAt(i, WHITE);
    mesh.count = 0;
    group.add(mesh);
    made.set(name, mesh);
    return mesh;
  };
  const spot = new Matrix4(), size = new Vector3(), shade = new Color();
  const put = (mesh: InstancedMesh, color: Color): void => {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    mesh.setMatrixAt(mesh.count, spot);
    mesh.setColorAt(mesh.count++, color);
  };

  const changed = (v: Marked, first: number, was: number, is: number, dt: number): void => {
    if (was < 0) return;
    for (let i = Math.min(was, is); i < Math.max(was, is); i++) v.flash[first + i] = MAGAZINE_FADE + dt;
  };
  const flashing = (v: Marked, i: number, dt: number): number => Math.min(1, (v.flash[i] = Math.max(0, v.flash[i]! - dt)) / MAGAZINE_FADE);

  /** The plate before the hull turns with it. Once it has taken its hit it breaks in two and is gone. */
  function armour(v: Marked, p: Pose, held: boolean, bot: boolean, dt: number): void {
    if (v.armoured && !held) v.broke = BREAK;
    if (held) v.broke = 0;
    v.armoured = held;
    const material = bot ? faint : full, q = bot ? '-quiet' : '';
    if (held) {
      v.hull = p.hull;
      spot.makeRotationY(-p.hull).setPosition(p.x, 0.02, p.z);
      put(many('armour' + q, () => buildPlate(-ARMOUR_FRONT, ARMOUR_FRONT), SEATS, material), STEEL);
      return;
    }
    if (v.broke <= 0) return;
    const gone = 1 - v.broke / BREAK;
    v.broke -= dt;
    for (const side of [-1, 1]) {
      // RingGeometry turns the other way from the rules: a positive angle of its own lies on the left of the hull
      const middle = v.hull - side * ARMOUR_FRONT / 2, out = gone * 0.4, left = 1 - gone * gone;
      const x = p.x + Math.cos(middle) * (PLATE + out), z = p.z + Math.sin(middle) * (PLATE + out);
      spot.makeRotationY(-v.hull - side * gone * 1.4).scale(size.set(left, 1, left));
      // Turned about the middle of the half, not about that of the tank
      const own = side * ARMOUR_FRONT / 2, back = new Vector3(Math.cos(own) * PLATE, 0, -Math.sin(own) * PLATE).applyMatrix4(spot);
      spot.setPosition(x - back.x, 0.02, z - back.z);
      put(many('armour-half' + side + q, () => buildPlate(side < 0 ? -ARMOUR_FRONT : 0, side < 0 ? 0 : ARMOUR_FRONT), SEATS, material), shade.copy(STEEL).lerp(WHITE, 1 - gone));
    }
  }

  return {
    start(): void { for (const mesh of made.values()) mesh.count = 0; },
    add(v: Marked, p: Pose, color: Color, frame: Frame, dt: number): void {
      const seat = -1 - p.who, load = kitOf(frame, seat), bot = !!frame.crew?.[seat]?.bot;
      const material = bot ? faint : full, q = bot ? '-quiet' : '', second = load.second ?? 'mine', rocket = second !== 'mine';
      const sign = { mine: buildMine, rocket: buildSign, straight: buildUpright }[second];
      let shots = load.shots, left = load.mines;
      for (const t of frame.tanks) if (t[0] === p.id) { shots = shotsLeft(t); left = minesLeft(t); }
      changed(v, 0, v.shots, shots, dt);
      changed(v, FLASHES, v.mines, left, dt);
      v.shots = shots;
      v.mines = left;
      const most = Math.max(1, load.shots, shots), rings = many('rings' + q + '-' + most, () => buildPlace(most, bot ? QUIET_BAND : 1), SEATS * most, material);
      for (let i = 0; i < most; i++) {
        const now = flashing(v, i, dt), ready_ = i < shots, a = placeAngle(i, most), s = (ready_ ? 1 : SMALL) + now * POP;
        spot.makeRotationY((-i * Math.PI * 2) / most).scale(size.set(s, 1, s)).setPosition(p.x + Math.cos(a) * MID, 0.016, p.z + Math.sin(a) * MID);
        shade.copy(color);
        if (!ready_) shade.multiplyScalar(DIM);
        put(rings, shade.lerp(WHITE, now));
      }
      const places = rocket ? 1 : Math.min(MOST_MINES, Math.max(load.mines, left));
      for (let i = 0; i < places; i++) {
        const now = flashing(v, FLASHES + i, dt), ready = i < left, s = (1 + now * POP) * (bot ? 0.8 : 1);
        spot.makeScale(s, 1, s).setPosition(p.x + (i - (places - 1) / 2) * CAP_APART, 0.016, p.z + CAP_Z);
        shade.copy(color);
        if (!ready) shade.multiplyScalar(SPENT);
        const name = 'mines' + (rocket ? '-' + second : '') + (ready ? '' : '-used') + q;
        put(many(name, () => sign(!ready), SEATS * MOST_MINES, material), shade.lerp(WHITE, now));
      }
      armour(v, p, !!frame.armoured?.includes(p.id), bot, dt);
      if (frame.steering?.includes(p.id)) {
        v.idle += dt;
        // It breathes slowly and does not turn: nothing is going on here
        const s = 1 + 0.035 * Math.sin(v.idle * 2.4);
        spot.makeScale(s, 1, s).setPosition(p.x, 0.018, p.z);
        put(many('rings-steering' + q, buildIdle, SEATS, material), shade.copy(color).lerp(GREY, 0.45));
      }
      // Alone there is nobody to be told apart from
      if (frame.tanks.filter((t) => t[1] < 0).length < 2 || seat >= SEATS) return;
      const badge = many('badge-' + (seat + 1) + q, () => buildBadge(seat + 1), 1, material), s = bot ? 0.8 : 1;
      spot.makeScale(s, 1, s).setPosition(p.x + BADGE_X, 0.018, p.z + BADGE_Z);
      put(badge, color);
    },
    finish(): void {
      for (const x of made.values()) x.instanceMatrix.needsUpdate = x.instanceColor!.needsUpdate = true;
    },
    dispose(): void {
      for (const x of made.values()) {
        group.remove(x);
        x.geometry.dispose();
        x.dispose();
      }
      made.clear();
      full.dispose();
      faint.dispose();
    },
  };
}
