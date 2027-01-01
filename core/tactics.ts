/**
 * What a bot at a seat thinks: where to go, what to shoot at and when. It plans a place to be and stays with it for a while,
 * gets out of the way of what it has noticed, and picks shots that leave little way out. It only knows what is on the screen,
 * and notices it late, as somebody at the screen does. All of its memory is in the tank, so a saved battle goes on the same.
 */
import { BODY, MINE, MUZZLE, ROCKET, SHELL, STRAIGHT, TICK, type Profile } from './content';
import { COLS, ROWS, collide, fly, stopsShell, stopsTank } from './map';
import { mirrored, type Threat } from './mind';
import { tossing, type Toss } from './launcher-bot';
import { next, range } from './rng';
import { holdsAt, levers, leversTo, shieldHolds, turnedTo, turning } from './shield';
import { angleDiff, buildOf, charges, flying, laid, muzzle, reachOf, sideOf, spares, still, turnTo, type Input, type Tank, type World } from './world';

/** Memory of a bot. vx, vy: what it takes the speed of its target for. goal: tile it wants to be at. move: way it dodges. */
export interface Tactics {
  target: number; vx: number; vy: number;
  aim: number; off: number | null; aimIn: number; sure: number; since: number;
  goal: number; planIn: number; way: number[];
  go: number | null; goIn: number; seen: number;
  swing: number; mineIn: number; quiet: number; cornered: boolean; /** How far off the way it first took to get out of the way */ slip?: number; /** The grenade it has in mind */ toss?: Toss;
}

/** Seconds between two points of a path that is played through, and how many of them */
const DT = 0.05, STEPS = 30;
/** How close to the closing edge a bot turns for the middle */
const EDGE = 1.6;
/** Seconds after getting a shot in which it is still a hasty one */
const SETTLE = 0.3;
/** Directions looked at for a way out */
/** The eight that keys give */
const WAYS = 8;
const TAU = Math.PI * 2;
/** A hand on the turret: a spring that is a little underdamped, so that it swings slightly past */
const SPRING = 160, DAMP = 19;
/** How near a shell may pass without being taken for one that hits */
const CLOSE = BODY + SHELL + 0.08;

interface Point { x: number; y: number }
/** Where something will be, one point every DT seconds. blast: it goes off at the last point */
interface Path { x: number[]; y: number[]; blast: number }
interface Danger { path: Path; owner: number; id: string; eta: number; /** As it takes it to fly */ seen: Threat; /** No shell stops it */ hard?: boolean }

/** Near enough to a normal spread, from two even ones */
const wobble = (w: World): number => next(w) + next(w) - 1;
const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const tileOf = (p: Point): number => Math.floor(p.y) * COLS + Math.floor(p.x);
const centre = (i: number): Point => ({ x: (i % COLS) + 0.5, y: Math.floor(i / COLS) + 0.5 });

/** Nothing that stops a shell between the two */
function sees(w: World, a: Point, b: Point): boolean {
  const d = dist(a, b), n = Math.ceil(d / 0.3);
  for (let i = 1; i < n; i++) if (stopsShell(w.grid, a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n)) return false;
  return true;
}

/** A shell or rocket played on from here */
function pathOf(w: World, x: number, y: number, vx: number, vy: number, bounces: number, blast: number): Path {
  const s = { x, y, vx, vy }, path: Path = { x: [x], y: [y], blast };
  let left = bounces;
  for (let i = 0; i < STEPS; i++) {
    const bounced = fly(w.grid, s, DT, SHELL);
    if (bounced && --left < 0) return path;
    path.x.push(s.x); path.y.push(s.y);
  }
  path.blast = 0;
  return path;
}

