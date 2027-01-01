/** How the enemies think. One mind for all of them, what makes them different is in content.ts. */
import { BODY, ROCKET, SEARCH, SHELL, TICK, type Kind, type Wits } from './content';
import { COLS, ROWS, cellAt, flow, fly, lineBetween, stopsShell, stopsTank, type Flying, type Grid } from './map';
import { next, range } from './rng';
import { angleDiff, buildOf, charges, muzzle, reachOf, sideOf, spares, still, turnTo, type Input, type Tank, type World } from './world';

const FAR = 34;
/** Directions of the sweep for shots over two walls, fine enough for a beetle across the desk */
const SWEEP = 250;
/** Room a minelayer wants around the spot, in tiles */
const ROOM = 2.6;
/** Seconds for which one that has lost sight of somebody still shoots off walls at them */
const RECALL = 4;

/** Something in the air to get out of the way of */
export type Threat = Flying & { owner: number };
/** Shells and rockets, as far as they are seen after this delay */
function threats(w: World): readonly Threat[] {
  const shells = w.slow ? w.shells.filter((s) => w.time - (s.born ?? 0) >= w.slow!) : w.shells;
  if (!w.rockets?.length) return shells;
  return [...shells, ...w.rockets.map((o) => ({ ...o, vx: Math.cos(o.angle) * ROCKET.speed, vy: Math.sin(o.angle) * ROCKET.speed }))];
}

/**
 * Updates which shells and rockets this tank has seen. Each shell is rolled once on first sight (-1: ignored for good,
 * otherwise the world time at which the tank notices it).
 */
function noticeThreats(w: World, t: Tank, k: Kind, wits: Wits): void {
  if (!k.mind.dodge || !wits.dodge || wits.react === null) { delete t.saw; return; }
  const rockets = w.rockets ?? [];
  if (!w.shells.length && !rockets.length) { delete t.saw; return; }
  const saw = (t.saw ??= {}), live = new Set<string>(), chance = wits.dodge * k.mind.dodge, delay = wits.react + (w.slow ?? 0);
  const check = (key: string, o: { x: number; y: number; owner: number }): void => {
    live.add(key);
    if (key in saw) return;
    if (spares(w, t, o.owner)) return;
    if (wits.sight && lineBetween(w.grid, t, o) !== 'nothing') return;
    saw[key] = chance >= 1 || next(w) < chance ? w.time + delay : -1;
  };
  for (const s of w.shells) check(`${s.id}`, s);
  for (const o of rockets) check(`r${o.id}`, o);
  for (const key in saw) if (!live.has(key)) delete saw[key];
  if (!Object.keys(saw).length) delete t.saw;
}

/** Shells and rockets this tank has noticed and decided to dodge */
function noticedThreats(w: World, t: Tank, wits: Wits): Threat[] {
  const saw = t.saw;
  if (!saw) return [];
  const out: Threat[] = [];
  const take = (key: string, s: Threat): void => {
    const at = saw[key];
    if (at === undefined || at < 0 || w.time + 1e-9 < at) return;
    if (wits.sight && lineBetween(w.grid, t, s) !== 'nothing') return;
    out.push(s);
  };
  for (const s of w.shells) take(`${s.id}`, s);
  for (const o of w.rockets ?? []) take(`r${o.id}`, { ...o, vx: Math.cos(o.angle) * ROCKET.speed, vy: Math.sin(o.angle) * ROCKET.speed });
  return out;
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }, d: number): boolean => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < d * d;

