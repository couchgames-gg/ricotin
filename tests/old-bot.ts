/** The bot as it was before it had tactics, kept as a yardstick for measurements. Not part of the game. */
import { BODY, ROCKET, STRAIGHT, TICK, type Kind, type Profile } from '../core/content';
import { COLS, ROWS, stopsShell } from '../core/map';
import { think, trace, type Threat } from '../core/mind';
import { next, range } from '../core/rng';
import { steering, worthFiring } from '../core/rocket-bot';
import { angleDiff, buildOf, rocketOf, sideOf, still, turnTo, type Input, type Tank, type World } from '../core/world';

type OldTank = Tank & { dry?: number; since?: number; dazed?: number };
export const OLD = {
  easy: { react: 0.5, spread: 0.35, track: 2, miss: 0.21, aside: 0.3, bounced: 0.2, skew: 0.16, hand: 3.8, error: 0.085, moving: 0.8, hurry: 1, every: 0.4, lead: 0.15, bank: 3, sweep: 0, rest: 0.75, steer: 0.32, lapse: 0.16, range: 6, push: 0.6, mineEvery: 12, wary: 0.6 },
  normal: { react: 0.32, spread: 0.3, track: 2, miss: 0.11, aside: 0.2, bounced: 0.15, skew: 0.1, hand: 5.8, error: 0.054, moving: 0.6, hurry: 0.8, every: 0.3, lead: 0.45, bank: 1.5, sweep: 0, rest: 0.42, steer: 0.21, lapse: 0.08, range: 6, push: 0.8, mineEvery: 10, wary: 1 },
  hard: { react: 0.25, spread: 0.25, track: 3, miss: 0.06, aside: 0.15, bounced: 0.1, skew: 0.07, hand: 7, error: 0.035, moving: 0.4, hurry: 0.5, every: 0.18, lead: 0.7, bank: 0.7, sweep: 20, rest: 0.15, steer: 0.15, lapse: 0.03, range: 6, push: 1, mineEvery: 8, wary: 1.2 },
  person: { react: 0.3, spread: 0.3, track: 2, miss: 0.12, aside: 0.2, bounced: 0.15, skew: 0.1, hand: 6, error: 0.06, moving: 0.6, hurry: 0.8, every: 0.25, lead: 0.45, bank: 1.5, sweep: 0, rest: 0.4, steer: 0.2, lapse: 0.08, range: 6, push: 0.8, mineEvery: 10, wary: 1 },
} satisfies Record<string, Partial<Profile> & { lapse: number }>;
export type OldLevel = keyof typeof OLD;

/** How close to the closing edge a bot turns for the middle */
const EDGE = 1.6;
/** Seconds after getting a shot in which it is still a hasty one */
const SETTLE = 0.4;

function asKind(t: OldTank, p: Profile): Kind {
  const b = buildOf(t);
  return {
    name: 'bot', color: '', speed: b.speed, turn: b.turn, mines: b.second === 'mine' ? b.mines : 0,
    aim: { turn: Math.min(p.hand, b.turret), every: p.every, off: 0, lead: p.lead, bank: p.sweep! },
    // Off walls only once it has had the time to work that out
    gun: { speed: b.shellSpeed, bounces: (t.dry ?? 0) >= p.bank ? b.bounces : 0, most: b.magazine, cooldown: b.cooldown, burst: 1, gap: 0, dart: false },
    // Without a shot it goes and looks for one
    mind: { range: t.lock ? p.range : 1, push: p.push, dodge: 1, mineEvery: p.mineEvery, wary: p.wary, steer: p.steer },
  };
}

/** Shells and rockets it has seen by now, the most pressing first, as many as it can follow */
function notice(w: World, t: OldTank, p: Profile): Threat[] {
  const eyes = (t.eyes ??= {}), still = new Set<string>(), seen: [urgency: number, threat: Threat][] = [];
  const look = (key: string, o: { x: number; y: number; owner: number }, vx: number, vy: number, bounced: boolean): void => {
    still.add(key);
    let known = eyes[key];
    if (!known) {
      const behind = Math.abs(angleDiff(Math.atan2(o.y - t.y, o.x - t.x), t.horn)) > 1.6;
      const late = p.react * range(w, 1 - p.spread, 1 + p.spread) + (behind ? p.aside : 0) + (bounced ? p.bounced : 0);
      // Its own shot it knows about until it comes off a wall
      const own = o.owner === t.id && !bounced;
      known = eyes[key] = [next(w) < p.miss && !own ? 1e9 : w.time + late, range(w, -p.skew, p.skew)];
    }
    if (w.time < known[0]) return;
    const cos = Math.cos(known[1]), sin = Math.sin(known[1]), rx = t.x - o.x, ry = t.y - o.y;
    // Coming closer counts first, then how near it is
    seen.push([Math.hypot(rx, ry) + (rx * vx + ry * vy > 0 ? 0 : 100), { x: o.x, y: o.y, owner: o.owner, vx: vx * cos - vy * sin, vy: vx * sin + vy * cos }]);
  };
  // A straight rocket has no bounce left from the start, that does not make it one that has come off a wall
  for (const s of w.shells) look(`${s.id}/${s.left}`, s, s.vx, s.vy, !s.rocket && s.left < buildOf(w.tanks.find((o) => o.id === s.owner)!).bounces);
  for (const o of w.rockets ?? []) look(`r${o.id}`, o, Math.cos(o.angle) * ROCKET.speed, Math.sin(o.angle) * ROCKET.speed, false);
  for (const key in eyes) if (!still.has(key)) delete eyes[key];
  return seen.sort((a, b) => a[0] - b[0]).slice(0, p.track!).map(([, s]) => s);
}