/** How near a path gets to a point that moves in a straight line between two of its points */
function gap(path: Path, i: number, ax: number, ay: number, bx: number, by: number): number {
  const x0 = path.x[i - 1]! - ax, y0 = path.y[i - 1]! - ay, dx = path.x[i]! - bx - x0, dy = path.y[i]! - by - y0;
  const u = Math.max(0, Math.min(1, -(x0 * dx + y0 * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x0 + dx * u, y0 + dy * u);
}

/** The point of the path at which it gets this body, -1 for never */
function meets(path: Path, x: readonly number[], y: readonly number[], near = CLOSE): number {
  const n = path.x.length;
  for (let i = 1; i < n; i++) if (gap(path, i, x[i - 1]!, y[i - 1]!, x[i]!, y[i]!) < near) return i;
  if (path.blast && Math.hypot(path.x[n - 1]! - x[n - 1]!, path.y[n - 1]! - y[n - 1]!) < path.blast + BODY * 0.5) return n - 1;
  return -1;
}

/** Shells and rockets it has noticed by now. A new one takes a moment, one from behind or off a wall longer. */
function notice(w: World, t: Tank, p: Profile): Danger[] {
  const eyes = (t.eyes ??= {}), there = new Set<string>(), out: Danger[] = [];
  const look = (id: string, o: { x: number; y: number; owner: number }, angle: number, speed: number, bounced: boolean, bounces: number, blast: number, hard = false): void => {
    there.add(id);
    let known = eyes[id];
    if (!known) {
      const behind = Math.abs(angleDiff(Math.atan2(o.y - t.y, o.x - t.x), t.horn)) > 1.6;
      // Later while the hands are busy: aiming, driving somewhere, or getting out of the way of another one
      const busy = (t.tac && t.tac.quiet < 0.5 ? 1 : 0) + (Math.hypot(t.vx, t.vy) > 0.5 || (t.tac && Math.abs(t.tac.swing) > 0.5) ? 1 : 0) + (t.tac && t.tac.go !== null ? 2 : 0);
      const late = p.react * range(w, 1 - p.spread, 1 + p.spread) + (behind ? p.aside : 0) + (bounced ? p.bounced : 0) + p.busy * busy * range(w, 0.5, 1.5);
      // Now and then it takes one to go elsewhere than it does, and stays with that guess
      const wrong = next(w) < p.miss, off = wrong ? (next(w) < 0.5 ? -1 : 1) * range(w, 0.14, 0.24) : range(w, -p.skew, p.skew);
      // Its own shot it has aimed and knows about
      known = eyes[id] = [o.owner === t.id ? w.time : w.time + late, o.owner === t.id ? 0 : off, wrong && o.owner !== t.id];
    }
    if (w.time < known[0] || spares(w, t, o.owner)) return;
    // The longer it is watched, the better it is judged
    const a = angle + known[1] * (known[2] ? 1 : Math.max(0, 1 - (w.time - known[0]) / 0.4));
    const seen = { x: o.x, y: o.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, owner: o.owner };
    out.push({ path: pathOf(w, seen.x, seen.y, seen.vx, seen.vy, bounces, blast), owner: o.owner, id, eta: 0, seen, hard });
  };
  for (const s of w.shells) {
    const of = w.tanks.find((o) => o.id === s.owner);
    const bounced = !s.rocket && s.left < (of ? buildOf(of).bounces : 1);
    look(`${s.id}/${s.left}`, s, Math.atan2(s.vy, s.vx), Math.hypot(s.vx, s.vy), bounced, s.left, s.rocket ? STRAIGHT.blast : 0, s.rocket);
  }
  for (const r of w.rockets ?? []) if (r.owner !== t.id) look(`r${r.id}`, r, r.angle, ROCKET.speed, false, 0, ROCKET.blast);
  for (const id in eyes) if (!there.has(id)) delete eyes[id];
  return out;
}

/** What it has noticed in the air, for whoever steers the missile */
export const noticed = (w: World, t: Tank, p: Profile): Threat[] => notice(w, t, p).map((d) => d.seen);

/** Where this tank gets to in the next second if it heads that way, turning its hull like the world does. face: see leversTo() */
function drivePath(w: World, t: Tank, to: number | null, face: number | null = null): { x: number[]; y: number[]; hull: number[] } {
  const b = buildOf(t), x = [t.x], y = [t.y], hulls = [t.hull];
  let px = t.x, py = t.y, hull = t.hull;
  for (let i = 0; i < STEPS; i++) {
    if (w.shield === 'tank') {
      const i = leversTo(hull, to, face), { go, turn } = levers(i.mx, i.my);
      hull += turn * turning(b) * DT;
      [px, py] = collide(w.grid, px + Math.cos(hull) * go * b.speed * DT, py + Math.sin(hull) * go * b.speed * DT, BODY);
    } else if (to !== null) {
      let want = to, sign = 1;
      if (Math.abs(angleDiff(want, hull)) > Math.PI / 2 + 0.05) { want += Math.PI; sign = -1; }
      hull = turnTo(hull, want, b.turn * DT);
      const off = Math.abs(angleDiff(want, hull)), go = off > 0.8 ? 0 : Math.cos(off) * b.speed * sign * DT;
      [px, py] = collide(w.grid, px + Math.cos(hull) * go, py + Math.sin(hull) * go, BODY);
    }
    x.push(px); y.push(py); hulls.push(hull);
  }
  return { x, y, hull: hulls };
}

/** What is bad about being at this place: mines, and the closing edge */
function ground(w: World, at: Point, close: number, late: number): number {
  let bad = Math.min(at.x, COLS - at.x, at.y, ROWS - at.y) < close + EDGE ? 3 : 0;
  for (const m of charges(w, late)) {
    const reach = reachOf(m) + BODY * 0.6, d = dist(at, m);
    if (d < reach) bad += (m.t < MINE.fuse / 3 ? 3 : 1.2) * (1.3 - d / reach);
  }
  return bad;
}

/** A mine that goes off, or a grenade that comes down, while this way still has it inside the blast, one that it would set off itself included */
function blown(w: World, t: Tank, me: { x: number[]; y: number[] }, p: Profile): boolean {
  return charges(w).some((o) => {
    if (o.age < p.react) return false;
    let boom = o.t;
    const theirs = sideOf(w.tanks.find((q) => q.id === o.owner) ?? t) !== sideOf(t);
    if (theirs && !o.falls && !spares(w, t, o.owner))
      for (let i = 0; i <= STEPS; i++)
        if (o.age + i * DT > MINE.arm && Math.hypot(me.x[i]! - o.x, me.y[i]! - o.y) < MINE.near + 0.1) { boom = Math.min(boom, i * DT + MINE.hurry); break; }
    if (boom > STEPS * DT) return false;
    const i = Math.min(STEPS, Math.ceil(boom / DT));
    return !spares(w, t, o.owner) && Math.hypot(me.x[i]! - o.x, me.y[i]! - o.y) < reachOf(o) + BODY * 0.5 + 0.1;
  });
}

/** The way it takes now: the one it has in mind if that is safe, else the safest that is closest to it */
function steerClear(w: World, t: Tank, p: Profile, want: number | null, dangers: readonly Danger[], close: number, face: number | null): { go: number | null; hit: boolean } {
  const rate = (to: number | null): { cost: number; hit: boolean } => {
    const me = drivePath(w, t, to, face);
    let cost = 0, hit = false;
    for (const d of dangers) {
      const i = meets(d.path, me.x, me.y);
      if (i < 0) continue;
      hit = true;
      // What its shield would take is the lesser evil
      const held = !!w.shield && !!t.armoured && holdsAt(w.shield, turnedTo(w.shield, me.hull[i]!, t.horn), { x: me.x[i]!, y: me.y[i]! }, { x: d.path.x[i - 1]!, y: d.path.y[i - 1]! });
      cost += (20 - i * 0.4) * (held ? 0.4 : 1);
    }
    if (blown(w, t, me, p)) { hit = true; cost += 18; }
    cost += ground(w, { x: me.x[12]!, y: me.y[12]! }, close, p.react) * 2;
    return { cost, hit };
  };
  const first = rate(want);
  if (!first.hit && first.cost < 0.5) return { go: want, hit: false };
  let best = { go: want, hit: first.hit, score: first.cost };
  const prefer = t.tac!.go ?? want;
  for (let i = -1; i < WAYS; i++) {
    const to = i < 0 ? null : (i / WAYS) * TAU;
    const { cost, hit } = rate(to);
    const score = cost + (prefer === null || to === null ? 0.4 : 0.35 * (1 - Math.cos(angleDiff(to, prefer))));
    if (score < best.score) best = { go: to, hit, score };
  }
  return best;
}

/** Tiles that a turret points at, along its line and the first bounce. 1: right in it. */
function lines(w: World, foes: readonly Tank[]): number[] {
  const hot = new Array<number>(COLS * ROWS).fill(0);
  for (const f of foes)
    for (const off of [-0.12, 0, 0.12]) {
      const a = f.horn + off, s = { x: f.x, y: f.y, vx: Math.cos(a), vy: Math.sin(a) };
      let left = 1;
      for (let d = 0; d < 11; d += 0.4) {
        if (fly(w.grid, s, 0.4, SHELL) && --left < 0) break;
        const i = tileOf(s), heat = (off ? 0.5 : 1) * (left ? 1 : 0.5) * (d < 7 ? 1 : 0.6);
        if (i >= 0 && i < hot.length && heat > hot[i]!) hot[i] = heat;
      }
    }
  return hot;
}

/** Mines on top: nobody drives past one without need, least of all past one that would go off for them */
function mined(w: World, t: Tank, hot: number[], late: number): number[] {
  const all = charges(w, late);
  if (!all.length) return hot;
  for (let i = 0; i < hot.length; i++) {
    const at = centre(i);
    for (const m of all) {
      const theirs = sideOf(w.tanks.find((o) => o.id === m.owner) ?? t) !== sideOf(t), d = dist(at, m);
      if (theirs && !m.falls && d < MINE.near + 0.6) hot[i]! += 4;
      else if (d < reachOf(m) + BODY) hot[i]! += m.t < MINE.fuse / 3 ? 3 : 1;
    }
  }
  return hot;
}

/** Cheapest ways from here to every tile, tiles under a turret costing more. prev: the tile before on that way */
function ways(w: World, from: number, hot: readonly number[], care: number, limit: number): { cost: number[]; prev: number[] } {
  const cost = new Array<number>(COLS * ROWS).fill(Infinity), prev = new Array<number>(COLS * ROWS).fill(-1);
  // Buckets of a quarter step
  const buckets: number[][] = [[from]];
  cost[from] = 0;
  for (let b = 0; b < buckets.length && b <= limit * 4; b++)
    for (const i of buckets[b] ?? []) {
      if (Math.round(cost[i]! * 4) !== b) continue;
      const c = i % COLS, r = (i - c) / COLS;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = c + dx, y = r + dy, j = y * COLS + x;
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS || w.grid[j]) continue;
        const to = cost[i]! + 1 + Math.round(hot[j]! * care * 4) / 4;
        if (to >= cost[j]!) continue;
        cost[j] = to; prev[j] = i;
        (buckets[Math.round(to * 4)] ??= []).push(j);
      }
    }
  return { cost, prev };
}

