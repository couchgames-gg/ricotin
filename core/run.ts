/** A whole evening at the desk: missions one after the other, lives, kills. Plain JSON as well, so it can be saved and sent. */
import { BOX, DIFFICULTIES, FINALE, RUN, TICK, built, isStep, kindOf, partsFrom, pickAfter, startOf, witsFor, type Build, type Coat, type Difficulty } from './content';
import { beginFinale, isShown, noteClear, noteKill, stepFinale, type Deeds } from './finale';
import { hasBoss, mission, type Level } from './levels';
import type { Dice } from './rng';
import type { TankId } from './roster';
import { bear, type NewWay } from './shield';
import { buildingTime, picked, startBuilding, type Picking } from './upgrades';
import { createWorld, still, stepWorld, type Event, type Input, type World } from './world';

export type Phase = 'card' | 'ready' | 'play' | 'clear' | 'down' | 'pick' | 'finale' | 'won' | 'over';
/** How long a press of fire waits for the cannon */
const HOLD = 0.2;
export interface Seat { active: boolean; kills: number; /** Kills in this mission, counted when it is cleared or lost */ now: number; points: number; input: Input; /** Seconds a press of fire is still good for */ press: number; /** Hardcore: destroyed, and out for the rest of the run */ out?: boolean }
/** difficulty: medium if missing. upgrades: false for a run without choices. pickTime: seconds to choose. */
export interface RunOptions { difficulty?: Difficulty; upgrades?: boolean; pickTime?: number; /** See shield.ts */ shield?: NewWay; coats?: (Coat | null)[] }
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
  /** Tank by seat, sherman for seats without one */
  tanks?: TankId[];
  /** Supply tanks of this mission that have given their box already and do not come again. Runs saved before had all that were destroyed in here. */
  fallen: number[];
  world: World;
  events: Event[];
  /** All missing in a run saved before they existed: medium, with choices from then on */
  difficulty?: Difficulty;
  upgrades?: boolean;
  pickTime?: number;
  /** What the tank of a seat has been built to, PLAYER's numbers if missing */
  builds?: (Build | undefined)[];
  pick?: Picking;
  /** Chance for the offers, apart from that of the desks */
  luck?: Dice;
  /** Tries that have gone wrong */
  lost?: number;
  /** Seconds that the cleared mission has waited for somebody to fetch a box */
  wait?: number;
  /** Another way to have the shield, see shield.ts */
  shield?: NewWay;
  /** What everybody has done so far, for the end of it, see finale.ts */
  deeds?: (Deeds | undefined)[];
  /** By seat: what its tank is coated in, null for its own paint */
  coats?: (Coat | null)[];
}

export const difficultyOf = (r: Run) => DIFFICULTIES[r.difficulty ?? 'medium'];
const seat = (): Seat => ({ active: true, kills: 0, now: 0, points: 0, input: still(), press: 0 });
/** Who gets a tank */
const active = (r: Run): number[] => r.seats.flatMap((s, i) => (s.active && !s.out ? [i] : []));

/** Whether lives are counted: then there are some to be found */
const counts = (r: Run): boolean => !difficultyOf(r).endless && !difficultyOf(r).outForGood;
/** More than RUN.most only somebody has who saved them under the rules of before */
function gain(r: Run, lives: number): boolean {
  const has = r.lives;
  if (counts(r)) r.lives = Math.max(has, Math.min(RUN.most, has + lives));
  return r.lives > has;
}

/** The mission from its beginning, every try: all enemies are there, the map is whole, a boss has all its hits. Only a life that somebody has fetched is not there twice. */
function place(r: Run): void {
  r.rng = (Math.imul(r.rng, 1664525) + 1013904223) >>> 0;
  r.world = createWorld(r.level, active(r), r.fallen, r.rng, r.seats.map((_, i) => r.builds?.[i] ?? startOf(r.tanks?.[i] ?? 'sherman')));
  if (r.shield) bear(r.world, r.shield);
  const { react } = difficultyOf(r);
  if (react) r.world.slow = react;
  r.world.wits = { ...witsFor(r.mission, r.difficulty ?? 'medium', active(r).length) };
  if (counts(r)) r.world.boxes = [];
  for (const s of r.seats) { s.input = still(); s.press = 0; s.now = 0; }
}
function open(r: Run, n: number): void {
  r.mission = n;
  r.fallen = [];
  r.level = mission(n, Math.max(1, active(r).length), r);
  const { fewer } = difficultyOf(r);
  if (fewer) { let i = 0; r.level.foes = r.level.foes.filter((f) => kindOf(f.kind).boss || f.kind === 'supply' || ++i % fewer); }
  delete r.wait;
  place(r);
  enter(r, 'card');
}
function enter(r: Run, phase: Phase): void { r.phase = phase; r.t = 0; }

