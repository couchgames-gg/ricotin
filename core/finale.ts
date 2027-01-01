/**
 * The end of the campaign: the last mission is won, the table is empty but for the tanks of everybody who was there. They drive a
 * lap past one small flag for every mission and fire a salute, then the medals are given out, and the run waits for what
 * happens next: on without an end, or that was it. Plain JSON and no chance in here, so that it is the same on every device.
 */
import { FINALE, MINE, MUZZLE, RUN, TICK } from './content';
import { COLS, EMPTY, ROWS } from './map';
import { createWorld, bodyOf, type World } from './world';
import type { Level } from './levels';
import type { Run } from './run';

/** By seat, over the whole run. far: tiles of the longest shot, saved: missions that were won as the last one alive, blasts: enemies destroyed with a blast, lost: how often destroyed */
export interface Deeds { far: number; saved: number; blasts: number; lost: number }
export const MEDALS = ['kills', 'far', 'saved', 'blasts', 'steady'] as const;
export type Medal = (typeof MEDALS)[number];
/** What stands on somebody's plate at the end. medals: what nobody else has done as well, can be empty */
export interface Honour extends Deeds { seat: number; kills: number; medals: Medal[] }

const deedsAt = (r: Run, seat: number): Deeds => ((r.deeds ??= [])[seat] ??= { far: 0, saved: 0, blasts: 0, lost: 0 });
/** One was destroyed. by: seat, -1 for an enemy */
export function noteKill(r: Run, by: number, id: number): void {
  const w = r.world, gone = w.tanks.find((t) => t.id === id);
  if (!gone) return;
  if (gone.seat >= 0) { deedsAt(r, gone.seat).lost++; return; }
  const from = w.tanks.find((t) => t.seat === by);
  if (by < 0 || !from) return;
  const d = deedsAt(r, by);
  if (w.blasts.some((b) => b.owner === from.id && Math.hypot(b.x - gone.x, b.y - gone.y) < (b.reach ?? MINE.blast) + bodyOf(gone))) { d.blasts++; return; }
  d.far = Math.max(d.far, Math.round(Math.hypot(from.x - gone.x, from.y - gone.y) * 10) / 10);
}
/** A mission was won: whoever was the only one left of several has saved it for all */
export function noteClear(r: Run): void {
  const all = r.world.tanks.filter((t) => t.seat >= 0), up = all.filter((t) => t.alive);
  if (all.length > 1 && up.length === 1) deedsAt(r, up[0]!.seat).saved++;
}

const present = (r: Run): number[] => r.seats.flatMap((s, i) => (s.active ? [i] : []));
/** Everybody's plate, in the order of the seats */
export function honours(r: Run): Honour[] {
  const all = r.world.tanks.filter((t) => t.seat >= 0 && t.alive).map(({ seat }): Honour => ({ seat, kills: r.seats[seat]!.kills, far: 0, saved: 0, blasts: 0, lost: 0, ...r.deeds?.[seat], medals: [] }));
  if (all.length < 2) return all;
  const best = (medal: Medal, of: (h: Honour) => number): void => {
    const most = Math.max(...all.map(of)), who = all.filter((h) => of(h) === most);
    // What all have done alike is nothing to give a medal for
    if (most > 0 && who.length < all.length) for (const h of who) h.medals.push(medal);
  };
  best('kills', (h) => h.kills);
  best('far', (h) => h.far);
  best('saved', (h) => h.saved);
  best('blasts', (h) => h.blasts);
  const fewest = Math.max(...all.map((h) => h.lost));
  best('steady', (h) => fewest - h.lost);
  return all;
}

// ---- the lap

const { left, right, top, turn } = FINALE.lap, WEST = Math.PI, AROUND = Math.PI * turn;
/** Where the lap is after so many tiles, and which way it goes: along the top to the right, around, and back to the left */
export function lapAt(way: number): { x: number; y: number; a: number } {
  const straight = right - left;
  if (way < straight) return { x: left + way, y: top, a: 0 };
  const on = way - straight;
  if (on < AROUND) { const a = on / turn; return { x: right + Math.sin(a) * turn, y: top + turn - Math.cos(a) * turn, a }; }
  return { x: right - (on - AROUND), y: top + 2 * turn, a: WEST };
}
/** How far along the lap a place in the last line is */
const wayTo = (x: number): number => right - left + AROUND + (right - x);
/** The first one goes furthest, all stand in the middle beside each other */
const placeOf = (nth: number, count: number): number => COLS / 2 + (nth - (count - 1) / 2) * FINALE.apart;
/** The other way round: how far somebody at a place of the lap has come */
export function wayAt(x: number, y: number): number {
  if (x > right) return right - left + turn * Math.acos(Math.max(-1, Math.min(1, (top + turn - y) / turn)));
  return y < top + turn ? x - left : wayTo(x);
}

const near = (from: number, to: number, by: number): number => from + Math.max(-by, Math.min(by, to - from));
/** Where everybody is at this moment: from the time alone, so skipping ahead is nothing special */
function parade(w: World, t: number): void {
  const all = w.tanks, count = all.length;
  all.forEach((tank, nth) => {
    const end = wayTo(placeOf(nth, count)), way = (count - 1 - nth) * FINALE.gap + FINALE.speed * Math.max(0, t - FINALE.wait), at = lapAt(Math.min(way, end));
    const stood = Math.max(0, way - end) / FINALE.speed;
    tank.x = at.x; tank.y = at.y;
    // Once there, they turn to those who look at the table
    tank.hull = near(at.a, Math.PI / 2, stood * 3);
    tank.horn = tank.hull;
  });
}

/** The table for it: nothing on it but them */
export function beginFinale(r: Run): void {
  const level: Level = { grid: new Array<number>(COLS * ROWS).fill(EMPTY), start: { x: 2.5, y: 2.5 }, foes: [] }, before = r.world;
  const seats = present(r);
  r.world = createWorld(level, seats, [], r.rng, r.seats.map((_, i) => before.tanks.find((t) => t.seat === i)?.build ?? r.builds?.[i]));
  delete r.wait;
  parade(r.world, 0);
}
export function stepFinale(r: Run): void {
  const w = r.world, was = r.t - TICK;
  parade(w, r.t);
  for (const at of FINALE.salute) {
    if (was >= at || r.t < at) continue;
    for (const t of w.tanks) if (t.alive) w.events.push(['shot', t.x + Math.cos(t.horn) * MUZZLE, t.y + Math.sin(t.horn) * MUZZLE, t.id]);
  }
}
/** The medals are on the table */
export const isShown = (t: number): boolean => t >= FINALE.show;
/** Beyond the last drawn mission the run has no end, and its missions are counted from there */
export const endlessAt = (mission: number): number => Math.max(0, mission - RUN.fixed);
