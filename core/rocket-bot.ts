/**
 * How a bot flies the guided missile. At the launch it plans a course of a few long arcs around the walls and flies exactly that.
 * A few times a second it may bend it, gently, never on the last tiles: whoever sees the curve can tell where it will be and shoot it
 * down, step aside or hide. The numbers are ROCKET_PILOT and PILOTS in content.ts.
 */
import { BATTLE, BODY, PILOTS, ROCKET, ROCKET_PILOT, SHELL, TICK, type BotLevel } from './content';
import { COLS, INK, ROWS, flow, stopsShell, stopsTank, type Grid } from './map';
import { next } from './rng';
import type { Threat } from './mind';
import { angleDiff, buildOf, muzzle, sideOf, spares, type Input, type Tank, type World } from './world';

interface Point { x: number; y: number }
interface Pose extends Point { a: number; /** Turning rate, rad/s */ w: number }
/** A piece of the course: a turning rate held for so many steps */
export type Leg = [rate: number, steps: number];
/** Kept on the tank as plain JSON. legs: what is left of the course, end: where it is meant to arrive, wait: steps to the next correction */
export interface Flight { id: number; legs: Leg[]; end: [number, number]; wait: number }
type Pilot = Tank & { flight?: Flight };

/** Tiles in one step */
const GO = ROCKET.speed * TICK;
/** Steps between two looks at a wall along the course */
const SAMPLE = 3;
/** Room to a wall below which a course is given up */
const HARD = 0.22;
/** Turning rates of a leg, as shares of the most */
const RATES = [0, -0.5, 0.5, -1, 1];

/** The place after so many steps at one turning rate, the very sum that stepping one by one gives */
export function along(p: Pose, rate: number, steps: number): Pose {
  const half = (rate * TICK) / 2;
  const chord = Math.abs(half) < 1e-9 ? GO * steps : (GO * Math.sin(half * steps)) / Math.sin(half);
  const a = p.a + half * (steps + 1);
  return { x: p.x + Math.cos(a) * chord, y: p.y + Math.sin(a) * chord, a: p.a + half * 2 * steps, w: rate };
}

const walled = (g: Grid, x: number, y: number, r: number): boolean => {
  const d = r * 0.7;
  return stopsShell(g, x + r, y) || stopsShell(g, x - r, y) || stopsShell(g, x, y + r) || stopsShell(g, x, y - r) ||
    stopsShell(g, x + d, y + d) || stopsShell(g, x - d, y - d) || stopsShell(g, x + d, y - d) || stopsShell(g, x - d, y + d);
};

interface Job {
  g: Grid;
  /** The most it turns, and the most the first leg may differ from what it does now */
  rate: number; gentle: number;
  room: number; lead: number;
  foe: Tank;
  /** What the course must not come near, with the steps from which on that counts */
  keep: { x: number; y: number; r: number; from: number }[];
  /** Steps of flight left, and the fewest a course may take */
  most: number; least: number;
}

/** Cost of one leg for walls, null if it cannot be flown. near: from this many steps on walls are where the foe is, and only a hit counts. */
function flown(j: Job, from: Pose, rate: number, steps: number, before: number): number | null {
  let tight = 0;
  for (let s = Math.min(SAMPLE, steps); s <= steps; s += SAMPLE) {
    const p = along(from, rate, s), at = before + s;
    if (walled(j.g, p.x, p.y, HARD)) return null;
    if (j.keep.some((o) => at >= o.from && (o.x - p.x) ** 2 + (o.y - p.y) ** 2 < o.r * o.r)) return null;
    if (walled(j.g, p.x, p.y, j.room)) tight += 1;  }
  return tight;
}

/** Where the foe is expected after so many seconds, never inside of a wall */
function expected(j: Job, seconds: number): Point {
  const t = Math.min(seconds, 1) * j.lead;
  for (const share of [1, 0.5]) {
    const x = j.foe.x + j.foe.vx * t * share, y = j.foe.y + j.foe.vy * t * share;
    if (!stopsTank(j.g, x, y)) return { x, y };
  }
  return { x: j.foe.x, y: j.foe.y };
}

