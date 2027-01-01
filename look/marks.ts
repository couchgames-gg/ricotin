/**
 * Around the tank of a player: shells left as a ring, mines left or the sign of the rocket below it (for people as a round sign that fills while the rocket loads), the armour as a plate before the hull,
 * and with several players the number of the seat above it. Those of bots are thinner and fainter, so that people find theirs.
 */
import { BufferAttribute, type BufferGeometry, CircleGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, RingGeometry, Shape, ShapeGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARMOUR_FRONT } from '../core/content';
import { halfOf, platesOf, turnedTo, type ShieldWay } from '../core/shield';
import { kitOf, loadedOf, MAGAZINE_FADE, minesLeft, shotsLeft, type Frame } from '../core/frame';
import type { Pose } from '../scene/parts';
import { EGG, isDark, LOAD, MISSILE, placeAngle, UPRIGHT } from './plain';

/** What has a sign of its own beside a tank, instead of mines */
type Loaded = 'rocket' | 'straight' | 'launcher';

/** How far the ring is from the middle of the tank, beyond its gun */
export const MID = 0.75;
/** Where the mines lie: side by side below the ring, so far from the middle and from each other */
const CAP_Z = 1.01, CAP_APART = 0.3, CAP = 0.125, BADGE_X = -0.64, BADGE_Z = -0.64, BADGE = 0.15;
const SEATS = 8, MOST_MINES = 4;
/** From so many people on the numbers are larger: eight colours are too many to go by, and a number has to be read from the couch */
const CROWD = 5, LARGE = 1.75, FURTHER = 1.12;
/** How far the plate is from the middle of the tank, half its width and that of its dark edge */
const PLATE = 0.56, PLATE_HALF = 0.036, PLATE_RIM = 0.02, /** From one plate to the one before it, for every further hit that a shield holds */ LAYER = 0.1;
/** Seconds the two halves of a plate fly off */
const BREAK = 0.6;
/** The dashed circle around a tank that stands still because its crew steers */
const IDLE = 0.5, IDLE_DASHES = 10;
const QUIET = 0.5, QUIET_BAND = 0.55;
const DIM = 0.2, SMALL = 0.84, POP = 0.35, SPENT = 0.5;
/** Half the width of the ring, of its dark edge, and the gap between two places in radians */
const BAND = 0.036, RIM = 0.018, GAP = 0.15;
const WHITE = new Color('#ffffff'), STEEL = new Color('#b9d4f2'), GREY = new Color('#8b8a86'), BLACK = new Color('#17100a');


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
    const shape = new Shape();
    MISSILE.forEach(([x, z], i) => (i ? shape.lineTo(x * grow, z * grow) : shape.moveTo(x * grow, z * grow)));
    shape.closePath();
    return tint(new ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y, 0), shade);
  };
  return join([outline(1.22, 0, 0), outline(1, 1, 0.0005), ...(used ? [outline(0.62, 0, 0.001)] : [])]);
}

/** The straight rocket or the grenade, see UPRIGHT and EGG: ready in the colour of the player, otherwise hollow */
function buildUpright(points: typeof UPRIGHT, used: boolean): BufferGeometry {
  const outline = (grow: number, shade: number, y: number): BufferGeometry => {
    const shape = new Shape();
    // A shape lies with its y away from the camera once it is turned flat
    points.forEach(([x, z], i) => (i ? shape.lineTo(x * grow, -z * grow) : shape.moveTo(x * grow, -z * grow)));
    shape.closePath();
    return tint(new ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y, 0), shade);
  };
  return join([outline(1.22, 0, 0), outline(1, 1, 0.0005), ...(used ? [outline(0.58, 0, 0.001)] : [])]);
}

const SIGNS: Record<Loaded, (used: boolean) => BufferGeometry> = { rocket: buildSign, straight: (used) => buildUpright(UPRIGHT, used), launcher: (used) => buildUpright(EGG, used) };

