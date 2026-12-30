/** How the enemies think. One mind for all of them, what makes them different is in content.ts. */
import { BODY, ROCKET, SHELL, TICK, type Kind } from './content';
import { COLS, ROWS, cellAt, fly, stopsShell, stopsTank, type Flying, type Grid } from './map';
import { next, range } from './rng';
import { angleDiff, buildOf, muzzle, reachOf, sideOf, spares, still, turnTo, type Input, type Tank, type World } from './world';

const FAR = 34;
/** Directions of the sweep for shots over two walls, fine enough for a beetle across the desk */
const SWEEP = 250;
/** Room a minelayer wants around the spot, in tiles */
const ROOM = 2.6;

/** Something in the air to get out of the way of */
export type Threat = Flying & { owner: number };
/** Shells and rockets, as far as they are seen after this delay */
function threats(w: World): readonly Threat[] {
  const shells = w.slow ? w.shells.filter((s) => w.time - (s.born ?? 0) >= w.slow!) : w.shells;
  if (!w.rockets?.length) return shells;
  return [...shells, ...w.rockets.map((o) => ({ ...o, vx: Math.cos(o.angle) * ROCKET.speed, vy: Math.sin(o.angle) * ROCKET.speed }))];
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
function bankShot(w: World, t: Tank & { seek?: number }, k: Kind, foe: Tank): number | null {
  const near = mirrored(w, t, foe).sort((a, b) => Math.abs(angleDiff(a, t.horn)) - Math.abs(angleDiff(b, t.horn)));
  for (const a of near) if (wouldHit(w, t, a, k)) return a;
  for (let i = 0; i < k.aim.bank; i++) {
    t.seek = ((t.seek ?? 0) + 1) % SWEEP;
    const a = (t.seek / SWEEP) * Math.PI * 2 - Math.PI;
    if (wouldHit(w, t, a, k)) return a;
  }
  return null;
}

/** others: more foes to shoot at straight away if the closest one is covered */
function takeAim(w: World, t: Tank, k: Kind, closest: Tank, others: readonly Tank[]): void {
  const open = (o: Tank): boolean => wouldHit(w, t, Math.atan2(o.y - t.y, o.x - t.x), k);
  const seen = open(closest) ? closest : others.find((o) => o !== closest && open(o));
  const foe = seen ?? closest;
  const d = Math.hypot(foe.x - t.x, foe.y - t.y), ahead = (d / k.gun.speed) * k.aim.lead;
  const straight = Math.atan2(foe.y + foe.vy * ahead - t.y, foe.x + foe.vx * ahead - t.x);
  const plain = Math.atan2(foe.y - t.y, foe.x - t.x), off = () => range(w, -k.aim.off, k.aim.off);
  if (seen) { t.lock = true; t.aim = straight + off(); return; }
  if (k.gun.bounces) {
    // An aim around the corner that still works is kept
    if (t.lock && wouldHit(w, t, t.aim, k)) return;
    const a = bankShot(w, t, k, foe);
    if (a !== null) {
      // Over a long way a small error is a clean miss, and the cannon never fires at those
      const rough = a + off() * 0.3;
      t.lock = true;
      t.aim = wouldHit(w, t, rough, k) ? rough : a;
      return;
    }
  }
  t.lock = false;
  t.aim = plain + range(w, -0.7, 0.7);
}

/** How good it is to walk this way */
function worth(w: World, t: Tank, k: Kind, a: number | null, steps: readonly number[], coming: readonly Threat[], ground: Grid = w.grid): number {
  const dx = a === null ? 0 : Math.cos(a), dy = a === null ? 0 : Math.sin(a), m = k.mind;
  let score = next(w) * 0.8;
  if (a === null) score -= 1;
  else {
    const px = -dy * 0.4, py = dx * 0.4;
    const shut = (d: number) => stopsTank(ground, t.x + dx * d, t.y + dy * d) || stopsTank(ground, t.x + dx * d + px, t.y + dy * d + py) || stopsTank(ground, t.x + dx * d - px, t.y + dy * d - py);
    if (shut(0.6)) return -100;
    score -= (shut(1.2) ? 3 : 0) + (shut(2) ? 1 : 0);
    if (t.go !== null) score += Math.cos(angleDiff(a, t.go)) * 0.7;
  }
  const x = t.x + dx * 1.3, y = t.y + dy * 1.3;
  const side = sideOf(t), wary = m.wary ?? 1;
  for (const mine of w.mines) {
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
      const vx = s.vx - dx * k.speed, vy = s.vy - dy * k.speed, rx = s.x - t.x, ry = s.y - t.y;
      const when = Math.max(0, Math.min(1, -(rx * vx + ry * vy) / (vx * vx + vy * vy)));
      if (when > 0 && Math.hypot(rx + vx * when, ry + vy * when) < 0.75) score -= 10 * m.dodge * (1.2 - when);
    }
  const here = steps[Math.floor(t.y) * COLS + Math.floor(t.x)] ?? -1, there = cellAt(ground, x, y) ? -1 : steps[Math.floor(y) * COLS + Math.floor(x)] ?? -1;
  if (here >= 0 && there >= 0) {
    if (here > m.range) score += (here - there) * m.push;
    if (here < m.range - 2) score -= (here - there) * m.push;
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

function chooseWay(w: World, t: Tank, k: Kind, steps: readonly number[], coming: readonly Threat[], ground?: Grid): void {
  let best = worth(w, t, k, null, steps, coming, ground);
  let go: number | null = null;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, v = worth(w, t, k, a, steps, coming, ground);
    if (v > best) { best = v; go = a; }
  }
  t.go = go;
}

/** steps: to the closest foe. any: shoots at whichever foe is in the open, not only at the closest one. coming: what it has noticed. ground: the map as it is for this one's tracks, if it is another one for it. */
export function think(w: World, t: Tank, k: Kind, steps: readonly number[] = w.flow, any = false, coming?: readonly Threat[], ground?: Grid): Input {
  const side = sideOf(t), out = still(), foes = w.tanks.filter((o) => o.alive && sideOf(o) !== side);
  if (!foes.length) return out;
  const foe = foes.reduce((a, b) => (Math.hypot(b.x - t.x, b.y - t.y) < Math.hypot(a.x - t.x, a.y - t.y) ? b : a));

  if ((t.look -= TICK) <= 0) { t.look = k.aim.every * range(w, 0.8, 1.2); takeAim(w, t, k, foe, any ? foes : []); }
  t.horn = turnTo(t.horn, t.aim, k.aim.turn * TICK);
  // The first second belongs to the players
  if (t.lock && t.cool <= 0 && w.time > 1 && Math.abs(angleDiff(t.aim, t.horn)) < 0.04 && (t.burst > 0 || wouldHit(w, t, t.horn, k))) {
    out.fire = true;
    if (t.burst <= 0) t.burst = k.gun.burst;
  }

  if (k.speed) {
    if ((t.steer -= TICK) <= 0) { t.steer = k.mind.steer ?? (k.mind.dodge >= 0.7 ? 0.12 : range(w, 0.25, 0.5)); chooseWay(w, t, k, steps, coming ?? threats(w), ground); }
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