/** The one arc from this pose through the place where the foe will be */
function finish(j: Job, p: Pose, before: number): { rate: number; steps: number; end: Point } | null {
  let end: Point = j.foe, rate = 0, steps = 0;
  for (let i = 0; i < 2; i++) {
    end = expected(j, (before + steps) * TICK);
    const dx = end.x - p.x, dy = end.y - p.y, d = Math.hypot(dx, dy), bend = angleDiff(Math.atan2(dy, dx), p.a);
    if (Math.abs(bend) > 1.9 || d < 0.3) return null;
    const length = Math.abs(bend) < 1e-3 ? d : (d * bend) / Math.sin(bend);
    rate = (2 * ROCKET.speed * Math.sin(bend)) / d;
    steps = Math.ceil(length / GO);
    end = expected(j, (before + steps) * TICK);
  }
  if (Math.abs(rate) > j.rate || before + steps > j.most || before + steps < j.least) return null;
  const at = along(p, rate, steps);
  return Math.hypot(at.x - end.x, at.y - end.y) < BODY ? { rate, steps, end } : null;
}

interface Node extends Pose { steps: number; cost: number; total: number; leg: Leg | null; up: Node | null; done?: Point }

/** A heap by total, smallest first */
function push(heap: Node[], n: Node): void {
  let i = heap.push(n) - 1;
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (heap[up]!.total <= n.total) break;
    heap[i] = heap[up]!;
    i = up;
  }
  heap[i] = n;
}
function pop(heap: Node[]): Node {
  const top = heap[0]!, last = heap.pop()!;
  let i = 0;
  while (i * 2 + 1 < heap.length) {
    let c = i * 2 + 1;
    if (c + 1 < heap.length && heap[c + 1]!.total < heap[c]!.total) c++;
    if (heap[c]!.total >= last.total) break;
    heap[i] = heap[c]!;
    i = c;
  }
  if (heap.length) heap[i] = last;
  return top;
}

function legsOf(n: Node): Leg[] {
  const legs: Leg[] = [];
  for (let at: Node | null = n; at?.leg; at = at.up) legs.unshift(at.leg);
  return legs;
}

/** Best first over arcs, with the one arc that ends it tried from every place reached */
function search(j: Job, from: Pose): { legs: Leg[]; end: [number, number]; steps: number } | null {
  // Ink is flown over
  const way = flow(j.g.map((c) => (c === INK ? 0 : c)), [j.foe]);
  const left = (p: Point): number => {
    const steps = way[Math.floor(p.y) * COLS + Math.floor(p.x)] ?? -1;
    const d = Math.hypot(j.foe.x - p.x, j.foe.y - p.y);
    return steps < 0 ? d + 8 : Math.max(d, steps * 0.85);
  };
  const heap: Node[] = [{ ...from, steps: 0, cost: 0, total: left(from), leg: null, up: null }];
  const seen = new Set<number>(), LEG = Math.round(ROCKET_PILOT.leg / TICK);
  for (let n = 0; heap.length && n < ROCKET_PILOT.nodes; ) {
    const at = pop(heap);
    if (at.done) return { legs: legsOf(at), end: [at.done.x, at.done.y], steps: at.steps };
    const key = ((Math.floor(at.y * 2) * COLS * 2 + Math.floor(at.x * 2)) * 16) + (Math.round((at.a / (Math.PI * 2)) * 16) & 15);
    if (seen.has(key)) continue;
    seen.add(key);
    n++;
    const bend = (rate: number): number => (ROCKET_PILOT.turning * Math.abs(rate) + ROCKET_PILOT.changing * Math.abs(rate - at.w)) / j.rate;
    const allowed = (rate: number): boolean => at.up !== null || Math.abs(rate - from.w) <= j.gentle;
    const last = finish(j, at, at.steps);
    if (last && allowed(last.rate)) {
      // The very end may touch what the foe is leaning on
      const short = Math.max(0, last.steps - Math.ceil(0.7 / GO)), tight = flown(j, at, last.rate, short, at.steps);
      if (tight !== null) {
        const end = along(at, last.rate, last.steps), cost = at.cost + last.steps * GO + bend(last.rate) + tight * 0.5;
        push(heap, { ...end, steps: at.steps + last.steps, cost, total: cost, leg: [last.rate, last.steps], up: at, done: last.end });
      }
    }
    if (at.steps + LEG >= j.most) continue;
    for (const share of RATES) {
      // From the start the gentle rates around what it does now
      const rate = at.up ? share * j.rate : Math.max(-j.rate, Math.min(j.rate, from.w + share * Math.min(j.gentle, j.rate)));
      const tight = flown(j, at, rate, LEG, at.steps);
      if (tight === null) continue;
      const p = along(at, rate, LEG), cost = at.cost + LEG * GO + bend(rate) + tight * 0.5;
      push(heap, { ...p, steps: at.steps + LEG, cost, total: cost + left(p), leg: [rate, LEG], up: at });
    }
  }
  return null;
}

