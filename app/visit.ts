/**
 * What a visit of a lobby means for a run: who sits on which seat when people come and go, what is reported at the end,
 * and which runs are kept. No DOM and no SDK calls in here.
 */
import { RUN } from '../core/content';
import type { Battle } from '../core/battle';
import type { TeamId } from '../core/roster';
import { addSeat, resetSeat, type Run } from '../core/run';
import type { Result } from '../sdk/contract';

/** As many as there is room for on the table, the same number as in couchgame.json */
export const MOST = 4;
/** Runs of so many visits stay in the storage */
const KEPT = 3;

export interface Member { id: string; here: boolean; choosing?: true }
export interface Change { joined: string[]; left: string[] }

/**
 * Who can be waited for. Somebody who is still choosing their figure on their phone cannot press anything yet, so their tank
 * holds up nobody. They have their seat already, and a new group says when they are done.
 */
export const able = (p: Member): boolean => p.here && !p.choosing;

/** While tanks can still be lost */
const fighting = (r: Run): boolean => r.phase === 'card' || r.phase === 'ready' || r.phase === 'play';
const living = (r: Run) => r.world.tanks.filter((x) => x.seat >= 0 && x.alive);
const clear = (r: Run): void => { for (const x of living(r)) x.alive = false; };

function seatFor(r: Run, owners: string[]): number {
  const free = r.seats.findIndex((_, i) => !owners[i]);
  if (free >= 0) return free;
  return r.seats.length < MOST ? addSeat(r) : -1;
}

/**
 * Brings the seats of a running run up to date with the group. owners: the person of every seat, '' for none, changed in place.
 * before: who was there until now. Newcomers get a tank when the tanks are set up next, as everybody who claims a seat.
 */
export function regroup(r: Run, owners: string[], people: readonly Member[], before: ReadonlySet<string>): Change {
  const change: Change = { joined: [], left: [] };
  const here = new Set(people.filter(able).map((p) => p.id)), known = new Set(people.map((p) => p.id));
  const manned = (who: ReadonlySet<string>) => living(r).some((x) => who.has(owners[x.seat] ?? ''));
  const had = manned(before);
  r.seats.forEach((s, i) => {
    const id = owners[i] ?? '';
    owners[i] = id;
    if (id && known.has(id)) return;
    if (id) change.left.push(id);
    owners[i] = '';
    s.active = false;
    for (const x of living(r)) if (x.seat === i) x.alive = false;
  });
  for (const { id } of people) {
    if (owners.includes(id)) continue;
    const at = seatFor(r, owners), s = r.seats[at];
    if (!s) continue;
    owners[at] = id;
    resetSeat(r, at);
    Object.assign(s, { active: true, kills: 0, now: 0, points: 0 });
    change.joined.push(id);
  }
  // The last tank that somebody steered is gone because of the change: the map is set up again, and that costs no life
  if (fighting(r) && had && !manned(here) && (here.size || change.left.length)) {
    r.lives++;
    clear(r);
  }
  return change;
}

/** Nobody waits for a tank whose person is away: once all others are gone, it leaves the desk too. here: by seat */
export function sweep(r: Run, here: (seat: number) => boolean): void {
  if (!fighting(r) || !living(r).length || living(r).some((x) => here(x.seat))) return;
  // Whoever is there has had no tank on this desk at all, so this one was not theirs to lose
  if (!r.world.tanks.some((x) => x.seat >= 0 && here(x.seat))) r.lives++;
  clear(r);
}

/** A campaign counts as won from here on, hardly anybody gets to its end */
export const WIN_AT = 20;
export const reached = (r: Run): boolean => r.phase === 'won' || (['clear', 'pick'].includes(r.phase) ? r.mission : r.mission - 1) >= WIN_AT;

/**
 * Every try at a map is one round, worth 100 if it was cleared and 0 if the tanks ran down: the points say which share of
 * the tries went well, which is about half for a short run and more for a good one. All won once mission WIN_AT is cleared.
 */
export function resultOf(r: Run, match: string, played: readonly string[]): Result {
  // A run saved before the tries were counted says it through the lives
  const lost = r.lost ?? Math.max(0, RUN.lives + Math.floor(r.cleared / RUN.lifeEvery) - r.lives);
  return {
    match, together: true, rounds: r.cleared + lost,
    points: Object.fromEntries(played.map((id) => [id, 100 * r.cleared])),
    winners: reached(r) ? played.slice() : [],
  };
}

/**
 * Teams against each other: everybody has the points of their team, 100 for a round it has won and half for one that nobody
 * has. A lost round is worth so much that somebody average gets half, whatever the number of teams.
 */
export function battleResult(b: Battle, match: string, sides: Readonly<Record<string, TeamId>>): Result {
  const teams = b.teams.length, decided = b.wins.reduce((a, n) => a + n, 0), lost = Math.floor((50 * (teams - 2)) / (teams - 1));
  const pointsOf = (team: TeamId): number => {
    const won = b.wins[b.teams.indexOf(team)] ?? 0;
    return 100 * won + lost * (decided - won) + 50 * (b.round - decided);
  };
  const ids = Object.keys(sides);
  return {
    match, together: false, rounds: b.round,
    points: Object.fromEntries(ids.map((id) => [id, pointsOf(sides[id]!)])),
    winners: ids.filter((id) => sides[id] === b.winner),
  };
}

export const newMatch = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** visits: the newest first. drop: those whose runs can be thrown away */
export function remember(visits: readonly string[], visit: string): { visits: string[]; drop: string[] } {
  const all = [visit, ...visits.filter((v) => v !== visit)];
  return { visits: all.slice(0, KEPT), drop: all.slice(KEPT) };
}
