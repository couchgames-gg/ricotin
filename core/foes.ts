/** The enemies that came with the drawn maps: those at their posts, the shield, the rocketeer and the supply tank. Numbers are in content.ts. */
import { BOSSES, CRACKER, KITE, LYING, MINE, MOLE, MUZZLE, POST, PUSH, ROCKET, TICK, TOAD, type Kind, type KindId } from './content';
import { COLS, ROWS, SUGAR, cellAt, flow, lineBetween, type Grid } from './map';
import { thinkFort, thinkGeneral, thinkGiant, thinkTwin } from './bosses';
import { around, headFor, think } from './mind';
import { course, flying } from './rocket-bot';
import { angleDiff, buildOf, destroy, explode, laid, launch, lob, muzzle, rocketOf, sideOf, steer, still, turnTo, type Input, type Tank, type World } from './world';

type Place = { x: number; y: number };
const far = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y);
export const playersOf = (w: World): Tank[] => w.tanks.filter((t) => t.alive && t.seat >= 0);
export const closestTo = (w: World, t: Place): Tank | null => playersOf(w).reduce<Tank | null>((a, b) => (a && far(a, t) <= far(b, t) ? a : b), null);

/** What is in the way from one place to another: nothing, only cubes, or a wall */
export const between = (w: World, a: Place, b: Place): 'nothing' | 'cubes' | 'wall' => lineBetween(w.grid, a, b);

/** One at its post, or one that has just arrived. false: from now on it is awake. */
export function watching(w: World, t: Tank): boolean {
  if (t.arrives) {
    t.arrives = Math.max(0, t.arrives - TICK);
    if (t.arrives) return true;
    delete t.arrives;
    if (w.wits?.sight) t.woke = w.time;
    return false;
  }
  const due = leaves(w, t);
  const heard = due || w.blasts.some((b) => far(b, t) < POST.hear);
  // Not in every step, and not all of them at once
  const looks = (Math.round(w.time / TICK) + t.id) % 6 === 0;
  if (!heard && !(looks && playersOf(w).some((p) => far(p, t) < POST.sight * (buildOf(p).quiet ?? 1) && between(w, t, p) === 'nothing'))) return true;
  delete t.post;
  if (w.wits?.sight) t.woke = w.time;
  t.cool = Math.max(t.cool, Math.min(POST.wake, w.wits?.first ?? POST.wake));
  t.look = 0;
  w.events.push(['wake', t.x, t.y, t.id]);
  calls(w, t);
  // Two or three go together
  if (due) for (const o of w.tanks) if (o.alive && o.post && o.seat < 0 && far(o, t) < PUSH.near) { delete o.post; o.woke = w.time; }
  return false;
}
/** Nobody waits for ever: one group after the other goes out on its own, and sooner once a player has been heard shooting */
function leaves(w: World, t: Tank): boolean {
  const out = w.wits?.out;
  if (out === undefined || out > PUSH.out) return false;
  const turn = (t.id * 0.618) % 1;
  return w.time >= Math.min(out * (0.5 + 0.5 * turn), w.loud === undefined ? Infinity : w.loud + 0.5 + out * 0.3 * turn);
}
/** Whoever has noticed somebody calls the others around, further and further with the missions. A pack always goes together. */
function calls(w: World, t: Tank): void {
  const spot = playersOf(w).filter((p) => between(w, t, p) === 'nothing').sort((a, b) => far(a, t) - far(b, t))[0], reach = w.wits?.call ?? 0;
  for (const o of w.tanks) {
    if (!o.alive || !o.post || o.seat >= 0 || far(o, t) > (t.kind === 'flea' && o.kind === 'flea' ? Math.max(reach, PACK) : reach)) continue;
    delete o.post;
    o.woke = w.time;
    if (spot) o.seen = { x: spot.x, y: spot.y, at: w.time };
    o.cool = Math.max(o.cool, POST.wake);
    o.look = 0;
    w.events.push(['wake', o.x, o.y, o.id]);
  }
}
/** Tiles between two of one pack */
const PACK = 5;