/** A person alone has more lives to carry on; easy and hardcore use their own rules. */
const startLives = (players: number, difficulty: Difficulty): number => {
  const d = DIFFICULTIES[difficulty];
  if (d.outForGood) return 1;
  return difficulty === 'medium' && players === 1 ? Math.min(RUN.most, RUN.alone) : RUN.lives;
};
export function createRun(seed: number, players: number, last: number = RUN.last, first = 1, tanks?: readonly TankId[], options: RunOptions = {}): Run {
  const r = {
    ...(tanks && { tanks: [...tanks] }),
    ...options,
    rng: seed >>> 0, mission: first, last, lives: startLives(players, options.difficulty ?? 'medium'), cleared: 0, lost: 0, phase: 'card', t: 0, seats: Array.from({ length: players }, seat),
    fallen: [], world: { grid: [] as number[] }, events: [],
  } as unknown as Run;
  open(r, first);
  return r;
}
/** Somebody who comes later plays from the next mission on */
export function addSeat(r: Run): number { r.seats.push(seat()); return r.seats.length - 1; }
/** For a seat that goes to somebody else: what the one before has built or lost does not come with it */
export function resetSeat(r: Run, i: number): void {
  delete r.seats[i]!.out;
  if (r.builds) r.builds[i] = undefined;
  if (r.deeds) r.deeds[i] = undefined;
  if (r.coats) r.coats[i] = null;
  const p = r.pick;
  if (!p?.offers[i]) return;
  // In the middle of choosing: theirs begins anew, and nobody takes back what the one before has chosen
  const now = startBuilding(r, r.seats.map((_, seat) => seat === i));
  p.offers[i] = now.offers[i]!;
  p.left[i] = now.left[i]!;
  p.taken[i] = [];
  p.size[i] = now.size[i]!;
  if (p.before) p.before[i] = [];
  delete p.since;
}

export const foesLeft = (r: Run): number => r.world.tanks.filter((t) => t.seat < 0 && t.alive).length;

/** 0 to 100 for one mission: 30 for getting through it together, and up to 70 for the own share. A fair share is worth half of that. */
export function missionPoints(kills: number, foes: number, players: number, cleared: boolean): number {
  const share = foes ? kills / (foes / players) : 0;
  return Math.round((cleared ? 30 : 0) + (70 * share) / (1 + share));
}
function count(r: Run, cleared: boolean): void {
  // Whoever has been out since an earlier mission had no part in this one
  const part = r.seats.filter((s, i) => s.active && (!s.out || r.world.tanks.some((t) => t.seat === i)));
  for (const s of part) s.points += missionPoints(s.now, r.level.foes.length, Math.max(1, part.length), cleared);
}
function end(r: Run): void {
  count(r, false);
  enter(r, 'over');
}
/** After a mission that was cleared, when its choices are made */
function onward(r: Run): void {
  delete r.pick;
  if (!active(r).length) { enter(r, 'over'); return; }
  open(r, r.mission + 1);
}

const chooses = (r: Run): boolean[] => r.seats.map((s) => s.active && !s.out);
/** Seconds to choose, while somebody does */
export const pickTimeOf = (r: Run): number => r.pickTime ?? buildingTime(r.pick!);
/** A run that was saved before tanks were built part by part goes on with the nearest parts. Whatever they have too few of they choose the next time. */
export function renew(r: Run): Run {
  const tank = (i: number): TankId => r.tanks?.[i] ?? 'sherman', now = (b: Build, i: number): Build => (b.parts ? b : built(tank(i), partsFrom(b, tank(i))));
  r.builds?.forEach((b, i) => { if (b) r.builds![i] = now(b, i); });
  for (const t of r.world.tanks) if (t.seat >= 0 && t.build) t.build = now(t.build, t.seat);
  const old = r as Run & { had?: unknown };
  delete old.had;
  if (r.pick && !r.pick.offers.every((o) => o.every(isStep))) r.pick = startBuilding(r, chooses(r));
  return r;
}