/** The job of a course to this foe. started: the rocket has left its tank. */
function job(w: World, t: Tank, level: BotLevel, foe: Tank, seconds: number, started: boolean): Job {
  const pilot = PILOTS[level];
  const keep = w.mines.map((m) => ({ x: m.x, y: m.y, r: 0.5, from: 0 }));
  for (const o of w.tanks) {
    if (!o.alive || sideOf(o) !== sideOf(t) || spares(w, o, t.id)) continue;
    // Its own tank it has to leave first
    keep.push({ x: o.x, y: o.y, r: BODY + 0.4, from: o === t && !started ? Math.round(0.4 / TICK) : 0 });
  }
  return {
    g: w.grid, rate: buildOf(t).rocketTurn * pilot.turn, gentle: Infinity, room: pilot.room, lead: pilot.lead, foe, keep,
    most: Math.floor(seconds / TICK), least: 0,
  };
}

const foesOf = (w: World, t: Tank, from: Point): Tank[] =>
  w.tanks.filter((o) => o.alive && sideOf(o) !== sideOf(t)).sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y));

/** Nothing solid between the two */
function sees(g: Grid, a: Point, b: Point): boolean {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  for (let s = BODY; s < d; s += 0.3) if (stopsShell(g, a.x + ((b.x - a.x) * s) / d, a.y + ((b.y - a.y) * s) / d)) return false;
  return true;
}

/** Seconds until a shell is at its closest to the tank, null if it goes past or away */
function arrival(t: Point, s: Threat, within: number): number | null {
  const rx = t.x - s.x, ry = t.y - s.y, v2 = s.vx * s.vx + s.vy * s.vy;
  const when = (rx * s.vx + ry * s.vy) / v2;
  return when > 0 && Math.hypot(rx - s.vx * when, ry - s.vy * when) < within ? when : null;
}

/** Whether it may stand still for a while: nothing on its way, nobody with a free line at it, and the field does not close in on it */
function safe(w: World, t: Tank): boolean {
  if (w.shells.some((s) => !spares(w, t, s.owner) && (arrival(t, s, 1.1) ?? 9) < 1.2)) return false;
  if ((w.rockets ?? []).some((r) => !spares(w, t, r.owner) && Math.hypot(r.x - t.x, r.y - t.y) < 5)) return false;
  const closing = (w.time + ROCKET.life - BATTLE.limit) * BATTLE.shrink;
  if (Math.min(t.x, COLS - t.x, t.y, ROWS - t.y) < closing + 1) return false;
  return foesOf(w, t, t).every((o) => Math.hypot(o.x - t.x, o.y - t.y) >= ROCKET_PILOT.far && ((w.rockets ?? []).some((r) => r.owner === o.id) || !sees(w.grid, o, t)));
}

/** A course from the horn to a foe far enough away to be worth it, with time to see it coming */
export function course(w: World, t: Tank, level: BotLevel): Flight | null {
  const at = muzzle(w.grid, t, t.horn), foes = foesOf(w, t, t);
  // With more than one in reach they take turns
  const foe = foes[Math.floor(w.time / (ROCKET_PILOT.look * TICK)) % Math.min(2, foes.length)];
  if (!at || !foe) return null;
  const j = job(w, t, level, foe, ROCKET.life - 0.05, false);
  j.least = Math.round(ROCKET_PILOT.least / TICK);
  const found = search(j, { ...at, a: t.horn, w: 0 });
  if (!found) return null;
  const friend = w.tanks.some((o) => o !== t && o.alive && sideOf(o) === sideOf(t) && !spares(w, o, t.id) && Math.hypot(o.x - found.end[0], o.y - found.end[1]) < ROCKET.blast + 1);
  return friend ? null : { id: -1, legs: found.legs, end: found.end, wait: Math.round(PILOTS[level].every / TICK) };
}

/** A few times a second. true: fire now, and the course is kept for the flight. It takes an opportunity only now and then. */
export function launching(w: World, t: Tank, level: BotLevel): boolean {
  if (buildOf(t).second !== 'rocket' || t.rocketIn || w.time < 1 || (Math.round(w.time / TICK) + t.seat * 7) % ROCKET_PILOT.look) return false;
  if (!safe(w, t)) return false;
  const flight = course(w, t, level);
  if (!flight || next(w) >= PILOTS[level].will) return false;
  (t as Pilot).flight = flight;
  return true;
}