/** Where one with a shield turns its hull, and how fast it is */
export function faceFoe(w: World, t: Tank, i: Input, k: Kind): { speed: number; turn: number; to: number } {
  const sight = !!w.wits?.sight && !k.boss;
  const open = sight ? playersOf(w).filter((p) => between(w, t, p) === 'nothing') : [];
  const foe = sight ? open.reduce<Tank | null>((a, b) => (a && far(a, t) <= far(b, t) ? a : b), null) : closestTo(w, t);
  const sees = !!foe && w.time >= (t.roams ?? 0) && (sight || between(w, t, foe) !== 'wall');
  const way = Math.hypot(i.mx, i.my) > 0.1 ? Math.atan2(i.my, i.mx) : t.hull;
  const hurt = t.kind === 'giant' ? k.boss!.hits - (t.hits ?? 0) : 0, { faster, around } = BOSSES.giant;
  const base = w.wits && !k.boss ? k.speed * w.wits.speed : k.speed;
  // On its way it turns like anybody else, slow is only how it follows somebody with its plate
  const quick = sight && !sees ? 2.5 : 0;
  return { speed: base + Math.max(0, hurt) * faster, turn: quick + k.turn + Math.max(0, hurt) * around, to: foe && sees ? Math.atan2(foe.y - t.y, foe.x - t.x) : way };
}

/** Its rocket is the straight one of the players, only slower */
export function rocket(w: World, t: Tank, k: Kind, speed = k.gun.speed): void {
  const at = muzzle(w.grid, t, t.horn);
  if (!at) return;
  w.shells.push({ id: w.nextId++, owner: t.id, ...at, vx: Math.cos(t.horn) * speed, vy: Math.sin(t.horn) * speed, left: 0, dart: true, born: w.time, rocket: true });
  t.shown = 0.5;
  w.events.push(['rocket', at.x, at.y, t.id]);
}
/** Whether a rocket would get to a foe or to the cubes that hide them, without one of its own or a wall right before the barrel */
export function worthRocket(w: World, t: Tank, foe: Tank): boolean {
  if (between(w, t, foe) === 'wall' || far(t, foe) > 14) return false;
  const a = Math.atan2(foe.y - t.y, foe.x - t.x), dx = Math.cos(a), dy = Math.sin(a), long = far(t, foe);
  const close = MUZZLE * (t.size ?? 1) + LYING.near;
  if (cellAt(w.grid, t.x + dx * close, t.y + dy * close) === SUGAR) return false;
  return w.tanks.every((o) => {
    if (o === t || !o.alive || sideOf(o) !== sideOf(t)) return true;
    const along = (o.x - t.x) * dx + (o.y - t.y) * dy;
    return along < 0 || along > long + 1 || Math.abs((o.y - t.y) * dx - (o.x - t.x) * dy) > 0.9;
  });
}

function thinkRocketeer(w: World, t: Tank, k: Kind): Input {
  // Its way is that of everybody else, its gun is not
  const horn = t.horn, out = think(w, t, k), all = playersOf(w);
  out.fire = false;
  t.burst = 0;
  t.horn = horn;
  if (!all.length) return still();
  const sight = !!w.wits?.sight, turn = (w.wits ? k.aim.turn * w.wits.turret : k.aim.turn) * TICK;
  const open = sight ? all.filter((p) => between(w, t, p) !== 'wall') : all;
  const foe = open.reduce<Tank | null>((a, b) => (a && far(a, t) <= far(b, t) ? a : b), null);
  if (t.wind) {
    // The last moment it does not turn any more: whoever has seen it coming is out of the way
    if (foe && t.wind > 0.45) t.horn = turnTo(t.horn, Math.atan2(foe.y - t.y, foe.x - t.x), turn);
    t.wind = Math.max(0, t.wind - TICK);
    if (!t.wind) { rocket(w, t, k); t.cool = k.gun.cooldown / (w.wits?.fire ?? 1); }
    return still();
  }
  if (!foe) {
    if (sight && t.seen && far(t, t.seen) > 0.2) t.horn = turnTo(t.horn, Math.atan2(t.seen.y - t.y, t.seen.x - t.x), turn);
    return out;
  }
  const to = Math.atan2(foe.y - t.y, foe.x - t.x);
  t.horn = turnTo(t.horn, to, turn);
  if (t.cool <= 0 && w.time > 1 && Math.abs(angleDiff(to, t.horn)) < 0.1 && worthRocket(w, t, foe)) {
    t.wind = k.wind!;
    w.events.push(['warn', t.x, t.y, t.id]);
  }
  return out;
}