const NEXT: Partial<Record<Phase, (r: Run) => void>> = {
  card: (r) => { if (r.t >= RUN.card) enter(r, 'ready'); },
  ready: (r) => { if (r.t >= RUN.ready) { enter(r, 'play'); r.events.push(['go', 0, 0, -1]); } },
  play,
  clear: (r) => {
    if (r.t < RUN.end) return;
    if (r.mission >= r.last) { enter(r, 'won'); return; }
    // All that are drawn are won. What comes after that is for whoever wants more.
    if (r.mission === RUN.fixed) { beginFinale(r); enter(r, 'finale'); return; }
    if (r.upgrades === false || !pickAfter(r.mission) || !active(r).length) { onward(r); return; }
    r.pick = startBuilding(r, chooses(r));
    // Everybody has everything
    if (r.pick.left.every((n) => !n)) { onward(r); return; }
    enter(r, 'pick');
  },
  pick: (r) => { if (picked(r, r.t, pickTimeOf(r))) onward(r); },
  finale: stepFinale,
  down: (r) => {
    if (r.t < RUN.end) return;
    if (difficultyOf(r).outForGood ? !active(r).length : !difficultyOf(r).endless && r.lives <= 0) { end(r); return; }
    r.fallen = [...r.fallen, ...(r.world.given ?? [])].filter((id) => r.level.foes[id]?.kind === 'supply');
    delete r.wait;
    place(r);
    enter(r, 'card');
  },
};

/** One step of the world under the inputs of the seats. others: inputs that do not come from a seat's own, by seat. */
export function stepSeats(world: World, seats: readonly Pick<Seat, 'input' | 'press'>[], others: readonly (Input | undefined)[] = []): void {
  // One press is kept for a moment, never more than one
  for (const s of seats) {
    if (s.input.fire) s.press = HOLD;
    s.input.fire = s.press > 0;
  }
  stepWorld(world, seats.map((s, i) => others[i] ?? s.input));
  // A shot is one press, moving and aiming go on
  seats.forEach((s, i) => {
    const shot = world.events.some(([name, , , id]) => (name === 'shot' || name === 'dart') && id === 100 + i);
    s.press = shot ? 0 : Math.max(0, s.press - TICK);
    s.input.fire = false;
    s.input.mine = false;
  });
}

function play(r: Run): void {
  const { world } = r;
  stepSeats(world, r.seats);
  for (const [by, id] of world.kills) {
    noteKill(r, by, id);
    if (id >= 100) {
      if (difficultyOf(r).outForGood) r.seats[id - 100]!.out = true;
      continue;
    }
    const s = r.seats[by];
    if (s) { s.kills++; s.now++; }
  }
  world.kills = [];
  // The run counts the lives out of boxes
  if (world.found) { gain(r, world.found); delete world.found; }
  const alive = world.tanks.some((t) => t.seat >= 0 && t.alive);
  // The last enemy counts even if it takes the last player with it
  if (!foesLeft(r)) {
    if (alive && world.boxes?.length && (r.wait ?? 0) < BOX.wait) { r.wait = (r.wait ?? 0) + TICK; return; }
    r.cleared++;
    noteClear(r);
    count(r, true);
    r.events.push(['clear', 0, 0, -1]);
    if (hasBoss(r.level) && gain(r, RUN.boss)) r.events.push(['life', 0, 0, -1]);
    enter(r, 'clear');
    return;
  }
  if (alive) return;
  r.lost = (r.lost ?? 0) + 1;
  if (counts(r)) r.lives--;
  r.events.push(['down', 0, 0, -1]);
  enter(r, 'down');
}

export function stepRun(r: Run): void {
  r.t += TICK;
  NEXT[r.phase]?.(r);
  if (r.world.events.length) { r.events.push(...r.world.events); r.world.events = []; }
}
/** What comes after the last drawn mission. skip: the medals at once; endless: on with maps that never end; enough: that was the run. false: not now */
export type After = 'skip' | 'endless' | 'enough';
export function after(r: Run, what: After): boolean {
  if (r.phase !== 'finale' || (what === 'skip' && (r.t < FINALE.skip || isShown(r.t)))) return false;
  switch (what) {
    case 'skip': r.t = FINALE.show; return true;
    case 'endless': onward(r); return true;
    case 'enough': enter(r, 'won'); return true;
  }
}
export const isOver = (r: Run): boolean => r.phase === 'won' || r.phase === 'over';
