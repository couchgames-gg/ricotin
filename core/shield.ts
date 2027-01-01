/**
 * A trial: three other ways to have the shield, besides the one of the armour (couchgames-gg/ricotin#45). One of them stays, the
 * others go. What each of them is stands here; it is chosen for a whole table, `World.shield` says which one, missing is as ever.
 * With each of the three everybody at a seat has a shield from the start, new whenever the tanks are set up.
 */
import { ARMOUR_FRONT, PLATES, SHIELD } from './content';
import type { Battle } from './battle';
import type { Build } from './content';
import type { Run } from './run';
import { angleDiff, armoured, buildOf, type Tank, type World } from './world';

/**
 * front: the improvement of the front of the hull, as ever. tank: the same place, but the hull is steered like that of a tank.
 * both: at the front and at the back, each narrower. turret: it turns with the turret.
 */
export const SHIELD_WAYS = ['front', 'tank', 'both', 'turret'] as const;
export type ShieldWay = (typeof SHIELD_WAYS)[number];
/** Anything but the way it has always been */
export type NewWay = Exclude<ShieldWay, 'front'>;

/** The middle of every plate, for one that looks along 0 with its hull. With the turret way it is the turret that counts. */
export const platesOf = (way: ShieldWay): readonly number[] => (way === 'both' ? [0, Math.PI] : [0]);
/** How far a plate reaches to either side of its middle. wide: of PLATES, as far as the hull is built */
export const halfOf = (way: ShieldWay, wide = 1): number => (way === 'both' ? SHIELD.both : ARMOUR_FRONT) * wide;
/** What the shield of a tank is like. In a battle there is only the one. */
export const platesFor = (b: Build, way?: NewWay): (typeof PLATES)[number] => PLATES[b.parts ? b.parts.hull + Number(!!way) : Number(b.armour || !!way)]!;
/** Which way the shield as a whole is turned */
export const turnedTo = (way: ShieldWay, hull: number, horn: number): number => (way === 'turret' ? horn : hull);

interface At { x: number; y: number }
/** Whether a shield that is turned like this holds what comes from there */
export function holdsAt(way: ShieldWay, turned: number, at: At, from: At, wide = 1): boolean {
  const to = Math.atan2(from.y - at.y, from.x - at.x);
  return platesOf(way).some((a) => Math.abs(angleDiff(to, turned + a)) <= halfOf(way, wide));
}
export const shieldHolds = (w: World, t: Tank, from: At): boolean => { const way = w.shield ?? 'front'; return holdsAt(way, turnedTo(way, t.hull, t.horn), t, from, platesFor(buildOf(t), w.shield).wide); };

// ---- who has one

/** Everybody at a seat gets the shield of this way. From one of the new ways to another, one that is used up stays so. */
export function bear(w: World, way: ShieldWay): void {
  const had = w.shield;
  if ((had ?? 'front') === way) return;
  if (way === 'front') delete w.shield; else w.shield = way;
  for (const t of w.tanks) {
    if (t.kind) continue;
    const fresh = armoured(buildOf(t), w.shield);
    if (!had) Object.assign(t, fresh);
    else if (!fresh.armoured) t.armoured = false;
    // What is left is at most what there is with the new way
    if (t.spare && t.spare > (fresh.spare ?? 0)) t.spare = fresh.spare ?? 0;
  }
}
/** For a game that is running, at once and for all that comes */
export function changeShield(game: Run | Battle, way: ShieldWay): void {
  if (way === 'front') delete game.shield; else game.shield = way;
  bear(game.world, way);
}
/** What can be improved about a tank: whoever has a shield already is not offered one */
export const withShield = (b: Build, way: ShieldWay | undefined): Build => (way ? { ...b, armour: true } : b);

// ---- steered like a tank

/** Nothing close to the middle of a lever, so that a thumb that is not quite straight drives straight on, and from there on evenly */
const lever = (v: number): number => Math.sign(v) * Math.max(0, (Math.abs(v) - SHIELD.dead) / (1 - SHIELD.dead));
/**
 * What a stick or keys say, seen from the tank: up is ahead. How far it is pushed is how fast. Diagonal is full speed and a full
 * turn at once, as with two keys, not a part of each.
 */
export function levers(mx: number, my: number): { go: number; turn: number } {
  const far = Math.min(1, Math.hypot(mx, my)), most = Math.max(Math.abs(mx), Math.abs(my));
  if (far <= 0.1) return { go: 0, turn: 0 };
  const turn = lever(mx / most);
  // Gentle at first: that is for keeping to a street, the rest for turning around
  return { go: lever(-my / most) * far, turn: Math.sign(turn) * Math.pow(Math.abs(turn), SHIELD.gentle) * far };
}
/** Radians in a second with the stick all the way to the side */
export const turning = (b: Build): number => Math.min(SHIELD.turnMost, b.turn * SHIELD.turn);

/**
 * For bots, who know where on the field they want to go: the levers for it. face: where the front should better look meanwhile.
 * to null: stay, and only turn there.
 */
export function leversTo(hull: number, to: number | null, face: number | null): { mx: number; my: number } {
  const side = (off: number): number => Math.max(-1, Math.min(1, off * 5));
  if (to === null) return { mx: face === null || Math.abs(angleDiff(face, hull)) < 0.15 ? 0 : side(angleDiff(face, hull)), my: 0 };
  const cost = (end: number): number => Math.abs(angleDiff(end, hull)) + (face === null ? 0 : 0.5 * Math.abs(angleDiff(end, face)));
  const back = cost(to + Math.PI) < cost(to), off = angleDiff(back ? to + Math.PI : to, hull);
  return { mx: side(off), my: Math.abs(off) > 0.8 ? 0 : back ? 1 : -1 };
}