/** Follows a shell that is not there yet, bounces included. 1: it gets a foe first, -1: itself, a friend or a mine next to them, 0: nobody. */
export function trace(w: World, t: Tank, a: number, k: Kind): -1 | 0 | 1 {
  const side = sideOf(t);
  // Called many times a step, so only the living and no square roots
  const up = w.tanks.filter((o) => o.alive);
  // Mines that would take one of its own along if a shell set them off
  const risky = w.mines.filter((m) => up.some((o) => sideOf(o) === side && near(o, m, reachOf(m) + BODY)));
  const at = muzzle(w.grid, t, a);
  if (!at) return 0;
  const s = { ...at, vx: Math.cos(a), vy: Math.sin(a) };
  let left = k.gun.bounces, bounced = false;
  // In the same steps as the real shell, or a long shot over a wall comes out elsewhere
  const step = k.gun.speed * TICK;
  for (let way = 0; way < FAR; way += step) {
    if (fly(w.grid, s, step, SHELL)) { if (--left < 0) return 0; bounced = true; }
    for (const o of up) {
      if (o === t && !bounced) continue;
      const friend = sideOf(o) === side;
      if (near(o, s, friend ? 0.75 : 0.5) && !spares(w, o, t.id)) return friend ? -1 : 1;
    }
    if (risky.length && risky.some((m) => near(m, s, 0.34))) return -1;
  }
  return 0;
}
export const wouldHit = (w: World, t: Tank, a: number, k: Kind): boolean => trace(w, t, a, k) === 1;

/** Ways to the foe over one wall: the foe is mirrored in every wall face that is between the two and the right way round */
export function mirrored(w: World, t: Tank, foe: Tank): number[] {
  const found: number[] = [];
  for (const upright of [true, false]) {
    const u = upright ? t.x : t.y, v = upright ? t.y : t.x, fu = upright ? foe.x : foe.y, fv = upright ? foe.y : foe.x;
    const wall = (a: number, b: number): boolean => stopsShell(w.grid, upright ? a : b, upright ? b : a);
    for (let line = 0; line <= (upright ? COLS : ROWS); line++)
      // side: where the open desk is, seen from the line
      for (const side of [-1, 1]) {
        const at = line + side * SHELL;
        if ((u - at) * side <= 0 || (fu - at) * side <= 0) continue;
        const image = 2 * at - fu, hit = v + ((fv - v) * (u - at)) / (u - image);
        if (!wall(line - side * 0.5, hit) || wall(line + side * 0.5, hit)) continue;
        found.push(upright ? Math.atan2(fv - v, image - u) : Math.atan2(image - u, fv - v));
      }
  }
  return found;
}

/** A shot around the corner, null if none turns up. One wall is worked out at once, the one closest to the horn first. More walls take a sweep that goes on where it stopped. */
function bankShot(w: World, t: Tank & { seek?: number }, k: Kind, foe: Tank, sweep = true): number | null {
  const near = mirrored(w, t, foe).sort((a, b) => Math.abs(angleDiff(a, t.horn)) - Math.abs(angleDiff(b, t.horn)));
  for (const a of near) if (wouldHit(w, t, a, k)) return a;
  if (!sweep) return null;
  for (let i = 0; i < k.aim.bank; i++) {
    t.seek = ((t.seek ?? 0) + 1) % SWEEP;
    const a = (t.seek / SWEEP) * Math.PI * 2 - Math.PI;
    if (wouldHit(w, t, a, k)) return a;
  }
  return null;
}

/** Points the turret at where it saw somebody last, without firing */
function aimAtLast(t: Tank): void {
  t.lock = false;
  if (t.seen && Math.hypot(t.seen.x - t.x, t.seen.y - t.y) > 0.2) t.aim = Math.atan2(t.seen.y - t.y, t.seen.x - t.x);
}

const SHOT_MODES = ['seen', 'one', 'all'] as const;
type ShotMode = (typeof SHOT_MODES)[number];