/** Wide enough to drive straight from one to the other */
function open(w: World, a: Point, b: Point): boolean {
  const d = dist(a, b), dx = (b.x - a.x) / (d || 1), dy = (b.y - a.y) / (d || 1), side = BODY - 0.02;
  for (let s = 0.2; s < d; s += 0.2)
    for (const o of [-side, side]) if (stopsTank(w.grid, a.x + dx * s - dy * o, a.y + dy * s + dx * o)) return false;
  return true;
}

/** Shells a tank can still send off */
const ammo = (w: World, t: Tank): number => buildOf(t).magazine - flying(w, t.id);

interface Scene { foes: Tank[]; friends: Tank[]; foe: Tank; ready: boolean; outnumbered: number }

/**
 * A place to be for the next moment or two. Good ones are seen by few turrets while it has nothing to shoot with, have a line
 * to the target and cover next to them while it has, keep their distance and do not crowd the own side.
 */
function choosePlace(w: World, t: Tank, p: Profile, s: Scene, close: number): void {
  const m = t.tac!, b = buildOf(t), hot = lines(w, s.foes);
  // Whoever has not had a shot for a while stops being careful
  // and so does everybody when a round drags on
  const bold = Math.min(1, Math.max(0, (m.quiet - 2.5) / 3, (w.time - 9) / 8));
  const careful = p.cover * (1 - bold * 0.8);
  // With a shell ready a turret that points this way is half as bad
  const shy = careful * (s.ready ? 0.3 : 1);
  const trapped = mined(w, t, hot.map((h) => h * shy), p.react);
  // Not the way that somebody of the own side is taking already
  const taken = trapped.slice();
  for (const o of s.friends) for (const i of o.tac?.way ?? []) taken[i]! += p.team * 0.35;
  const from = tileOf(t), own = ways(w, from, taken, 3, 16);
  const toFoe = ways(w, tileOf(s.foe), trapped, 0, 60).cost;
  // Waiting for nothing is no plan
  const idle = m.sure < p.sure && m.quiet > 1.5;
  // Slow tanks with many shells hold a line, quick ones go around
  const around = Math.max(0, Math.min(1.5, b.speed - 2.2)), holds = b.magazine >= 6 || b.speed < 2.3 ? 1 : 0;
  const want = Math.max(3.5, p.range + (s.ready ? 0 : 2) + s.outnumbered * 1.5 + holds - (s.outnumbered < 0 ? 1.5 : 0) - bold * 3);
  const facing = (f: Tank, at: Point): number => Math.max(0, 1 - Math.abs(angleDiff(Math.atan2(at.y - f.y, at.x - f.x), f.horn)) / 1.2);
  const armed = s.foes.map((f) => (ammo(w, f) > 0 ? 1 : 0.25));
  let best = -Infinity, goal = from;
  for (let i = 0; i < COLS * ROWS; i++) {
    const cost = own.cost[i]!;
    if (cost > 16) continue;
    const at = centre(i);
    let score = next(w) * p.whim - cost * 0.12 - trapped[i]! * 1.2 - ground(w, at, close + 0.5, p.react) * 2;
    if (i === m.goal) score += 0.6;
    if (i === from && idle) score -= 1.5;
    // Far off, every step closer counts: nobody waits at the other end of the field
    const off = Math.min(60, Math.abs(toFoe[i]! - want));
    score -= Math.min(8, off) * 0.3 * p.push + off * 0.25;
    let seenBy = 0;
    for (let k = 0; k < s.foes.length; k++) {
      const f = s.foes[k]!, d = dist(at, f);
      if (d > 14 || !sees(w, f, at)) continue;
      seenBy++;
      const near = d < 2.5 ? 2 : d < 4 ? 1.3 : 1;
      // Up close there is no getting out of the way: nobody goes there without need
      score -= p.cover * armed[k]! * Math.max(0, 3.5 - d) * (s.ready && ammo(w, t) > ammo(w, f) + 1 ? 0.4 : 1.3);
      score -= careful * armed[k]! * near * (0.35 + facing(f, at) * 0.9) * (s.ready ? 0.45 : 1.6);
      if (f !== s.foe) continue;
      if (!s.ready) continue;
      if (w.shield && f.armoured && !shieldHolds(w, f, at)) score += p.cover;
      // A shot from here, better from where its turret does not look, and with somewhere to go back to
      score += 1.6 + (1 - facing(f, at)) * p.cover * (0.4 + around * 0.6) - (d > 9 ? 0.5 : 0);
      const c = i % COLS;
      if ([-1, 1, -COLS, COLS].some((o) => { const j = i + o; return j >= 0 && j < w.grid.length && Math.abs((j % COLS) - c) <= 1 && !w.grid[j] && !sees(w, f, centre(j)); })) score += p.cover * 0.7;
    }
    // Several turrets at once are more than twice as bad as one
    if (seenBy > 1) score -= careful * (seenBy - 1) * 1.2;
    for (const o of s.friends) {
      const place = o.tac ? centre(o.tac.goal) : o;
      score -= Math.max(0, 2.6 - dist(at, place)) * p.team + Math.max(0, 1.6 - dist(at, o)) * 0.5;
      // Not the same way: from another side than the others
      const angle = Math.abs(angleDiff(Math.atan2(at.y - s.foe.y, at.x - s.foe.x), Math.atan2(place.y - s.foe.y, place.x - s.foe.x)));
      score -= p.team * Math.max(0, 0.9 - angle) * 0.8;
      // Out of the line between a friend and what it aims at
      if (betweenness(o, s.foe, at) < 0.7) score -= p.team * 1.5;
    }
    if (score > best) { best = score; goal = i; }
  }
  m.goal = goal;
  m.way = [];
  for (let i = goal; i >= 0 && i !== from; i = own.prev[i]!) m.way.push(i);
}