/** A foe with nothing in between */
function inSight(w: World, t: OldTank): boolean {
  return w.tanks.some((o) => {
    if (!o.alive || sideOf(o) === sideOf(t)) return false;
    const d = Math.hypot(o.x - t.x, o.y - t.y);
    for (let s = BODY; s < d; s += 0.3) if (stopsShell(w.grid, t.x + ((o.x - t.x) * s) / d, t.y + ((o.y - t.y) * s) / d)) return false;
    return true;
  });
}

/** The way downhill in steps to the middle */
function inwards(t: OldTank, middle: readonly number[]): [number, number] {
  const c = Math.floor(t.x), r = Math.floor(t.y), here = middle[r * COLS + c] ?? -1;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const x = c + dx, y = r + dy;
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
    const there = middle[y * COLS + x]!;
    if (there >= 0 && there < here) return [x + 0.5 - t.x, y + 0.5 - t.y];
  }
  return [COLS / 2 - t.x, ROWS / 2 - t.y];
}

/** Near enough to a normal spread, from two even ones */
const wobble = (w: World): number => next(w) + next(w) - 1;

/** steps: to the closest foe, middle: to the middle of the field. close: tiles the field has closed in, negative while there is time left. */
export function oldInput(w: World, it: Tank, level: OldLevel, steps: readonly number[], middle: readonly number[], close: number): Input {
  const t = it as OldTank, p = OLD[level] as unknown as Profile, rocket = rocketOf(w, t.id);
  if (rocket) {
    // Corrected a few times a second only, and a hand does not hold a course exactly
    if ((t.steer -= TICK) <= 0 || t.go === null) {
      t.steer = p.react * range(w, 0.6, 1);
      const to = steering(w, t, rocket);
      t.go = to === null ? null : to + wobble(w) * p.error * 4;
    }
    return { ...still(), aim: t.go };
  }
  t.dry = inSight(w, t) ? 0 : (t.dry ?? 0) + TICK;
  if (next(w) < p.lapse! * TICK) t.dazed = w.time + 0.5;
  const coming = notice(w, t, p), k = asKind(t, p), horn = t.horn, had = t.lock;
  // Spares think() its own check, the one below is stricter about friends and kinder to aiming ahead
  t.burst = 1;
  const out = think(w, t, k, steps, true, w.time < (t.dazed ?? 0) ? [] : coming);
  if (t.lock && !had) t.since = w.time;
  if (w.time < (t.dazed ?? 0)) { t.horn = turnTo(horn, t.horn, 0); out.fire = false; }
  if (out.fire && trace(w, t, t.horn, { ...k, gun: { ...k.gun, bounces: buildOf(t).bounces } }) < 0) out.fire = false;
  const loose = w.time >= (t.dazed ?? 0) && straightShot(w, t, k);
  // The shot goes a little elsewhere, more so on the move and in a hurry
  if ((out.fire && t.cool <= TICK) || loose) {
    const worse = 1 + p.moving * (Math.hypot(t.vx, t.vy) > 0.5 ? 1 : 0) + p.hurry * (w.time - (t.since ?? 0) < SETTLE ? 1 : 0);
    t.horn += wobble(w) * p.error * 2 * worse;
  }
  if (Math.min(t.x, COLS - t.x, t.y, ROWS - t.y) < close + EDGE) [out.mx, out.my] = inwards(t, middle);
  if (loose || mayLaunch(w, t, level)) out.mine = true;
  return out;
}

/** A few times a second: the rocket goes where the turret looks, if that is a free straight shot at a foe who is far enough. */
function straightShot(w: World, t: OldTank, k: Kind): boolean {
  if (buildOf(t).second !== 'straight' || t.rocketIn || !t.lock || w.time < 1 || (Math.round(w.time / TICK) + t.seat * 7) % 20) return false;
  // Its own blast would reach it
  if (w.tanks.some((o) => o.alive && sideOf(o) !== sideOf(t) && Math.hypot(o.x - t.x, o.y - t.y) < STRAIGHT.blast + 1)) return false;
  return trace(w, t, t.horn, { ...k, gun: { ...k.gun, speed: STRAIGHT.speed, bounces: 0 } }) === 1;
}

/** A few times a second. Only the best reach for it while they have a shot. */
function mayLaunch(w: World, t: OldTank, level: OldLevel): boolean {
  if (level === 'easy' || buildOf(t).second !== 'rocket' || t.rocketIn || w.time < 1) return false;
  if ((level !== 'hard' && t.lock) || (Math.round(w.time / TICK) + t.seat * 7) % 20) return false;
  return worthFiring(w, t);
}