/** The sign inside the round one, nose away from the camera. ready: black on the filled disc, otherwise a dim outline */
function buildInside(second: Loaded, ready: boolean): BufferGeometry {
  const g = second === 'rocket' ? buildSign(!ready).rotateY(Math.PI / 2) : SIGNS[second](!ready);
  const colors = g.getAttribute('color') as BufferAttribute;
  for (let i = 0; i < colors.array.length; i++) colors.array[i] = colors.array[i]! * (ready ? 0 : 0.8);
  return g.scale(1.15, 1, 1.15).translate(0, 0.002, 0);
}
/** Loading or in flight: a dark disc with a dim track around it */
const buildWaiting = (second: Loaded): BufferGeometry =>
  join([disc(LOAD.r + 0.035, 0, 0), disc(LOAD.r, 0.16, 0.0005), disc(LOAD.r - LOAD.band, 0, 0.001), buildInside(second, false)]);
/** Ready: the whole disc in the colour of the player */
const buildReady = (second: Loaded): BufferGeometry => join([disc(LOAD.r + 0.035, 0, 0), disc(LOAD.r, 1, 0.0005), buildInside(second, true)]);
const circle = (from: number, to: number): BufferGeometry => tint(new RingGeometry(from, to, 32).rotateX(-Math.PI / 2), 1);
/** One step of the ring that fills, the first one clockwise from the top */
const STEPS = 24;
const buildStep = (): BufferGeometry =>
  tint(new RingGeometry(LOAD.r - LOAD.band, LOAD.r, 3, 1, Math.PI / 2 - (Math.PI * 2) / STEPS, (Math.PI * 2) / STEPS).rotateX(-Math.PI / 2).translate(0, 0.003, 0), 1);