/** others: more foes to shoot at straight away if the closest one is covered */
function takeAim(w: World, t: Tank, k: Kind, closest: Tank | null, others: readonly Tank[], mode: ShotMode = 'all', sight = false): void {
  if (mode === 'seen') {
    if (!closest) { aimAtLast(t); return; }
    const direct = k.gun.bounces ? { ...k, gun: { ...k.gun, bounces: 0 } } : k;
    const open = (o: Tank): boolean => lineBetween(w.grid, t, o) === 'nothing' && wouldHit(w, t, Math.atan2(o.y - t.y, o.x - t.x), direct);
    const seen = open(closest) ? closest : others.find((o) => o !== closest && open(o));
    if (!seen) { aimAtLast(t); return; }
    const d = Math.hypot(seen.x - t.x, seen.y - t.y), ahead = (d / k.gun.speed) * k.aim.lead;
    const straight = Math.atan2(seen.y + seen.vy * ahead - t.y, seen.x + seen.vx * ahead - t.x);
    t.lock = true;
    t.aim = straight + range(w, -k.aim.off, k.aim.off);
    return;
  }
  const direct = mode === 'one' && k.gun.bounces ? { ...k, gun: { ...k.gun, bounces: 0 } } : k;
  const open = (o: Tank): boolean => (mode === 'all' || lineBetween(w.grid, t, o) === 'nothing') && wouldHit(w, t, Math.atan2(o.y - t.y, o.x - t.x), direct);
  const seen = open(closest!) ? closest! : others.find((o) => o !== closest && open(o));
  const foe = seen ?? closest!;
  const d = Math.hypot(foe.x - t.x, foe.y - t.y), ahead = (d / k.gun.speed) * k.aim.lead;
  const straight = Math.atan2(foe.y + foe.vy * ahead - t.y, foe.x + foe.vx * ahead - t.x);
  const plain = Math.atan2(foe.y - t.y, foe.x - t.x), off = () => range(w, -k.aim.off, k.aim.off);
  if (seen) { t.lock = true; t.aim = straight + off(); return; }
  if (k.gun.bounces) {
    const bankKind = mode === 'one' && k.gun.bounces > 1 ? { ...k, gun: { ...k.gun, bounces: 1 } } : k;
    // An aim around the corner that still works is kept
    if (t.lock && wouldHit(w, t, t.aim, bankKind)) return;
    const a = bankShot(w, t, bankKind, foe, mode === 'all');
    if (a !== null) {
      // Over a long way a small error is a clean miss, and the cannon never fires at those
      const rough = a + off() * 0.3;
      t.lock = true;
      t.aim = wouldHit(w, t, rough, bankKind) ? rough : a;
      return;
    }
  }
  if (sight) { aimAtLast(t); return; }
  t.lock = false;
  t.aim = plain + range(w, -0.7, 0.7);
}

interface Goal { steps: readonly number[]; range: number; wait: boolean }
/** Tiles of the straight way that somebody who goes around keeps out of: from so many before the goal to so many */
const NECK = [2, 6] as const;
/** How much longer the other way may be */
const LONGER = { times: 2, more: 8 };
/**
 * Steps to a place. Some of them come from the other side: they keep out of the last stretch of the shortest way and remember that for
 * as long as the place is about the same, or they would turn around as soon as the other way is the shorter one.
 */