/** Its missile takes the ways of the bots. While it flies the kite stands still like a player does, and with the kite it is gone. */
function thinkKite(w: World, t: Tank, k: Kind): Input {
  const flies = rocketOf(w, t.id);
  if (flies) {
    const { aim, mine } = flying(w, t, 'normal', []);
    t.shown = 0.5;
    // Not among its own, as long as it may still get past them
    if (mine && !w.tanks.some((o) => o !== t && o.alive && sideOf(o) === sideOf(t) && far(o, flies) < ROCKET.blast + 0.5)) explode(w, flies);
    else steer(flies, { ...still(), aim }, ROCKET.turn);
    return still();
  }
  if (t.rocketIn) t.rocketIn = Math.max(0, t.rocketIn - TICK);
  if (t.wind) {
    t.wind = Math.max(0, t.wind - TICK);
    if (!t.wind) { launch(w, t); t.cool = Math.max(t.cool, 1); }
    return still();
  }
  const out = think(w, t, k), knows = t.seen && w.time - t.seen.at < KITE.recall;
  if (t.rocketIn || !knows || w.time < PUSH.quiet || (Math.round(w.time / TICK) + t.id * 5) % KITE.look) return out;
  // Along the gun, or a little aside of it: it has time to turn while it is announced
  const horn = t.horn;
  for (const aside of [0, 0.6, -0.6, 1.2, -1.2]) {
    t.horn = horn + aside;
    const flight = course(w, t, 'normal');
    if (!flight || flight.legs.reduce((sum, [, n]) => sum + n, 0) * TICK < KITE.least) continue;
    (t as Tank & { flight?: typeof flight }).flight = flight;
    t.wind = k.wind!;
    w.events.push(['warn', t.x, t.y, t.id]);
    return still();
  }
  t.horn = horn;
  return out;
}

/** Where a toad throws: the closest place where somebody has been seen just now, by itself or by one that it hears from, and nobody of its own is */
function targetOf(w: World, t: Tank): Place | null {
  const near = Math.max(6, w.wits?.call ?? 0), spots: Place[] = [];
  for (const o of w.tanks) if (o.alive && o.seen && sideOf(o) === sideOf(t) && (o === t || far(o, t) < near) && w.time - o.seen.at < TOAD.recall) spots.push(o.seen);
  return spots.filter((s) => far(s, t) > TOAD.least && far(s, t) < TOAD.most && !w.tanks.some((o) => o.alive && sideOf(o) === sideOf(t) && far(o, s) < TOAD.reach + 0.6))
    .sort((a, b) => far(a, t) - far(b, t))[0] ?? null;
}
/** Has no gun and does not need to see anybody: its grenades come over the wall, to where somebody was. What stands still behind cover is its food. */
function thinkToad(w: World, t: Tank, k: Kind): Input {
  if (!t.wind) {
    const horn = t.horn, out = think(w, t, k);
    out.fire = false;
    t.horn = horn;
    const spot = targetOf(w, t);
    if (!spot) return out;
    t.horn = turnTo(t.horn, Math.atan2(spot.y - t.y, spot.x - t.x), k.aim.turn * (w.wits?.turret ?? 1) * TICK);
    if (t.cool > 0 || w.time < PUSH.quiet) return out;
    t.wind = k.wind!;
    w.events.push(['warn', t.x, t.y, t.id]);
    return still();
  }
  t.wind = Math.max(0, t.wind - TICK);
  const spot = targetOf(w, t) ?? t.seen;
  if (spot) t.horn = turnTo(t.horn, Math.atan2(spot.y - t.y, spot.x - t.x), k.aim.turn * TICK);
  if (t.wind) return still();
  t.cool = k.gun.cooldown / (w.wits?.fire ?? 1);
  if (!spot || far(spot, t) < TOAD.least) return still();
  // The first one at the place, the others along the way that whoever is there drives
  const who = closestTo(w, spot), fast = who ? Math.hypot(who.vx, who.vy) : 0, a = fast > 0.5 ? Math.atan2(who!.vy, who!.vx) : t.horn;
  const row = Math.min(TOAD.row, 1 + Math.floor(w.wits?.more ?? 0));
  for (let i = 0; i < row; i++) lob(w, t.id, { x: spot.x + Math.cos(a) * TOAD.apart * i, y: spot.y + Math.sin(a) * TOAD.apart * i }, { time: TOAD.time + TOAD.far * far(spot, t) + i * 0.18, reach: TOAD.reach });
  t.shown = 0.5;
  return still();
}

/** It has no gun and only wants to be where nobody is */
function thinkSupply(w: World, t: Tank, k: Kind): Input {
  const out = think(w, t, k);
  out.fire = false;
  return out;
}

