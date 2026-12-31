/** The enemies that came with the drawn maps: those at their posts, the shield, the rocketeer and the supply tank. Numbers are in content.ts. */
import { BOSSES, LYING, MUZZLE, POST, TICK, type Kind, type KindId } from './content';
import { SUGAR, cellAt, lineBetween } from './map';
import { thinkFort, thinkGeneral, thinkGiant, thinkTwin } from './bosses';
import { think } from './mind';
import { angleDiff, buildOf, muzzle, sideOf, still, turnTo, type Input, type Tank, type World } from './world';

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
  const heard = w.blasts.some((b) => far(b, t) < POST.hear);
  // Not in every step, and not all of them at once
  const looks = (Math.round(w.time / TICK) + t.id) % 6 === 0;
  if (!heard && !(looks && playersOf(w).some((p) => far(p, t) < POST.sight * (buildOf(p).quiet ?? 1) && between(w, t, p) === 'nothing'))) return true;
  delete t.post;
  if (w.wits?.sight) t.woke = w.time;
  t.cool = Math.max(t.cool, POST.wake);
  t.look = 0;
  w.events.push(['wake', t.x, t.y, t.id]);
  return false;
}

/** Where one with a shield turns its hull, and how fast it is */
export function faceFoe(w: World, t: Tank, i: Input, k: Kind): { speed: number; turn: number; to: number } {
  const sight = !!w.wits?.sight && !k.boss;
  const open = sight ? playersOf(w).filter((p) => between(w, t, p) === 'nothing') : [];
  const foe = sight ? open.reduce<Tank | null>((a, b) => (a && far(a, t) <= far(b, t) ? a : b), null) : closestTo(w, t);
  const sees = !!foe && (sight || between(w, t, foe) !== 'wall');
  const way = Math.hypot(i.mx, i.my) > 0.1 ? Math.atan2(i.my, i.mx) : t.hull;
  const hurt = t.kind === 'giant' ? k.boss!.hits - (t.hits ?? 0) : 0, { faster, around } = BOSSES.giant;
  const base = w.wits && !k.boss ? k.speed * w.wits.speed : k.speed;
  return { speed: base + Math.max(0, hurt) * faster, turn: k.turn + Math.max(0, hurt) * around, to: foe && sees ? Math.atan2(foe.y - t.y, foe.x - t.x) : way };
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
    if (!t.wind) { rocket(w, t, k); t.cool = k.gun.cooldown; }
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

/** It has no gun and only wants to be where nobody is */
function thinkSupply(w: World, t: Tank, k: Kind): Input {
  const out = think(w, t, k);
  out.fire = false;
  return out;
}

/** Those that do not think like all the others */
export const FOES: Partial<Record<KindId, (w: World, t: Tank, k: Kind) => Input>> = {
  rocketeer: thinkRocketeer, supply: thinkSupply, giant: thinkGiant, twin: thinkTwin, fort: thinkFort, general: thinkGeneral,
};