function stepsTo(t: Tank, ground: Grid, to: { x: number; y: number }, wits: Wits | undefined): readonly number[] {
  const plain = flow(ground, [to]), here = Math.floor(t.y) * COLS + Math.floor(t.x), long = plain[here]!;
  // The same ones all the time, spread evenly over their numbers
  if (!wits?.around || (t.id * 0.618 + 0.3) % 1 >= wits.around) return plain;
  if (!t.round || Math.hypot(t.round.x - to.x, t.round.y - to.y) > 3) {
    if (long <= NECK[1]) return plain;
    const shut: number[] = [];
    for (let at = here; plain[at]! > NECK[0]; ) {
      const next = [at - COLS, at + COLS, ...(at % COLS ? [at - 1] : []), ...(at % COLS < COLS - 1 ? [at + 1] : [])].find((i) => plain[i] === plain[at]! - 1);
      if (next === undefined) break;
      at = next;
      if (plain[at]! <= NECK[1]) shut.push(at);
    }
    const other = flow(ground.map((c, i) => (shut.includes(i) ? 1 : c)), [to]), far = other[here]!;
    t.round = { x: to.x, y: to.y, shut: far >= 0 && far <= long * LONGER.times + LONGER.more ? shut : [] };
  }
  const { shut } = t.round;
  if (!shut.length) return plain;
  const other = flow(ground.map((c, i) => (shut.includes(i) ? 1 : c)), [to]);
  return other[here]! >= 0 ? other : plain;
}
/** Where to drive when acting on sight only: to the last seen place, waiting there, then looking after SEARCH seconds */
function wayFor(w: World, t: Tank, k: Kind, steps: readonly number[], ground: Grid, sight: boolean, seesFoe: boolean): Goal {
  const usual: Goal = { steps, range: k.mind.range, wait: false };
  if (!sight || seesFoe) return usual;
  const since = Math.max(t.seen?.at ?? 0, t.woke ?? 0);
  if (w.time - since >= (w.wits?.search ?? SEARCH)) {
    if (!w.wits?.around || t.kind === 'supply') return usual;
    const side = sideOf(t), foes = w.tanks.filter((o) => o.alive && sideOf(o) !== side), near = foes.reduce((a, b) => (Math.hypot(b.x - t.x, b.y - t.y) < Math.hypot(a.x - t.x, a.y - t.y) ? b : a));
    return { steps: stepsTo(t, ground, near, w.wits), range: k.mind.range, wait: false };
  }
  if (!t.seen) return { steps, range: k.mind.range, wait: true };
  // A supply tank flees from where it last saw somebody instead of driving there
  if (t.kind === 'supply') return { steps: flow(ground, [t.seen]), range: k.mind.range, wait: false };
  if (Math.hypot(t.seen.x - t.x, t.seen.y - t.y) < 1) return { steps, range: 0, wait: true };
  const toSeen = stepsTo(t, ground, t.seen, w.wits);
  const here = toSeen[Math.floor(t.y) * COLS + Math.floor(t.x)] ?? -1;
  if (here <= 0) return { steps, range: 0, wait: true };
  return { steps: toSeen, range: 0, wait: false };
}

/** What moves one that sees somebody, beside its range: across the line between the two, now one way and now the other, and apart from the others at the same foe */
interface Mood { ux: number; uy: number; weave: number; foe: Tank; others: readonly Tank[] }
function moodOf(w: World, t: Tank, visible: readonly Tank[]): Mood | undefined {
  const weave = w.wits?.weave;
  if (!weave || !visible.length) return undefined;
  const foe = visible.reduce((a, b) => (Math.hypot(b.x - t.x, b.y - t.y) < Math.hypot(a.x - t.x, a.y - t.y) ? b : a)), d = Math.hypot(foe.x - t.x, foe.y - t.y) || 1, side = sideOf(t);
  return {
    ux: (foe.x - t.x) / d, uy: (foe.y - t.y) / d, foe, weave: weave * (Math.sin(w.time * (1 + (t.id % 4) * 0.2) + t.id * 2.4) < 0 ? -1 : 1),
    others: w.tanks.filter((o) => o !== t && o.alive && !o.post && sideOf(o) === side && Math.hypot(o.x - foe.x, o.y - foe.y) < 9),
  };
}

