/**
 * How a bot throws the grenades of its launcher: with the same button as everybody. It makes up its mind about a place, turns the gun
 * there, holds the button for as long as the distance needs and lets go. A hand is a little early or late, and that matters the more
 * the further it goes. The numbers are THROWER in content.ts.
 */
import { GRENADE, THROWER, TICK, holdFor, launcherOf, type Profile } from './content';
import { COLS, ROWS } from './map';
import { next } from './rng';
import { angleDiff, buildOf, reachOfLauncher, sideOf, spares, type Input, type Tank, type World } from './world';

/** Where it is meant to come down, how far off its hand is (seconds and radians), and the seconds left to get the gun there */
export interface Toss { x: number; y: number; late: number; skew: number; left: number }
interface Point { x: number; y: number }

const wobble = (w: World): number => next(w) + next(w) - 1;
const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
/** From pressing the button until it comes down that far away */
const takes = (far: number, most: number): number => holdFor(far, most) + GRENADE.time + GRENADE.far * far;

/** A place that is worth a grenade, null if there is none. vx, vy: what the bot takes the speed of this foe for */
function plan(w: World, t: Tank, p: Profile, foe: Tank, vx: number, vy: number): Toss | null {
  const { most } = launcherOf(buildOf(t)), ahead = Math.min(THROWER.ahead, takes(dist(t, foe), most)) * p.lead;
  const x = Math.max(0.5, Math.min(COLS - 0.5, foe.x + vx * ahead)), y = Math.max(0.5, Math.min(ROWS - 0.5, foe.y + vy * ahead)), far = dist(t, { x, y });
  if (far < THROWER.least || far > most) return null;
  const clear = reachOfLauncher(t) + THROWER.clear;
  // Nobody of the own side near it, nor on the way there. It gets away from its own itself
  if (w.tanks.some((o) => o !== t && o.alive && sideOf(o) === sideOf(t) && !spares(w, o, t.id) && Math.min(dist(o, { x, y }), dist({ x: o.x + o.vx, y: o.y + o.vy }, { x, y })) < clear)) return null;
  return { x, y, late: wobble(w) * (THROWER.late + p.error * THROWER.hand), skew: wobble(w) * p.error * THROWER.skew, left: THROWER.patience };
}

/** Where the gun has to point for it, null while it has no grenade in mind. Presses and holds the button in out. */
export function tossing(w: World, t: Tank, p: Profile, foe: Tank, out: Input): number | null {
  const m = t.tac!;
  if (buildOf(t).second !== 'launcher') return null;
  if (!m.toss) {
    if (t.rocketIn || w.time < 1 || (Math.round(w.time / TICK) + t.seat * 7) % THROWER.look || next(w) >= THROWER.will) return null;
    const made = plan(w, t, p, foe, m.vx, m.vy);
    if (!made) return null;
    m.toss = made;
  }
  const o = m.toss, a = Math.atan2(o.y - t.y, o.x - t.x) + o.skew;
  if (t.hold !== undefined) {
    out.held = t.hold < holdFor(dist(t, o), launcherOf(buildOf(t)).most) + o.late;
    if (!out.held) delete m.toss;
    return a;
  }
  if (Math.abs(angleDiff(a, t.horn)) < THROWER.near) { out.mine = out.held = true; return a; }
  if ((o.left -= TICK) > 0) return a;
  delete m.toss;
  return null;
}