/** Where the next mine of a mole goes: on the way between it and the people, the narrowest of the places where it is before them, the one closest to them. null: nowhere. */
function passage(w: World, t: Tank, ground: Grid): Place | null {
  const shut = (c: number, r: number): number => (c < 0 || r < 0 || c >= COLS || r >= ROWS || w.grid[r * COLS + c] ? 1 : 0), steps = flow(ground, playersOf(w));
  let at = Math.floor(t.y) * COLS + Math.floor(t.x), best: Place | null = null, most = -1;
  for (let i = 1; steps[at]! > MOLE.ahead && i < steps[at]! * MOLE.sooner; i++) {
    const on = [at - COLS, at + COLS, ...(at % COLS ? [at - 1] : []), ...(at % COLS < COLS - 1 ? [at + 1] : [])].find((n) => steps[n] === steps[at]! - 1);
    if (on === undefined) break;
    at = on;
    const c = at % COLS, r = Math.floor(at / COLS), spot = { x: c + 0.5, y: r + 0.5 };
    if (w.mines.some((m) => far(m, spot) < MINE.blast + 0.3)) continue;
    const narrow = Math.max(shut(c - 1, r) + shut(c + 1, r), shut(c, r - 1) + shut(c, r + 1));
    if (narrow >= most) { most = narrow; best = spot; }
  }
  return best;
}
function dig(w: World, t: Tank, k: Kind, fuse: number): void {
  w.mines.push({ id: w.nextId++, owner: t.id, x: t.x, y: t.y, t: fuse, age: 0 });
  w.events.push(['mine', t.x, t.y, t.id]);
  delete t.dig;
  // From one that ticks it has to get away, the others wait for somebody else
  if (fuse <= MINE.flash) t.away = w.time + MOLE.away;
  t.mineIn = k.mind.mineEvery / (w.wits?.fire ?? 1);
  t.steer = 0;
}
/** No gun. It closes the way ahead of the people with a mine, or it comes up close, leaves one that ticks, and is off. */
function thinkMole(w: World, t: Tank, k: Kind): Input {
  const foe = closestTo(w, t);
  if (!foe) return still();
  // Its first one at once: the way is closed before anybody is there
  t.mineIn = w.time < 1 ? 0 : Math.max(0, t.mineIn - TICK);
  const flees = (): Input => headFor(w, t, k, w.flow, 40);
  if (w.time < (t.away ?? 0)) return flees();
  const sees = between(w, t, foe) === 'nothing', ready = !t.mineIn && laid(w, t.id) < k.mines;
  if (!ready) return far(t, foe) < 7 || sees ? flees() : headFor(w, t, k, w.flow, 8);
  if (sees && far(t, foe) < MOLE.drop && w.time > PUSH.quiet) {
    dig(w, t, k, MOLE.fuse);
    w.events.push(['warn', t.x, t.y, t.id]);
    return flees();
  }
  if (sees && far(t, foe) < MOLE.rush) { delete t.dig; return headFor(w, t, k, w.flow, 0); }
  // Another place if they have come past this one
  if (t.dig && closestTo(w, t.dig) && far(closestTo(w, t.dig)!, t.dig) < 3) delete t.dig;
  const ground = around(w, t, w.grid);
  if (!t.dig) { const spot = passage(w, t, ground); if (spot) t.dig = spot; }
  if (!t.dig) return headFor(w, t, k, flow(ground, [foe]), 0);
  if (far(t, t.dig) < 0.5) { dig(w, t, k, MOLE.lasts); return still(); }
  const steps = flow(ground, [t.dig]);
  if (steps[Math.floor(t.y) * COLS + Math.floor(t.x)]! < 0) delete t.dig;
  return headFor(w, t, k, steps, 0);
}

/** It only wants to be where somebody is. Close to them it stops, and its fuse burns: whoever drives on then is out of its reach. */
function thinkCracker(w: World, t: Tank, k: Kind): Input {
  if (t.wind) {
    t.wind = Math.max(0, t.wind - TICK);
    if (!t.wind) destroy(w, t, t.id);
    return still();
  }
  const foe = closestTo(w, t);
  if (!foe) return still();
  const sees = between(w, t, foe) === 'nothing';
  if (sees && far(t, foe) < CRACKER.near && w.time > PUSH.quiet) {
    t.wind = CRACKER.fuse;
    w.events.push(['warn', t.x, t.y, t.id]);
    return still();
  }
  if (sees) return headFor(w, t, k, w.flow, 0);
  const horn = t.horn, out = think(w, t, k);
  out.fire = false;
  t.horn = horn;
  return out;
}

/** Those that do not think like all the others */
export const FOES: Partial<Record<KindId, (w: World, t: Tank, k: Kind) => Input>> = {
  rocketeer: thinkRocketeer, supply: thinkSupply, kite: thinkKite, toad: thinkToad, mole: thinkMole, cracker: thinkCracker, giant: thinkGiant, twin: thinkTwin, fort: thinkFort, general: thinkGeneral,
};