/** A plate that covers the front of the hull as far as the armour holds, or one half of it. Looks along +x. */
function buildPlate(from: number, to: number, r = PLATE): BufferGeometry {
  const arc = (half: number, spare: number, shade: number, y: number): BufferGeometry =>
    tint(new RingGeometry(r - half, r + half, 16, 1, from + spare, to - from - spare * 2).rotateX(-Math.PI / 2).translate(0, y, 0), shade);
  // Three pieces of plate, riveted side by side
  const step = (to - from) / Math.max(1, Math.round((to - from) / (ARMOUR_FRONT * 2 / 3)));
  const faces: BufferGeometry[] = [];
  for (let a = from; a < to - 0.01; a += step) faces.push(tint(new RingGeometry(r - PLATE_HALF, r + PLATE_HALF, 6, 1, a + 0.02, step - 0.04).rotateX(-Math.PI / 2).translate(0, 0.0005, 0), 1));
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
/** The bars of a number, for a badge of this size */
function digit(n: number, shade: number): BufferGeometry[] {
  const w = BADGE * 0.72, h = BADGE * 0.6, thick = BADGE * 0.17;
  return AT.filter((_, i) => BARS[n]![i] === '1').map(([x, z, upright]) =>
    tint(new PlaneGeometry(upright ? thick : w, upright ? h : thick).rotateX(-Math.PI / 2).translate(x * w, 0.001, z * h), shade));
}
/** The number of a seat on a disc: told apart by shape, for those who cannot tell the colours apart */
const buildBadge = (n: number): BufferGeometry => join([disc(BADGE, 0, 0), disc(BADGE * 0.86, 1, 0.0005), ...digit(n, 0)]);
/** With many people disc and number are apart: on a dark colour the number is white */
const buildDisc = (): BufferGeometry => join([disc(BADGE * 1.08, 0, 0), disc(BADGE * 0.96, 1, 0.0005)]);

/** What is remembered about the marks of one tank, to flash what changes */
export interface Marked { shots: number; mines: number; flash: Float32Array; /** Hits that the shield held */ layers: number; /** How much further it reached than usual */ wide: number; /** Seconds the plate still flies, how far from the tank it was, which way it was turned, and what kind it is */ broke: number; off: number; turned: number; way: ShieldWay; idle: number; /** Seconds the rocket that has just become ready still flashes */ ready: number }
const FLASHES = 16;
export const marked = (): Marked => ({ shots: -1, mines: -1, flash: new Float32Array(FLASHES + MOST_MINES), layers: 0, wide: 1, broke: 0, off: PLATE, turned: 0, way: 'front', idle: 0, ready: 0 });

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

  /** The plate turns with the hull, or with the turret, see core/shield.ts. Once it has taken its hit it breaks in two and is gone, and with two of them both do. */
  function armour(v: Marked, p: Pose, layers: number, wide: number, way: ShieldWay, bot: boolean, dt: number): void {
    if (layers < v.layers && v.way === way) { v.broke = BREAK; v.off = PLATE + LAYER * layers; }
    if (v.way !== way) { v.way = way; if (!layers) v.broke = 0; }
    if (layers > v.layers) v.broke = 0;
    v.layers = layers;
    const material = bot ? faint : full, q = bot ? '-quiet' : '', half = halfOf(way, wide), plates = platesOf(way), kind = (way === 'both' ? '-both' : '') + (wide > 1 ? '-wide' : '');
    if (layers) {
      v.turned = turnedTo(way, p.hull, p.horn);
      spot.makeRotationY(-v.turned).setPosition(p.x, 0.02, p.z);
      for (let i = 0; i < layers; i++) put(many('armour' + kind + (i ? `-${i + 1}` : '') + q, () => join(plates.map((a) => buildPlate(a - half, a + half, PLATE + LAYER * i))), SEATS, material), STEEL);
    }
    if (v.broke <= 0) return;
    const gone = 1 - v.broke / BREAK;
    v.broke -= dt;
    for (const plate of plates) for (const side of [-1, 1]) {
      // RingGeometry turns the other way from the rules: a positive angle of its own lies on the left of the hull
      const turned = v.turned + plate, middle = turned - side * half / 2, out = gone * 0.4, left = 1 - gone * gone;
      const x = p.x + Math.cos(middle) * (v.off + out), z = p.z + Math.sin(middle) * (v.off + out);
      spot.makeRotationY(-turned - side * gone * 1.4).scale(size.set(left, 1, left));
      // Turned about the middle of the half, not about that of the tank
      const own = side * half / 2, back = new Vector3(Math.cos(own) * PLATE, 0, -Math.sin(own) * PLATE).applyMatrix4(spot);
      spot.setPosition(x - back.x, 0.02, z - back.z);
      put(many('armour-half' + side + kind + q, () => buildPlate(side < 0 ? -half : 0, side < 0 ? 0 : half), SEATS * plates.length, material), shade.copy(STEEL).lerp(WHITE, 1 - gone));
    }
  }

  /** The round sign of a person's rocket: filling while it loads, filled and rimmed once ready, with a short flash */
  function sign(v: Marked, p: Pose, color: Color, second: Loaded, loaded: number, dt: number): void {
    const now = v.ready > 0 ? Math.abs(Math.sin((v.ready / LOAD.flash) * Math.PI * 3)) : 0, grown = 1 + now * 0.35;
    const at = (s: number): Matrix4 => spot.makeScale(s, 1, s).setPosition(p.x, 0.017, p.z + LOAD.z);
    at(grown);
    if (loaded < 1) {
      put(many('load-wait-' + second, () => buildWaiting(second), SEATS), color);
      const steps = many('load-steps', buildStep, SEATS * STEPS);
      steps.renderOrder = 12;
      for (let i = 0; i < Math.floor(loaded * STEPS); i++) {
        spot.makeRotationY((-i * Math.PI * 2) / STEPS).setPosition(p.x, 0.017, p.z + LOAD.z);
        // Paler than the sign, so that it stands out on the dark disc
        put(steps, shade.copy(color).lerp(WHITE, 0.45));
      }
      return;
    }
    put(many('load-ready-' + second, () => buildReady(second), SEATS), shade.copy(color).lerp(WHITE, now));
    put(many('load-rim', () => circle(LOAD.r + 0.012, LOAD.r + 0.045), SEATS), WHITE);
    if (v.ready <= 0) return;
    at(1.2 + (1 - v.ready / LOAD.flash) * 1.1);
    put(many('load-burst', () => circle(LOAD.r, LOAD.r + 0.035), SEATS), WHITE);
    v.ready -= dt;
  }

  return {
    start(): void { for (const mesh of made.values()) mesh.count = 0; },
    add(v: Marked, p: Pose, color: Color, frame: Frame, dt: number): void {
      const seat = -1 - p.who, load = kitOf(frame, seat), bot = !!frame.crew?.[seat]?.bot;
      const material = bot ? faint : full, q = bot ? '-quiet' : '', second = load.second ?? 'mine', rocket = second !== 'mine';
      const small = { mine: buildMine, ...SIGNS }[second];
      let shots = load.shots, left = load.mines;
      for (const t of frame.tanks) if (t[0] === p.id) { shots = shotsLeft(t); left = minesLeft(t); }
      changed(v, 0, v.shots, shots, dt);
      changed(v, FLASHES, v.mines, left, dt);
      if (rocket && v.mines === 0 && left > 0) v.ready = LOAD.flash;
      if (!left) v.ready = 0;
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
      // People get the large round sign for their rocket, bots keep the small one
      const large = second !== 'mine' && !bot;
      if (large) sign(v, p, color, second, loadedOf(frame, seat) ?? left, dt);
      const places = large ? 0 : rocket ? 1 : Math.min(MOST_MINES, Math.max(load.mines, left));
      for (let i = 0; i < places; i++) {
        const now = flashing(v, FLASHES + i, dt), ready = i < left, s = (1 + now * POP) * (bot ? 0.8 : 1);
        spot.makeScale(s, 1, s).setPosition(p.x + (i - (places - 1) / 2) * CAP_APART, 0.016, p.z + CAP_Z);
        shade.copy(color);
        if (!ready) shade.multiplyScalar(SPENT);
        const name = 'mines' + (rocket ? '-' + second : '') + (ready ? '' : '-used') + q;
        put(many(name, () => small(!ready), SEATS * MOST_MINES, material), shade.lerp(WHITE, now));
      }
      armour(v, p, frame.armoured?.includes(p.id) ? 1 + (frame.spare?.filter((id) => id === p.id).length ?? 0) : 0, load.wide ?? 1, frame.shield ?? 'front', bot, dt);
      if (frame.steering?.includes(p.id)) {
        v.idle += dt;
        // It breathes slowly and does not turn: nothing is going on here
        const s = 1 + 0.035 * Math.sin(v.idle * 2.4);
        spot.makeScale(s, 1, s).setPosition(p.x, 0.018, p.z);
        put(many('rings-steering' + q, buildIdle, SEATS, material), shade.copy(color).lerp(GREY, 0.45));
      }
      // Alone there is nobody to be told apart from
      if (frame.tanks.filter((t) => t[1] < 0).length < 2 || seat >= SEATS) return;
      const name = 'badge-' + (seat + 1) + q;
      if (!bot && (frame.crew?.filter((c) => c && !c.bot).length ?? 0) >= CROWD) {
        spot.makeScale(LARGE, 1, LARGE).setPosition(p.x + BADGE_X * FURTHER, 0.018, p.z + BADGE_Z * FURTHER);
        put(many(name + '-large', buildDisc, 1), color);
        const digits = many('badge-digit-' + (seat + 1), () => join(digit(seat + 1, 1)), 1);
        digits.renderOrder = 12;
        put(digits, isDark('#' + color.getHexString()) ? WHITE : BLACK);
        return;
      }
      const s = bot ? 0.8 : 1;
      spot.makeScale(s, 1, s).setPosition(p.x + BADGE_X, 0.018, p.z + BADGE_Z);
      put(many(name, () => buildBadge(seat + 1), 1, material), color);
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