const length = (legs: readonly Leg[]): number => legs.reduce((sum, [, n]) => sum + n, 0);
const endOf = (from: Pose, legs: readonly Leg[]): Pose => legs.reduce((p, [rate, n]) => along(p, rate, n), from);

/** After the course, with none to be had: the straightest way that keeps clear of walls and of its own side */
function coast(j: Job, pose: Pose, flight: Flight): void {
  const ahead = Math.round(0.4 / TICK);
  const rate = [0, 0.5, -0.5, 1, -1].map((share) => share * j.rate).find((r) => flown(j, pose, r, ahead, 0) !== null);
  if (rate !== undefined) flight.legs = [[rate, Math.round(ROCKET_PILOT.leg / TICK)]];
}

/** Bends the course if the foe has gone elsewhere than it was meant to arrive, but not on the last tiles */
function correct(w: World, t: Tank, level: BotLevel, flight: Flight, pose: Pose, seconds: number): void {
  const foe = foesOf(w, t, { x: flight.end[0], y: flight.end[1] })[0];
  const blind = ROCKET_PILOT.blind, over = !flight.legs.length;
  if (!foe || Math.hypot(foe.x - pose.x, foe.y - pose.y) < blind || (!over && length(flight.legs) * GO < blind)) return;
  const j = job(w, t, level, foe, seconds, true);
  j.gentle = PILOTS[level].gentle;
  const meant = expected(j, length(flight.legs) * TICK), end = endOf(pose, flight.legs);
  if (!over && Math.hypot(end.x - meant.x, end.y - meant.y) < 0.6) return;
  const found = search(j, pose);
  if (!found) return;
  flight.legs = found.legs;
  flight.end = found.end;
}

/** true: a shell is about to hit the tank and blowing up the rocket now leaves the time to step aside */
const threatened = (w: World, t: Tank, coming: readonly Threat[]): boolean => coming.some((s) => {
  if (spares(w, t, s.owner)) return false;
  const when = arrival(t, s, BODY + SHELL + 0.1);
  return when !== null && when > 0.3 && when < 0.9;
});

/** true: it is going past a foe who is within the blast, further on it only gets worse */
function passing(w: World, t: Tank, pose: Pose): boolean {
  const reach = ROCKET.blast + BODY * 0.5, then = along(pose, pose.w, 1);
  const beside = w.tanks.some((o) => {
    if (!o.alive || sideOf(o) === sideOf(t)) return false;
    const d = Math.hypot(o.x - pose.x, o.y - pose.y);
    return d < ROCKET_PILOT.blow && Math.hypot(o.x - then.x, o.y - then.y) >= d;
  });
  return beside && !w.tanks.some((o) => o.alive && sideOf(o) === sideOf(t) && !spares(w, o, t.id) && Math.hypot(o.x - pose.x, o.y - pose.y) < reach + 0.2);
}

/** One step of a rocket in the air: where to steer, and whether to press the button */
export function flying(w: World, t: Tank, level: BotLevel, coming: readonly Threat[]): Pick<Input, 'aim' | 'mine'> {
  const r = w.rockets!.find((o) => o.owner === t.id)!, pilot = t as Pilot;
  let flight = pilot.flight;
  const known = flight && (flight.id === r.id || flight.id === -1);
  // A game that was saved in the middle of a flight has no course: it gets one at once
  if (!flight || !known) flight = pilot.flight = { id: r.id, legs: [], end: [r.x, r.y], wait: 0 };
  flight.id = r.id;
  // The turning rate is what is left of the leg that is being flown
  const pose: Pose = { x: r.x, y: r.y, a: r.angle, w: flight.legs[0]?.[0] ?? 0 };
  if (passing(w, t, pose) || threatened(w, t, coming)) return { aim: r.angle, mine: true };
  if (--flight.wait <= 0) {
    flight.wait = Math.round(PILOTS[level].every / TICK);
    correct(w, t, level, flight, pose, r.t);
  }
  if (!flight.legs.length) coast(job(w, t, level, t, r.t, true), pose, flight);
  const leg = flight.legs[0];
  if (!leg) return { aim: r.angle, mine: false };
  if (--leg[1] <= 0) flight.legs.shift();
  return { aim: r.angle + leg[0] * TICK, mine: false };
}
