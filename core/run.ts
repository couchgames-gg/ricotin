/** A whole evening at the desk: missions one after the other, lives, kills. Plain JSON as well, so it can be saved and sent. */
import { RUN, TICK } from './content';
import { mission, type Level } from './levels';
import { createWorld, still, stepWorld, type Event, type Input, type World } from './world';

export type Phase = 'card' | 'ready' | 'play' | 'clear' | 'down' | 'won' | 'over';
/** How long a press of fire waits for the cannon */
const HOLD = 0.2;
export interface Seat { active: boolean; kills: number; /** Kills in this mission, counted when it is cleared or lost */ now: number; points: number; input: Input; /** Seconds a press of fire is still good for */ press: number }
export interface Run {
  rng: number;
  mission: number;
  last: number;
  lives: number;
  cleared: number;
  phase: Phase;
  /** Seconds in this phase */
  t: number;
  seats: Seat[];
  level: Level;
  /** Enemies of this mission that stay destroyed */
  fallen: number[];
  world: World;
  events: Event[];
}

const seat = (): Seat => ({ active: true, kills: 0, now: 0, points: 0, input: still(), press: 0 });
const active = (r: Run): number[] => r.seats.flatMap((s, i) => (s.active ? [i] : []));

function place(r: Run): void {
  const grid = r.world.grid;
  r.rng = (Math.imul(r.rng, 1664525) + 1013904223) >>> 0;
  r.world = createWorld(r.fallen.length || grid.length === 0 ? { ...r.level, grid: grid.length ? grid : r.level.grid } : r.level, active(r), r.fallen, r.rng);
  for (const s of r.seats) { s.input = still(); s.press = 0; }
}
function open(r: Run, n: number): void {
  r.mission = n;
  r.fallen = [];
  r.level = mission(n, Math.max(1, active(r).length), r);
  for (const s of r.seats) s.now = 0;
  place(r);
  enter(r, 'card');
}
function enter(r: Run, phase: Phase): void { r.phase = phase; r.t = 0; }

export function createRun(seed: number, players: number, last: number = RUN.last, first = 1): Run {
  const r = {
    rng: seed >>> 0, mission: first, last, lives: RUN.lives, cleared: 0, phase: 'card', t: 0, seats: Array.from({ length: players }, seat),
    fallen: [], world: { grid: [] as number[] }, events: [],
  } as unknown as Run;
  open(r, first);
  return r;
}
/** Somebody who comes later plays from the next mission on */
export function addSeat(r: Run): number { r.seats.push(seat()); return r.seats.length - 1; }

export const foesLeft = (r: Run): number => r.world.tanks.filter((t) => t.seat < 0 && t.alive).length;

/** 0 to 100 for one mission: 30 for getting through it together, and up to 70 for the own share. A fair share is worth half of that. */
export function missionPoints(kills: number, foes: number, players: number, cleared: boolean): number {
  const share = foes ? kills / (foes / players) : 0;
  return Math.round((cleared ? 30 : 0) + (70 * share) / (1 + share));
}
function count(r: Run, cleared: boolean): void {
  const n = Math.max(1, active(r).length);
  for (const s of r.seats) if (s.active) s.points += missionPoints(s.now, r.level.foes.length, n, cleared);
}

const NEXT: Partial<Record<Phase, (r: Run) => void>> = {
  card: (r) => { if (r.t >= RUN.card) enter(r, 'ready'); },
  ready: (r) => { if (r.t >= RUN.ready) { enter(r, 'play'); r.events.push(['go', 0, 0, -1]); } },
  play,
  clear: (r) => {
    if (r.t < RUN.end) return;
    if (r.mission >= r.last) { enter(r, 'won'); return; }
    open(r, r.mission + 1);
  },
  down: (r) => {
    if (r.t < RUN.end) return;
    if (r.lives <= 0) { count(r, false); enter(r, 'over'); return; }
    place(r);
    enter(r, 'card');
  },
};

function play(r: Run): void {
  const { world } = r;
  // One press is kept for a moment, never more than one
  for (const s of r.seats) {
    if (s.input.fire) s.press = HOLD;
    s.input.fire = s.press > 0;
  }
  stepWorld(world, r.seats.map((s) => s.input));
  // A shot is one press, moving and aiming go on
  r.seats.forEach((s, i) => {
    const shot = world.events.some(([name, , , id]) => (name === 'shot' || name === 'dart') && id === 100 + i);
    s.press = shot ? 0 : Math.max(0, s.press - TICK);
    s.input.fire = false;
    s.input.mine = false;
  });
  for (const [by, id] of world.kills) {
    if (id >= 100) continue;
    r.fallen.push(id);
    const s = r.seats[by];
    if (s) { s.kills++; s.now++; }
  }
  world.kills = [];
  const alive = world.tanks.some((t) => t.seat >= 0 && t.alive);
  // The last enemy counts even if it takes the last player with it
  if (!foesLeft(r)) {
    r.cleared++;
    count(r, true);
    r.events.push(['clear', 0, 0, -1]);
    if (r.cleared % RUN.lifeEvery === 0) { r.lives++; r.events.push(['life', 0, 0, -1]); }
    enter(r, 'clear');
    return;
  }
  if (alive) return;
  r.lives--;
  r.events.push(['down', 0, 0, -1]);
  enter(r, 'down');
}

export function stepRun(r: Run): void {
  r.t += TICK;
  NEXT[r.phase]?.(r);
  if (r.world.events.length) { r.events.push(...r.world.events); r.world.events = []; }
}
export const isOver = (r: Run): boolean => r.phase === 'won' || r.phase === 'over';
