/** How the enemies think. One mind for all of them, what makes them different is in content.ts. */
import { BODY, MINE, PUSH, ROCKET, SEARCH, SHELL, TEAM, TICK, type Kind, type Wits } from './content';
import { COLS, EMPTY, ROWS, SUGAR, cellAt, flow, fly, lineBetween, stopsShell, stopsTank, type Flying, type Grid } from './map';
import { next, range } from './rng';
import { NOBODY, angleDiff, buildOf, charges, flying, muzzle, reachOf, rocketOf, sideOf, spared, spares, still, turnTo, type Input, type Tank, type World } from './world';

const FAR = 34;
/** Directions of the sweep for shots over two walls, fine enough for a beetle across the desk */
const SWEEP = 250;
/** Room a minelayer wants around the spot, in tiles */
const ROOM = 2.6;
/** Seconds for which one that has lost sight of somebody still shoots off walls at them */
const RECALL = 4;
/** So many seconds ahead it reckons with where its own are driving, when it shoots */
const AHEAD = 0.8;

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
  // In a pack there is always somebody close beside the line
  const beside = w.wits ? 0.62 : 0.75;
  for (let way = 0, when = 0; way < FAR; way += step, when = Math.min(AHEAD, when + TICK)) {
    if (fly(w.grid, s, step, SHELL)) { if (--left < 0) return 0; bounced = true; }
    for (const o of up) {
      if (o === t && !bounced) continue;
      const friend = sideOf(o) === side;
      if (near(o, s, friend ? beside : 0.5) && !spares(w, o, t.id)) return friend ? -1 : 1;
      // One of its own that is about to drive into the line
      if (friend && o !== t && t.kind && near({ x: o.x + o.vx * when, y: o.y + o.vy * when }, s, beside) && !spares(w, o, t.id)) return -1;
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
  if (t.front) { t.aim = Math.atan2(t.front.y - t.y, t.front.x - t.x); return; }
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
    if (!seen) { aimAtLast(t); t.look = Math.min(t.look, 0.1); return; }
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

/** The others of its side that are on their way */
const mates = (w: World, t: Tank): Tank[] => w.tanks.filter((o) => o !== t && o.alive && !o.post && !o.arrives && !!o.kind && sideOf(o) === sideOf(t));
const busy = (w: World, o: Tank): boolean => w.time - (o.kept ?? -9) < TEAM.busy;
/** The closest one, but not the same one for everybody */
function foeFor(w: World, t: Tank, list: readonly Tank[]): Tank {
  const team = w.wits?.team ?? 0, away = (o: Tank): number => Math.hypot(o.x - t.x, o.y - t.y);
  if (!team || list.length < 2) return list.reduce((a, b) => (away(b) < away(a) ? b : a));
  const after = mates(w, t).filter((o) => busy(w, o)).map((o) => o.mark);
  const far = (o: Tank): number => away(o) + team * (TEAM.share * after.filter((id) => id === o.id).length - (t.mark === o.id ? TEAM.share / 2 : 0));
  return list.reduce((a, b) => (far(b) < far(a) ? b : a));
}
/** Somebody who cannot do much right now: steers a missile, has nothing in the barrel, or is the last one */
function weak(w: World, foe: Tank): boolean {
  const seats = w.tanks.filter((o) => sideOf(o) === sideOf(foe));
  return !!rocketOf(w, foe.id) || flying(w, foe.id) >= buildOf(foe).magazine || (seats.length > 1 && seats.every((o) => o === foe || !o.alive));
}
/** What one knows the others around know as well */
function tells(w: World, t: Tank, spot: Tank): void {
  const team = w.wits?.team, reach = (w.wits?.call ?? 0) * (team ?? 0);
  if (!team || (Math.round(w.time / TICK) + t.id * 7) % 30) return;
  // A toad hears by itself, see foes.ts
  for (const o of mates(w, t)) if (o.kind !== 'toad' && !busy(w, o) && Math.hypot(o.x - t.x, o.y - t.y) < reach) o.seen = { x: spot.x, y: spot.y, at: w.time };
}
/**
 * At the last corner before somebody: it waits for those that are about to be there as well, and until it has loaded, and then they come
 * out together. Not for long, and not twice in a row.
 */
function holds(w: World, t: Tank, goal: Goal): boolean {
  const team = w.wits?.team;
  if (!team || t.kind === 'supply' || w.time < (t.roams ?? 0)) return false;
  if (t.held !== undefined && w.time - t.held > TEAM.again) delete t.held;
  let at = Math.floor(t.y) * COLS + Math.floor(t.x);
  for (let i = 0; i < 2; i++) at = [at - COLS, at + COLS, ...(at % COLS ? [at - 1] : []), ...(at % COLS < COLS - 1 ? [at + 1] : [])].find((n) => goal.steps[n] === goal.steps[at]! - 1) ?? at;
  const next = { x: (at % COLS) + 0.5, y: Math.floor(at / COLS) + 0.5 }, away = (o: { x: number; y: number }, p: { x: number; y: number }): number => Math.hypot(o.x - p.x, o.y - p.y);
  const foe = w.tanks.find((o) => o.alive && sideOf(o) !== sideOf(t) && away(o, next) < TEAM.close && lineBetween(w.grid, next, o) === 'nothing');
  if (!foe || weak(w, foe)) return false;
  const others = mates(w, t), loads = t.cool > TEAM.empty / 2 / team;
  const comes = !others.some((o) => o.mark === foe.id && busy(w, o)) && others.some((o) => !busy(w, o) && o.held === undefined && away(o, foe) < TEAM.close * 1.3 && Math.hypot(o.vx, o.vy) > 0.3);
  if (!loads && !comes) return false;
  t.held ??= w.time;
  return w.time - t.held < TEAM.hold * team;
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
function stepsTo(t: Tank, ground: Grid, to: { x: number; y: number }, wits: Wits | undefined, kept = false): readonly number[] {
  const plain = flow(ground, [to]), here = Math.floor(t.y) * COLS + Math.floor(t.x), long = plain[here]!;
  // The same ones all the time, spread evenly over their numbers
  const [few, many] = TEAM.round, share = Math.max(wits?.around ?? 0, kept && wits?.team ? few + (many - few) * wits.team : 0);
  if (!share || (t.id * 0.618 + 0.3) % 1 >= share) return plain;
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
const pushes = (w: World): boolean => (w.wits?.out ?? Infinity) <= PUSH.out;
/** One nobody can get to, and who cannot get out: through the cubes then */
const freed = (ground: Grid): Grid => ground.map((c) => (c === SUGAR ? EMPTY : c));
/** A place anywhere that it gets to, another one every few seconds */
function roam(w: World, t: Tank, ground: Grid): Goal {
  for (let i = 0; i < 12; i++) {
    const at = (Math.floor((t.roams ?? w.time) / 1.5) * 97 + t.id * 53 + i * 71) % (COLS * ROWS);
    if (ground[at]) continue;
    const steps = flow(ground, [{ x: (at % COLS) + 0.5, y: Math.floor(at / COLS) + 0.5 }]);
    if (steps[Math.floor(t.y) * COLS + Math.floor(t.x)]! > 2) return { steps, range: 0, wait: false };
  }
  return { steps: w.flow, range: 0, wait: false };
}
/** Mines that lie there are walls to whoever has another way */
export function around(w: World, t: Tank, ground: Grid): Grid {
  const lying = w.mines.filter((m) => m.owner === NOBODY && m.t === MINE.fuse && (Math.floor(m.x) !== Math.floor(t.x) || Math.floor(m.y) !== Math.floor(t.y)));
  if (!lying.length) return ground;
  const out = ground.slice();
  for (const m of lying) out[Math.floor(m.y) * COLS + Math.floor(m.x)] = 1;
  return out;
}
/** Nobody in sight: to where it has seen somebody just now, to where somebody was heard, and otherwise right to the people. It never waits. */
function chase(w: World, t: Tank, k: Kind, ground: Grid): Goal {
  if (t.kind === 'supply' || w.time < (t.roams ?? 0)) return roam(w, t, around(w, t, ground));
  const away = (p: { x: number; y: number }): number => Math.hypot(p.x - t.x, p.y - t.y), side = sideOf(t), foes = w.tanks.filter((o) => o.alive && sideOf(o) !== side);
  const known = [...(t.seen && w.time - t.seen.at < PUSH.seen ? [t.seen] : []), ...(w.heard && w.time - w.heard.at < PUSH.heard ? [w.heard] : [])].find((p) => away(p) > 1.5);
  const to = known ?? foes.reduce((a, b) => (away(b) < away(a) ? b : a)), here = Math.floor(t.y) * COLS + Math.floor(t.x);
  // While somebody is kept busy the others come from another side
  const safe = around(w, t, ground), kept = !!w.wits?.team && mates(w, t).some((o) => busy(w, o) && o.mark !== undefined && foes.some((f) => f.id === o.mark && Math.hypot(f.x - to.x, f.y - to.y) < 4));
  let steps = stepsTo(t, safe, to, w.wits, kept);
  if (steps[here]! < 0 && safe !== ground) steps = stepsTo(t, ground, to, w.wits, kept);
  if (steps[here]! < 0) {
    steps = flow(freed(ground), [to]);
    breaks(w, t, steps);
  }
  // The gun points to where somebody has to come from: some tiles ahead on its way
  let at = here;
  for (let i = 0; i < PUSH.front; i++) {
    const on = [at - COLS, at + COLS, ...(at % COLS ? [at - 1] : []), ...(at % COLS < COLS - 1 ? [at + 1] : [])].find((n) => steps[n] === steps[at]! - 1);
    if (on === undefined) break;
    at = on;
  }
  t.front = at === here ? { x: to.x, y: to.y } : { x: (at % COLS) + 0.5, y: Math.floor(at / COLS) + 0.5 };
  return { steps, range: k.gun.most ? 0 : 3, wait: false };
}
/** Along the middle of the tiles of its way: in a lane of one tile, a little off the middle, every way looks shut */
function rail(t: Tank, steps: readonly number[]): number | null {
  const c = Math.floor(t.x), r = Math.floor(t.y), here = r * COLS + c, on = [[0, -1], [0, 1], [-1, 0], [1, 0]].find(([dx, dy]) => c + dx! >= 0 && c + dx! < COLS && steps[here + dx! + dy! * COLS] === steps[here]! - 1);
  if (!on) return null;
  const [dx, dy] = on as [number, number], side = dx ? r + 0.5 - t.y : c + 0.5 - t.x;
  return dx ? Math.atan2(side * 2, dx) : Math.atan2(dy, side * 2);
}
/** It drives through the cubes that lock it in */
function breaks(w: World, t: Tank, steps: readonly number[]): void {
  const here = Math.floor(t.y) * COLS + Math.floor(t.x);
  const next = [here - COLS, here + COLS, here - 1, here + 1].find((i) => w.grid[i] === SUGAR && steps[i] === steps[here]! - 1);
  if (next === undefined) return;
  w.grid[next] = EMPTY;
  w.events.push(['crumble', (next % COLS) + 0.5, Math.floor(next / COLS) + 0.5, t.id]);
}
/** Where to drive when acting on sight only: to the last seen place, waiting there, then looking after SEARCH seconds */
function wayFor(w: World, t: Tank, k: Kind, steps: readonly number[], ground: Grid, sight: boolean, seesFoe: boolean): Goal {
  const usual: Goal = { steps, range: k.mind.range, wait: false };
  if (!sight || seesFoe) return usual;
  if (pushes(w)) return chase(w, t, k, ground);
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
  const foe = foeFor(w, t, visible), d = Math.hypot(foe.x - t.x, foe.y - t.y) || 1, side = sideOf(t);
  return {
    ux: (foe.x - t.x) / d, uy: (foe.y - t.y) / d, foe, weave: weave * (Math.sin(w.time * (1 + (t.id % 4) * 0.2) + t.id * 2.4) < 0 ? -1 : 1),
    others: w.tanks.filter((o) => o !== t && o.alive && !o.post && sideOf(o) === side && Math.hypot(o.x - foe.x, o.y - foe.y) < 9),
  };
}

/** With nothing in the barrel: to the closest place where whoever it sees does not see it, if it is there before it has loaded. Out again it comes by itself, see holds. */
function cover(w: World, t: Tank, k: Kind, visible: readonly Tank[], ground: Grid, speed: number): Goal | null {
  if (!w.wits?.team || !k.gun.most || t.burst > 0 || t.cool < TEAM.empty / w.wits.team || w.time < (t.roams ?? 0)) return null;
  const own = flow(ground, [t]), c = Math.floor(t.x), r = Math.floor(t.y), most = Math.min(TEAM.cover, speed * t.cool + 0.5);
  let best: { x: number; y: number } | null = null, least = most + 0.01;
  for (let y = Math.max(0, r - TEAM.cover); y <= Math.min(ROWS - 1, r + TEAM.cover); y++)
    for (let x = Math.max(0, c - TEAM.cover); x <= Math.min(COLS - 1, c + TEAM.cover); x++) {
      const steps = own[y * COLS + x]!, spot = { x: x + 0.5, y: y + 0.5 };
      if (steps < 1 || steps >= least || visible.some((o) => lineBetween(w.grid, spot, o) === 'nothing')) continue;
      least = steps;
      best = spot;
    }
  return best && { steps: flow(ground, [best]), range: 0, wait: false };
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
    // One that lies there only goes off if somebody touches it: past it, or nobody would ever come out from behind a row of them
    if (mine.owner === NOBODY && mine.t === MINE.fuse && pushes(w)) { score -= 30 * Math.max(0, 1 - Math.min(Math.hypot(mine.x - x, mine.y - y), Math.hypot(mine.x - t.x - dx * 0.7, mine.y - t.y - dy * 0.7)) / 1.05); continue; }
    // Past those that only wait for the others, but not for long
    if (spared(w, t, mine)) { score -= 0.3 * Math.max(0, 1 - Math.hypot(mine.x - x, mine.y - y)); continue; }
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

/** Tiles between the middles of two tanks that are in each other's way */
const JAM = 1.35;
/** Whether one of its own stands right where this one wants to go */
const jammed = (w: World, t: Tank, go: number): boolean => w.tanks.some((o) => o !== t && o.alive && sideOf(o) === sideOf(t) && near(o, t, (JAM * (1 + (o.size ?? 1))) / 2) && Math.abs(angleDiff(Math.atan2(o.y - t.y, o.x - t.x), go)) < 1);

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
    const spot = foeFor(w, t, visible);
    if (wits.team) { t.mark = spot.id; tells(w, t, spot); }
    t.seen = { x: spot.x, y: spot.y, at: w.time };
    // Somebody new: how long it takes to shoot is the same for all, whatever it was doing
    if (wits.first && w.time - (t.kept ?? -9) > 0.6) {
      t.met = w.time; t.lock = false; t.burst = 0;
      // Whom it has just lost it expects, that takes half as long
      const long = wits.first * (w.time - (t.kept ?? -9) < PUSH.seen ? 0.5 : 1);
      t.look = long * range(w, 0.3, 0.6);
      // Never sooner than it has loaded
      t.cool = Math.max(t.cool, long * range(w, 0.7, 1));
    }
    t.kept = w.time;
    delete t.front;
  }
  const fresh = !!wits?.first && t.met !== undefined && visible.length > 0 && w.time - t.met < wits.first + 0.3;

  const aimTarget = visible.length ? foeFor(w, t, visible) : mode === 'seen' ? null : closestOf(foes);
  const aimOthers = mode === 'seen' ? visible : (any ? foes : []);
  // Off a wall only at somebody it has seen not long ago, or a shot would come out of nowhere. One that waits for shots over two walls knows its corner.
  const blind = sight && !!wits.fire && !visible.length && (k.aim.walls === 2 ? w.time < RECALL : !t.seen || w.time - t.seen.at > RECALL);
  if ((t.look -= TICK) <= 0) {
    t.look = k.aim.every * range(w, 0.8, 1.2);
    if (blind) aimAtLast(t);
    // The first shot of a quick one is not its best
    else takeAim(w, t, fresh ? { ...k, aim: { ...k.aim, off: k.aim.off * 1.5 } } : k, aimTarget, aimOthers, mode, sight);
  }
  t.horn = turnTo(t.horn, t.aim, (fresh && t.lock ? Math.max(turret, 4 / wits!.first!) : turret) * TICK);
  const direct = mode === 'seen' && k.gun.bounces ? { ...k, gun: { ...k.gun, bounces: 0 } } : k;
  const aimsSeen = mode !== 'seen' || visible.some((o) => Math.abs(angleDiff(Math.atan2(o.y - t.y, o.x - t.x), t.horn)) < 0.65);
  // A shot at a lead aim would miss the current spot of a moving target; check the line to where it is now
  const aimed = (): boolean => {
    if (mode !== 'seen' || !visible.length) return wouldHit(w, t, t.horn, direct);
    return visible.some((o) => wouldHit(w, t, Math.atan2(o.y - t.y, o.x - t.x), direct));
  };
  // A burst ends when nobody is left to shoot at
  if (limited && wits.fire && !t.lock) t.burst = 0;
  // The first moments belong to the players
  if (aimsSeen && t.lock && t.cool <= 0 && w.time > (wits?.first ? PUSH.quiet : 1) && Math.abs(angleDiff(t.aim, t.horn)) < 0.04 && (t.burst > 0 || aimed())) {
    out.fire = true;
    if (t.burst <= 0) t.burst = k.gun.burst;
  }

  if (k.speed) {
    // Stuck behind others or at a corner: somewhere else for a moment
    if (sight && pushes(w)) {
      if (!t.been || Math.hypot(t.x - t.been.x, t.y - t.been.y) > 0.5) t.been = { x: t.x, y: t.y, at: w.time };
      if (w.time - t.been.at > PUSH.stuck) { t.roams = w.time + PUSH.roam; t.been.at = w.time; t.steer = 0; }
    }
    if (wits && !coming) noticeThreats(w, t, k, wits);
    if ((t.steer -= TICK) <= 0) {
      t.steer = k.mind.steer ?? (k.mind.dodge >= 0.7 ? 0.12 : range(w, 0.25, 0.5));
      let goal = wayFor(w, t, k, steps, ground ?? w.grid, sight, visible.length > 0 && w.time >= (t.roams ?? 0));
      if (sight && pushes(w) && !visible.length && !goal.wait && k.gun.most && holds(w, t, goal)) { goal.wait = true; if (t.been) t.been.at = w.time; }
      // Now or never: right at whoever cannot do anything
      const rush = sight && !!wits.team && visible.length > 0 && weak(w, foeFor(w, t, visible));
      if (rush) goal.range = Math.min(goal.range, 2);
      const hides = sight && !rush && t.kind !== 'supply' && visible.length > 0 ? cover(w, t, k, visible, ground ?? w.grid, speed) : null;
      if (hides) goal = hides;
      chooseWay(w, t, rush || hides ? { ...k, mind: { ...k.mind, push: k.mind.push * (1 + wits!.team!) + (hides ? TEAM.back * wits!.team! : 0) } } : k, goal, coming ?? (wits ? noticedThreats(w, t, wits) : threats(w)), speed, ground, limited && t.kind !== 'supply' && !rush && !hides ? moodOf(w, t, visible) : undefined);
      if (sight && pushes(w) && !goal.wait && (w.time < (t.roams ?? 0) || (t.go === null && !visible.length))) t.go = rail(t, goal.steps) ?? t.go;
      // That way is one of its own in a narrow place: back, or both of them push for ever
      if (sight && pushes(w) && w.time < (t.roams ?? 0) && t.go !== null && jammed(w, t, t.go)) t.go += Math.PI;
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

/** For those with a plan of their own: along these steps, out of the way of what it notices, without a gun. range: how many of the steps it keeps away, large to flee. */
export function headFor(w: World, t: Tank, k: Kind, steps: readonly number[], range: number): Input {
  const out = still(), wits = w.wits, speed = k.speed * (wits?.speed ?? 1);
  if (wits) noticeThreats(w, t, k, wits);
  if (!t.been || Math.hypot(t.x - t.been.x, t.y - t.been.y) > 0.5) t.been = { x: t.x, y: t.y, at: w.time };
  if (w.time - t.been.at > PUSH.stuck) { t.roams = w.time + PUSH.roam; t.been.at = w.time; t.steer = 0; }
  if ((t.steer -= TICK) <= 0) {
    t.steer = k.mind.steer ?? 0.2;
    const roams = w.time < (t.roams ?? 0), goal = roams ? roam(w, t, around(w, t, w.grid)) : { steps, range, wait: false };
    chooseWay(w, t, k, goal, wits ? noticedThreats(w, t, wits) : threats(w), speed);
    if (roams || (t.go === null && range < 9)) t.go = rail(t, goal.steps) ?? t.go;
  }
  if (t.go !== null) { out.mx = Math.cos(t.go); out.my = Math.sin(t.go); t.horn = turnTo(t.horn, t.go, k.aim.turn * TICK); }
  return out;
}