/** How good it is to walk this way */
function worth(w: World, t: Tank, k: Kind, a: number | null, goal: Goal, coming: readonly Threat[], speed: number, ground: Grid = w.grid, mood?: Mood): number {
  const dx = a === null ? 0 : Math.cos(a), dy = a === null ? 0 : Math.sin(a), m = k.mind;
  let score = next(w) * 0.8;
  if (a === null) score += goal.wait ? 0.9 : -1;
  else {
    const px = -dy * 0.4, py = dx * 0.4;
    const shut = (d: number) => stopsTank(ground, t.x + dx * d, t.y + dy * d) || stopsTank(ground, t.x + dx * d + px, t.y + dy * d + py) || stopsTank(ground, t.x + dx * d - px, t.y + dy * d - py);
    if (shut(0.6)) return -100;
    score -= (shut(1.2) ? 3 : 0) + (shut(2) ? 1 : 0);
    if (!goal.wait && t.go !== null) score += Math.cos(angleDiff(a, t.go)) * 0.7;
  }
  const x = t.x + dx * 1.3, y = t.y + dy * 1.3;
  if (mood && a !== null) {
    const across = dx * -mood.uy + dy * mood.ux;
    score += across * mood.weave + Math.abs(across) * Math.abs(mood.weave) * 0.4;
    // From two sides: whoever stands in the same direction from the foe is left
    const from = Math.atan2(t.y - mood.foe.y, t.x - mood.foe.x), then = Math.atan2(y - mood.foe.y, x - mood.foe.x);
    for (const o of mood.others) {
      const own = Math.atan2(o.y - mood.foe.y, o.x - mood.foe.x), gap = Math.abs(angleDiff(from, own));
      if (gap < 1) score += (Math.abs(angleDiff(then, own)) - gap) * Math.abs(mood.weave);
    }
  }
  const side = sideOf(t), wary = m.wary ?? 1;
  for (const mine of charges(w)) {
    if (m.blind && w.tanks.some((o) => o.id === mine.owner && sideOf(o) !== side)) continue;
    const blast = reachOf(mine);
    score -= 9 * wary * Math.max(0, 1 - Math.hypot(mine.x - x, mine.y - y) / (blast + 0.9));
    // Already inside the blast: every step away counts, more than anything else
    const now = Math.hypot(mine.x - t.x, mine.y - t.y);
    if (now < blast + 0.8) score += (Math.hypot(mine.x - x, mine.y - y) - now) * 8 * wary;
  }
  for (const o of w.tanks) if (o !== t && o.alive && sideOf(o) === side) score -= Math.max(0, 1.8 - Math.hypot(o.x - x, o.y - y));
  if (m.dodge)
    for (const s of coming) {
      if (spares(w, t, s.owner)) continue;
      // The closest they get to each other within the next second, if both go on like this
      const vx = s.vx - dx * speed, vy = s.vy - dy * speed, rx = s.x - t.x, ry = s.y - t.y;
      const when = Math.max(0, Math.min(1, -(rx * vx + ry * vy) / (vx * vx + vy * vy)));
      if (when > 0 && Math.hypot(rx + vx * when, ry + vy * when) < 0.75) score -= 10 * m.dodge * (1.2 - when);
    }
  if (!goal.wait) {
    const here = goal.steps[Math.floor(t.y) * COLS + Math.floor(t.x)] ?? -1, there = cellAt(ground, x, y) ? -1 : goal.steps[Math.floor(y) * COLS + Math.floor(x)] ?? -1;
    if (here >= 0 && there >= 0) {
      if (here > goal.range) score += (here - there) * m.push;
      if (here < goal.range - 2) score -= (here - there) * m.push;
    }
  }
  return score;
}

/** Ways out that are long enough to leave a blast */
function roomy(w: World, t: Tank): boolean {
  let ways = 0;
  for (let i = 0; i < 8; i++) {
    const dx = Math.cos((i / 8) * Math.PI * 2), dy = Math.sin((i / 8) * Math.PI * 2);
    let d = 0.4;
    while (d <= ROOM && !stopsTank(w.grid, t.x + dx * d, t.y + dy * d)) d += 0.4;
    if (d > ROOM) ways++;
  }
  return ways >= 4;
}

function chooseWay(w: World, t: Tank, k: Kind, goal: Goal, coming: readonly Threat[], speed: number, ground?: Grid, mood?: Mood): void {
  let best = worth(w, t, k, null, goal, coming, speed, ground, mood);
  let go: number | null = null;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, v = worth(w, t, k, a, goal, coming, speed, ground, mood);
    if (v > best) { best = v; go = a; }
  }
  t.go = go;
}