/** How far a point is from the stretch between two others */
function betweenness(a: Point, b: Point, at: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y, u = ((at.x - a.x) * dx + (at.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  return u <= 0.05 || u >= 0.95 ? Infinity : Math.hypot(a.x + dx * u - at.x, a.y + dy * u - at.y);
}

/** The direction of the next stretch of the way, null if it is there */
function alongWay(w: World, t: Tank): number | null {
  const m = t.tac!;
  // way runs from the goal back to here
  while (m.way.length && dist(t, centre(m.way[m.way.length - 1]!)) < 0.3) m.way.pop();
  if (!m.way.length) return null;
  let k = m.way.length - 1;
  while (k > 0 && m.way.length - k < 5 && open(w, t, centre(m.way[k - 1]!))) k--;
  // A corner that was cut stays cut. Otherwise it turns back for it as soon as the wall is in the way by a hair, and on again right after.
  m.way.length = k + 1;
  const to = centre(m.way[k]!);
  return Math.atan2(to.y - t.y, to.x - t.x);
}

/** What the target may do about a shell: drive on, stop, or head off after a moment in one of eight directions */
function escapes(w: World, f: Tank, vx: number, vy: number, after: number): { x: number[]; y: number[]; weight: number }[] {
  const speed = buildOf(f).speed;
  return Array.from({ length: 10 }, (_, k) => {
    const x = [f.x], y = [f.y];
    let px = f.x, py = f.y;
    for (let i = 1; i <= STEPS; i++) {
      const own = k === 0 || i * DT <= after, a = ((k - 2) / 8) * TAU;
      const dx = own ? vx : k === 1 ? 0 : Math.cos(a) * speed, dy = own ? vy : k === 1 ? 0 : Math.sin(a) * speed;
      [px, py] = collide(w.grid, px + dx * DT, py + dy * DT, BODY);
      x.push(px); y.push(py);
    }
    return { x, y, weight: k === 0 ? 3 : k === 1 ? 1.5 : 0.6 };
  });
}

/** The shell of a shot at this angle, null if it must not be fired: no room, or it would get a friend or itself */
function shot(w: World, t: Tank, a: number, speed: number, bounces: number, blast: number): Path | null {
  const at = muzzle(w.grid, t, a);
  if (!at) return null;
  const path = pathOf(w, at.x, at.y, Math.cos(a) * speed, Math.sin(a) * speed, bounces, blast), n = path.x.length;
  if (blast && Math.hypot(path.x[n - 1]! - t.x, path.y[n - 1]! - t.y) < blast + BODY + 0.5 && path.blast) return null;
  // Where it turns, from there on it is dangerous to whoever fired it
  let turned = n;
  for (let i = 2; i < n && turned === n; i++) {
    const ax = path.x[i - 1]! - path.x[i - 2]!, ay = path.y[i - 1]! - path.y[i - 2]!, bx = path.x[i]! - path.x[i - 1]!, by = path.y[i]! - path.y[i - 1]!;
    if (ax * bx + ay * by < speed * speed * DT * DT * 0.98) turned = i - 1;
  }
  for (const o of w.tanks) {
    if (!o.alive || sideOf(o) !== sideOf(t) || spares(w, o, t.id)) continue;
    const self = o === t;
    for (let i = self ? turned : 1; i < n; i++) {
      // Kept clear of whether they drive on or stop, friends by more: they turn when they like
      const later = Math.min(i * DT, self ? 0.6 : 0.9), x = o.x + o.vx * later, y = o.y + o.vy * later, room = self ? 0.85 : 1;
      if (gap(path, i, x, y, x, y) < room || gap(path, i, o.x, o.y, o.x, o.y) < room) return null;
    }
  }
  for (const m of w.mines) {
    if (!w.tanks.some((o) => o.alive && sideOf(o) === sideOf(t) && !spares(w, o, t.id) && dist(o, m) < reachOf(m) + BODY + 1)) continue;
    for (let i = 1; i < n; i++) if (gap(path, i, m.x, m.y, m.x, m.y) < 0.5) return null;
  }
  return path;
}

/** Share of what the target may do that this shell takes away, of what the shells on their way still leave */
function covers(path: Path | null, options: readonly { x: number[]; y: number[]; weight: number }[], open: readonly boolean[]): number {
  if (!path) return 0;
  let got = 0, all = 0;
  options.forEach((o, k) => {
    all += o.weight;
    if (open[k] && meets(path, o.x, o.y, BODY + SHELL - 0.04) >= 0) got += o.weight;
  });
  return got / all;
}

/** Angle to where something is that moves on like that */
function lead(t: Tank, at: Point, vx: number, vy: number, speed: number): number {
  let when = 0;
  for (let i = 0; i < 3; i++) when = Math.max(0, Math.hypot(at.x + vx * when - t.x, at.y + vy * when - t.y) - MUZZLE) / speed;
  return Math.atan2(at.y + vy * when - t.y, at.x + vx * when - t.x);
}

/** Looks for the best shot: straight ahead of the target, a little to either side of that, or over a wall */
function takeAim(w: World, t: Tank, p: Profile, s: Scene, rocket: boolean): void {
  const m = t.tac!, b = buildOf(t), f = s.foe;
  const speed = rocket ? STRAIGHT.speed : b.shellSpeed, bounces = rocket ? 0 : b.bounces, blast = rocket ? STRAIGHT.blast : 0;
  const options = escapes(w, f, m.vx, m.vy, p.guess);
  const left = options.map(() => true);
  for (const q of w.shells) {
    const from = w.tanks.find((o) => o.id === q.owner);
    if (!from || sideOf(from) !== sideOf(t)) continue;
    const path = pathOf(w, q.x, q.y, q.vx, q.vy, q.left, 0);
    options.forEach((o, k) => { if (meets(path, o.x, o.y, BODY) >= 0) left[k] = false; });
  }
  const straight = lead(t, f, m.vx * p.lead, m.vy * p.lead, speed);
  const angles = sees(w, t, f) ? [straight, lead(t, f, 0, 0, speed), straight - 0.07, straight + 0.07, straight - 0.16, straight + 0.16] : [];
  if (bounces && m.quiet >= p.bank && p.bank < 9) {
    const when = dist(t, f) * 1.3 / speed * p.lead;
    const ghost = { ...f, x: f.x + m.vx * when, y: f.y + m.vy * when };
    angles.push(...mirrored(w, t, ghost).slice(0, 6), ...mirrored(w, t, f).slice(0, 6));
  }
  // One that goes past its shield is better
  const dull = (path: Path | null): number => {
    if (!w.shield || !f.armoured || !path) return 1;
    const n = path.x.length, i = meets(path, Array<number>(n).fill(f.x), Array<number>(n).fill(f.y));
    return i > 0 && shieldHolds(w, f, { x: path.x[i - 1]!, y: path.y[i - 1]! }) ? 0.6 : 1;
  };
  let best = 0, most = 0, aim = straight;
  for (const a of angles) {
    // A shot near where the turret is now is quicker off
    const path = shot(w, t, a, speed, bounces, blast), v = covers(path, options, left) * (1 - Math.min(0.25, Math.abs(angleDiff(a, t.horn)) * 0.12));
    if (v * dull(path) > most) { most = v * dull(path); best = v; aim = a; }
  }
  // A mine next to the target is as good as a hit, if nobody of the own side is near it
  if (!rocket && p.cover > 0.5)
    for (const o of w.mines) {
      const reach = reachOf(o) - 0.1;
      if (dist(o, f) > reach || !sees(w, t, o) || w.tanks.some((q) => q.alive && sideOf(q) === sideOf(t) && !spares(w, q, o.owner) && dist(q, o) < reach + 1)) continue;
      best = 0.95;
      aim = Math.atan2(o.y - t.y, o.x - t.x);
    }
  m.aim = aim;
  m.sure = best;
  // How far off the plain way ahead of the target, to follow it until the next look. A shot off a wall stays put.
  m.off = Math.abs(angleDiff(aim, straight)) < 0.25 ? angleDiff(aim, straight) : null;
}

/** Where to fire so that an own shell meets the one that comes, null if there is no time for it */
function parry(w: World, t: Tank, p: Profile, d: Danger): number | null {
  const b = buildOf(t), hand = Math.min(p.hand, b.turret);
  for (let i = d.path.x.length - 1; i > 0; i--) {
    const at = { x: d.path.x[i]!, y: d.path.y[i]! };
    if (i > d.eta) continue;
    const a = Math.atan2(at.y - t.y, at.x - t.x);
    const ready = Math.max(t.cool, Math.abs(angleDiff(a, t.horn)) / hand) + Math.max(0, dist(t, at) - MUZZLE) / b.shellSpeed;
    if (ready <= i * DT + 0.02 && sees(w, t, at)) return a;
  }
  return null;
}

/** Turns the turret like a hand does: up to its speed, gently to a stop, and slightly past */
function turret(t: Tank, p: Profile, to: number): void {
  const m = t.tac!, most = Math.min(p.hand, buildOf(t).turret);
  m.swing = Math.max(-most, Math.min(most, m.swing + (angleDiff(to, t.horn) * SPRING - m.swing * DAMP) * TICK));
  t.horn += m.swing * TICK;
}

/** Whom to go for: close, in sight, shared with the own side when that is the larger one. Sticks to it. */
function choosePrey(w: World, t: Tank, p: Profile, foes: readonly Tank[], friends: readonly Tank[]): Tank {
  // At the start of a round several can be equally close: without chance all would go for the one whose team comes first in the list
  const first = t.tac!.target < 0 && foes.length > 1;
  let best = foes[0]!, least = Infinity;
  for (const f of foes) {
    let v = dist(t, f) - (sees(w, t, f) ? 4 : 0) - (f.id === t.tac!.target ? 2 : 0) + (first ? range(w, 0, 2) : 0);
    if (friends.length + 1 > foes.length) v -= friends.filter((o) => o.tac?.target === f.id).length * 3 * p.team;
    if (v < least) { least = v; best = f; }
  }
  return best;
}

/** A mine behind it, on the way of somebody who is coming after, with room to get out of the blast */
function lays(w: World, t: Tank, s: Scene, go: number | null): boolean {
  const b = buildOf(t);
  if (b.second !== 'mine' || laid(w, t.id) >= b.mines || go === null || w.time < 2) return false;
  const gx = Math.cos(go), gy = Math.sin(go), clear = b.mineRadius + 0.6;
  // Only when it is on its way somewhere out of the blast
  if (dist(t, centre(t.tac!.goal)) < clear) return false;
  if (s.friends.some((o) => dist(o, t) < clear) || w.mines.some((o) => dist(o, t) < clear + 1)) return false;
  // Two of the own side on the table are enough, or a team buries it
  if (w.mines.filter((o) => sideOf(w.tanks.find((q) => q.id === o.owner) ?? t) === sideOf(t)).length >= 2) return false;
  // A shell that passes here later would set it off
  if (w.shells.some((q) => meets(pathOf(w, q.x, q.y, q.vx, q.vy, q.left, 0), Array<number>(STEPS + 1).fill(t.x), Array<number>(STEPS + 1).fill(t.y), 0.45) >= 0)) return false;
  for (let d = 0.5; d < 1.7; d += 0.4) if (stopsTank(w.grid, t.x + gx * d, t.y + gy * d)) return false;
  return s.foes.some((f) => {
    const d = dist(t, f);
    // Far enough that it cannot set the mine off before its layer is out of the blast
    return d > 3.6 && d < 8 && (f.x - t.x) * gx + (f.y - t.y) * gy < 0.2 * d;
  });
}

/** close: tiles the field has closed in, negative while there is time left. middle: steps to the middle of the field. */
export function tactics(w: World, t: Tank, p: Profile, middle: readonly number[], close: number): Input {
  const out = still(), side = sideOf(t);
  const foes = w.tanks.filter((o) => o.alive && sideOf(o) !== side), friends = w.tanks.filter((o) => o.alive && o !== t && sideOf(o) === side);
  if (!foes.length) return out;
  const m = (t.tac ??= { target: -1, vx: 0, vy: 0, aim: t.horn, off: null, aimIn: 0, sure: 0, since: 0, goal: tileOf(t), planIn: 0, way: [], go: null, goIn: 0, seen: 0, swing: 0, mineIn: 2, quiet: 0, cornered: false });
  const b = buildOf(t), dangers = notice(w, t, p);

  if ((m.aimIn -= TICK) <= 0 || !foes.some((f) => f.id === m.target)) {
    const prey = choosePrey(w, t, p, foes, friends);
    if (prey.id !== m.target) { m.target = prey.id; m.vx = prey.vx; m.vy = prey.vy; m.planIn = Math.min(m.planIn, p.react); }
  }
  const foe = foes.find((f) => f.id === m.target)!;
  // What it takes the target to be doing lags behind: a turn is seen a moment late
  const blend = Math.min(1, TICK / p.react);
  m.vx += (foe.vx - m.vx) * blend; m.vy += (foe.vy - m.vy) * blend;
  const visible = sees(w, t, foe);
  if (!visible) m.since = 0; else if (!m.since) m.since = w.time;
  m.quiet += TICK;

  const left = ammo(w, t), reloading = t.cool > 0.6 || left <= (b.magazine > 2 ? p.reserve : 0);
  const rocketUp = b.second === 'straight' && !t.rocketIn;
  const s: Scene = { foes, friends, foe, ready: !reloading || rocketUp, outnumbered: Math.max(-1, Math.min(2, foes.length - friends.length - 1)) };

  // The shot
  if ((m.aimIn -= TICK) <= 0) {
    m.aimIn = p.every * range(w, 0.8, 1.2);
    takeAim(w, t, p, s, false);
  }
  t.lock = m.sure > 0;
  const ahead = visible ? lead(t, foe, m.vx * p.lead, m.vy * p.lead, b.shellSpeed) : Math.atan2(foe.y - t.y, foe.x - t.x);
  let aim = m.sure > 0 ? (m.off === null || !visible ? m.aim : ahead + m.off) : ahead;

  // What comes at it, and whether to shoot it down
  const stay = drivePath(w, t, null);
  let urgent: Danger | null = null;
  for (const d of dangers) {
    const i = meets(d.path, stay.x, stay.y);
    d.eta = i;
    if (i > 0 && (!urgent || i < urgent.eta)) urgent = d;
  }
  let block = urgent && !urgent.hard && left > 0 && p.parry > 0 && (t.eyes![urgent.id]![1] / (p.skew || 1) + 1) / 2 < p.parry ? parry(w, t, p, urgent) : null;
  // Only if the turret is nearly there, or if there is nowhere to go
  if (block !== null && Math.abs(angleDiff(block, t.horn)) > 0.35 && !(dangers.length && m.cornered)) block = null;
  if (block !== null) aim = block;

  // The straight rocket: down a long free line, or at somebody who has just fired
  let loose = false;
  if (rocketUp && block === null && visible && w.time > 1 && (Math.round(w.time / TICK) + t.seat * 7) % 6 === 0) {
    const kept = { aim: m.aim, sure: m.sure };
    takeAim(w, t, p, s, true);
    const busy = foe.cool > 0 ? 0.08 : 0;
    if (m.sure + busy >= p.sure + 0.12 && dist(t, foe) > STRAIGHT.blast + 1.5 && Math.abs(angleDiff(m.aim, t.horn)) < 0.05 && shot(w, t, t.horn, STRAIGHT.speed, 0, STRAIGHT.blast)) loose = true;
    Object.assign(m, kept);
  }

  // Its shield to where a shot comes from: with the turret if it turns with that, else with the hull further down
  const threat = w.shield && t.armoured ? urgent : null, from = threat ? { x: threat.path.x[threat.eta - 1]!, y: threat.path.y[threat.eta - 1]! } : foe;
  const face = w.shield && t.armoured ? Math.atan2(from.y - t.y, from.x - t.x) : null;
  const shut = w.shield === 'turret' && !!threat && block === null && t.hold === undefined && threat.eta * DT < 0.6;
  if (shut) aim = face!;

  // A grenade: the gun is not free for a shell meanwhile. Once the button is down it is thrown, also with a shield that turns with the gun
  const thrown = !shut && (block === null || t.hold !== undefined) ? tossing(w, t, p, foe, out) : null;
  if (thrown !== null) { aim = thrown; block = null; }

  turret(t, p, aim);
  const settled = w.time - m.since >= p.react * 0.6 || !visible;
  // The fewer shells are left, the better a shot has to be
  const away = dist(t, foe);
  const need = left <= p.reserve && away > 3.5 ? 0.6 : p.sure + (flying(w, t.id) / b.magazine) * 0.15 - Math.min(0.12, Math.max(0, m.quiet - 3) * 0.04);
  const aligned = Math.abs(angleDiff(aim, t.horn)) < Math.max(0.05, Math.min(0.12, 0.2 / away));
  if (block !== null) out.fire = Math.abs(angleDiff(block, t.horn)) < 0.07 && t.cool <= 0;
  else out.fire = !shut && !loose && thrown === null && w.time > 1 && t.cool <= 0 && left > 0 && settled && aligned && m.sure >= need && shot(w, t, t.horn, b.shellSpeed, b.bounces, 0) !== null;
  if (out.fire || loose) {
    // The shot goes a little elsewhere, more so on the move and in a hurry
    const worse = 1 + p.moving * (Math.hypot(t.vx, t.vy) > 0.5 ? 1 : 0) + p.hurry * (w.time - m.since < p.react + SETTLE ? 1 : 0);
    t.horn += wobble(w) * p.error * worse * (block === null ? 2 : 0.6);
    m.quiet = 0;
    m.aimIn = 0;
  }

  // The way
  if ((m.planIn -= TICK) <= 0 || (!m.way.length && m.planIn > p.plan * 0.5) || (reloading && out.fire)) {
    m.planIn = p.plan * range(w, 0.7, 1.3);
    choosePlace(w, t, p, s, close);
  }
  let want = alongWay(w, t);
  // A beginner stops to take aim
  if (p.halt && visible && m.sure >= p.sure && left > 0 && m.quiet < 1.5 && away < 9) want = null;
  if (Math.min(t.x, COLS - t.x, t.y, ROWS - t.y) < close + EDGE) want = inwards(t, middle);
  // Something new in the air: decides at once, else now and then
  const air = dangers.length + (w.lobs?.filter((o) => o.of - o.t >= p.react).length ?? 0), news = air > m.seen;
  m.seen = air;
  let go = want;
  if (dangers.length || w.mines.length || w.lobs?.length) {
    if (news || (m.goIn -= TICK) <= 0) {
      m.goIn = p.steer;
      const way = steerClear(w, t, p, want, dangers, close, face);
      // The first move is not quite the right one, and is put right over the next ones
      m.slip = news ? wobble(w) * p.clumsy * 2 : (m.slip ?? 0) / 2;
      m.go = way.go === want ? null : way.go === null ? null : way.go + m.slip;
      m.cornered = way.hit;
      // Stays put if that is the safe thing
      if (way.go === null && want !== null) m.go = STAY;
    }
    if (m.go !== null) go = m.go === STAY ? null : m.go;
  } else { m.go = null; m.goIn = 0; }
  // Nowhere to go: the nearer end of the hull to it, and away
  if (w.shield === 'both' && threat && m.cornered) go = face! + Math.PI;
  if (go !== null) { out.mx = Math.cos(go); out.my = Math.sin(go); }
  if (w.shield === 'tank') Object.assign(out, leversTo(t.hull, go, face));

  if ((m.mineIn -= TICK) <= 0 && lays(w, t, s, go)) {
    m.mineIn = p.mineEvery * range(w, 0.7, 1.3);
    out.mine = true;
    m.planIn = 0;
  }
  if (loose) out.mine = true;
  return out;
}

/** In go: the way out is not to move at all */
const STAY = 99;

/** The way downhill in steps to the middle */
function inwards(t: Tank, middle: readonly number[]): number {
  const c = Math.floor(t.x), r = Math.floor(t.y), here = middle[r * COLS + c] ?? -1;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const x = c + dx, y = r + dy;
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
    const there = middle[y * COLS + x]!;
    if (there >= 0 && there < here) return Math.atan2(y + 0.5 - t.y, x + 0.5 - t.x);
  }
  return Math.atan2(ROWS / 2 - t.y, COLS / 2 - t.x);
}