/** steps: to the closest foe. any: shoots at whichever foe is in the open, not only at the closest one. coming: what it has noticed. ground: the map as it is for this one's tracks, if it is another one for it. */
export function think(w: World, t: Tank, k: Kind, steps: readonly number[] = w.flow, any = false, coming?: readonly Threat[], ground?: Grid): Input {
  const side = sideOf(t), out = still(), foes = w.tanks.filter((o) => o.alive && sideOf(o) !== side);
  if (!foes.length) return out;
  const closestOf = (list: readonly Tank[]): Tank => list.reduce((a, b) => (Math.hypot(b.x - t.x, b.y - t.y) < Math.hypot(a.x - t.x, a.y - t.y) ? b : a));
  const wits = w.wits, limited = !!wits && !k.boss, sight = limited && wits.sight;
  const mode: ShotMode = limited ? SHOT_MODES[k.aim.walls]! : 'all';
  const speed = limited ? k.speed * wits.speed : k.speed;
  const turret = limited ? k.aim.turn * wits.turret : k.aim.turn;
  const visible = sight ? foes.filter((o) => lineBetween(w.grid, t, o) === 'nothing') : foes;
  if (sight && visible.length) {
    const spot = closestOf(visible);
    t.seen = { x: spot.x, y: spot.y, at: w.time };
  }

  const aimTarget = mode === 'seen' ? (visible.length ? closestOf(visible) : null) : (visible.length ? closestOf(visible) : closestOf(foes));
  const aimOthers = mode === 'seen' ? visible : (any ? foes : []);
  // Off a wall only at somebody it has seen not long ago, or a shot would come out of nowhere. One that waits for shots over two walls knows its corner.
  const blind = sight && !!wits.fire && !visible.length && (k.aim.walls === 2 ? w.time < RECALL : !t.seen || w.time - t.seen.at > RECALL);
  if ((t.look -= TICK) <= 0) {
    t.look = k.aim.every * range(w, 0.8, 1.2);
    if (blind) aimAtLast(t);
    else takeAim(w, t, k, aimTarget, aimOthers, mode, sight);
  }
  t.horn = turnTo(t.horn, t.aim, turret * TICK);
  const direct = mode === 'seen' && k.gun.bounces ? { ...k, gun: { ...k.gun, bounces: 0 } } : k;
  const aimsSeen = mode !== 'seen' || visible.some((o) => Math.abs(angleDiff(Math.atan2(o.y - t.y, o.x - t.x), t.horn)) < 0.65);
  // A shot at a lead aim would miss the current spot of a moving target; check the line to where it is now
  const aimed = (): boolean => {
    if (mode !== 'seen' || !visible.length) return wouldHit(w, t, t.horn, direct);
    return visible.some((o) => wouldHit(w, t, Math.atan2(o.y - t.y, o.x - t.x), direct));
  };
  // A burst ends when nobody is left to shoot at
  if (limited && wits.fire && !t.lock) t.burst = 0;
  // The first second belongs to the players
  if (aimsSeen && t.lock && t.cool <= 0 && w.time > 1 && Math.abs(angleDiff(t.aim, t.horn)) < 0.04 && (t.burst > 0 || aimed())) {
    out.fire = true;
    if (t.burst <= 0) t.burst = k.gun.burst;
  }

  if (k.speed) {
    if (wits && !coming) noticeThreats(w, t, k, wits);
    if ((t.steer -= TICK) <= 0) {
      t.steer = k.mind.steer ?? (k.mind.dodge >= 0.7 ? 0.12 : range(w, 0.25, 0.5));
      const goal = wayFor(w, t, k, steps, ground ?? w.grid, sight, visible.length > 0);
      chooseWay(w, t, k, goal, coming ?? (wits ? noticedThreats(w, t, wits) : threats(w)), speed, ground, limited && t.kind !== 'supply' ? moodOf(w, t, visible) : undefined);
    }
    if (t.go !== null) { out.mx = Math.cos(t.go); out.my = Math.sin(t.go); }
  }
  if (k.mines && (t.mineIn -= TICK) <= 0) {
    t.mineIn = k.mind.mineEvery * range(w, 0.7, 1.4);
    const clear = buildOf(t).mineRadius + 1;
    out.mine = roomy(w, t) && !w.mines.some((o) => near(o, t, clear)) &&
      w.tanks.every((o) => o === t || !o.alive || sideOf(o) !== side || !near(o, t, clear));
    // Leaves at once
    if (out.mine) t.steer = 0.05;
  }
  return out;
}
