/** Plays the campaign with the stand-in players of core/demo.ts, for tools/campaign.mjs */
import { BODY, MINE, RUN, STEPS, TANKS, TICK, partOf, pickAfter, shutBy, witsFor, type Difficulty, type KindId, type StepId } from '../../core/content';
import { AVERAGE, CREW, PAIR, STICK, demo, type Hands } from '../../core/demo';
import type { Level } from '../../core/levels';
import { BOOK, COLS, EMPTY, ROWS } from '../../core/map';
import { createRun, isOver, stepRun, type Run } from '../../core/run';
import { botPick, partsAt, pick, startBuilding } from '../../core/upgrades';
import { NOBODY, createWorld } from '../../core/world';

const HANDS: Record<string, Hands> = { pair: PAIR, crew: CREW, stick: STICK, average: AVERAGE };
/** One of those above, or some numbers of CREW changed: {"error":0.03,"react":0.2} */
const gripOf = (hands: string): Hands => (hands.startsWith('{') ? { ...CREW, stick: { ...CREW.stick!, ...(JSON.parse(hands) as object) } } : HANDS[hands] ?? CREW);

export interface Try { mission: number; won: boolean; late: boolean; seconds: number; /** What the players were destroyed by */ by: Record<string, number>; boss: number }
export interface Played { tries: Try[]; /** The mission at which the run ended */ end: number; lives: number }
const LIMIT = 150, /** Tries of one run: with lives without end it might never be over */ MOST = 250;

/** What destroyed a player in this step */
function cause(r: Run, id: number, before: Run['world']['shells']): string {
  const w = r.world, t = w.tanks.find((o) => o.id === id)!, who = (by: number): string => {
    if (by === NOBODY) return 'mine of the map';
    if (by === id) return 'itself';
    return by >= 100 ? 'friend' : w.tanks.find((o) => o.id === by)?.kind ?? 'gone';
  };
  const blast = w.blasts.find((b) => Math.hypot(t.x - b.x, t.y - b.y) < (b.reach ?? MINE.blast) + BODY);
  if (blast) return `${who(blast.owner)} (blast)`;
  const gone = before.filter((s) => !w.shells.some((o) => o.id === s.id)).sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))[0];
  return gone ? who(gone.owner) : 'nothing';
}

/**
 * How people build. sensible: as botPick likes it, every tank a little different. rockets, grenades: the same, but the second weapon
 * goes that way. spread: always what is least far, in an order of its own. tracks, gun, loader, second-rockets, second-grenades, hull:
 * everything into that part as soon as it is possible, the rest spread. The rocket is the rule for all but those with grenades, so
 * that the numbers do not hang on how well a stand-in throws.
 */
export const BUILDS = ['sensible', 'grenades', 'spread', 'tracks', 'gun', 'loader', 'second-rockets', 'second-grenades', 'hull', 'none'] as const;
type Style = (typeof BUILDS)[number];
const FIRST: Partial<Record<Style, StepId>> = { tracks: 'tracks', gun: 'gun', loader: 'loader', 'second-rockets': 'rockets', 'second-grenades': 'grenades', hull: 'hull' };
function choose(r: Run, style: Style): void {
  const way = style.endsWith('grenades') ? 'rockets' : 'grenades';
  r.seats.forEach((_, s) => {
    const p = r.pick!;
    while (p.left[s]) {
      const offers = p.offers[s] as StepId[], parts = partsAt(r, s), first = offers.indexOf(FIRST[style]!);
      if (first >= 0) { pick(r, s, first); continue; }
      if (style === 'sensible' || style === 'grenades') {
        const open = offers.filter((id) => id !== way);
        // As botPick, without the way that is not meant
        if (open.length < offers.length && open.length) p.offers[s] = open;
        const left = p.left[s]!;
        p.left[s] = 1;
        botPick(r, s, false);
        p.left[s] = left - 1;
        if (p.left[s]) p.offers[s] = STEPS.filter((id) => !shutBy(partsAt(r, s), id, r.mission));
        continue;
      }
      // An order that is another one for every seat and run
      const rank = (id: StepId): number => parts[partOf(id)] * 10 + ((STEPS.indexOf(id) * 7 + s * 3 + (r.rng % 11)) % 6) + (id === way ? 100 : 0);
      pick(r, s, offers.reduce((best, id, i) => (rank(id) < rank(offers[best]!) ? i : best), 0));
    }
  });
}
/** What people have by this mission: all choices on the way there, and the one right before it */
export function grow(r: Run, first: number, style: Style = 'sensible'): void {
  const who = r.seats.map(() => true);
  for (let n = 1; n < first - 1; n++) {
    if (!pickAfter(n)) continue;
    r.mission = n;
    r.pick = startBuilding(r, who);
    r.phase = 'pick';
    choose(r, style);
  }
  delete r.pick;
  Object.assign(r, { mission: first - 1, phase: 'clear', t: RUN.end });
}

/** grown: a single try with the improvements that one has by then. only: one mission with one try, otherwise a run until it is over or past the last one. hands: crew if missing */
export function play(seed: number, players: number, first: number, last: number, only: boolean, difficulty: Difficulty, hands = 'crew', grown = false, style: Style = 'sensible'): Played {
  const grip = gripOf(hands);
  const r = createRun(seed * 7919 + first, players, 100, first, undefined, { difficulty, upgrades: style !== 'none' }), tries: Try[] = [];
  if (grown && first > 1 && style !== 'none') grow(r, first, style);
  let now: Try | null = null, end = first;
  while (!isOver(r)) {
    if (r.phase === 'play') {
      now ??= { mission: r.mission, won: false, late: false, seconds: 0, by: {}, boss: 0 };
      for (let s = 0; s < players; s++) demo(r, s, grip);
      now.seconds += TICK;
    }
    if (r.phase === 'pick') choose(r, style);
    const shells = r.world.shells.map((s) => ({ ...s }));
    stepRun(r);
    for (const [name, , , id] of r.events) if (now && name === 'dead' && id >= 100) { const by = cause(r, id, shells); now.by[by] = (now.by[by] ?? 0) + 1; }
    r.events = [];
    if (!now) continue;
    now.late = now.seconds > LIMIT && r.phase === 'play';
    if (r.phase === 'play' && !now.late) continue;
    now.won = r.phase === 'clear';
    now.boss = r.world.tanks.reduce((a, t) => a + (t.hits ?? 0), 0);
    tries.push(now);
    end = r.mission;
    if (only || (now.won && r.mission >= last) || tries.length >= MOST) break;
    // Nobody gets on any more: the try counts as lost
    if (now.late) { for (const t of r.world.tanks) if (t.seat >= 0) t.alive = false; stepRun(r); r.events = []; }
    now = null;
  }
  return { tries, end: isOver(r) ? end : end + 1, lives: r.lives };
}


/** One kind alone on an open field with one block of walls in the middle, with the WITS row of its first chapter. */
export const DUELS: readonly { kind: KindId; mission: number; aim: readonly [number, number] }[] = [
  { kind: 'tack', mission: 1, aim: [0, 100] },
  { kind: 'crank', mission: 2, aim: [0, 100] },
  { kind: 'crumb', mission: 3, aim: [0, 100] },
  { kind: 'needle', mission: 6, aim: [0, 100] },
  { kind: 'trio', mission: 9, aim: [0, 100] },
  { kind: 'shield', mission: 12, aim: [0, 100] },
  { kind: 'prism', mission: 11, aim: [0, 100] },
  { kind: 'rocketeer', mission: 8, aim: [0, 100] },
  { kind: 'mole', mission: 8, aim: [0, 100] },
  { kind: 'cracker', mission: 9, aim: [0, 100] },
  { kind: 'flea', mission: 13, aim: [0, 100] },
  { kind: 'hornet', mission: 16, aim: [0, 100] },
  { kind: 'toad', mission: 16, aim: [0, 100] },
  { kind: 'moth', mission: 19, aim: [0, 100] },
  { kind: 'kite', mission: 21, aim: [0, 100] },
  { kind: 'stag', mission: 26, aim: [0, 100] },
];
export interface DuelResult { won: boolean; late: boolean; seconds: number }
const DUEL_MISSION = Object.fromEntries(DUELS.map((d) => [d.kind, d.mission])) as Record<KindId, number>;
const duelLevel = (kind: KindId): Level => {
  const grid = new Array<number>(COLS * ROWS).fill(EMPTY);
  for (const r of [7, 8]) for (const c of [10, 11]) grid[r * COLS + c] = BOOK;
  return { grid, start: { x: 2.5, y: 11.5 }, starts: [{ x: 2.5, y: 11.5 }, { x: 2.5, y: 12.5 }, { x: 2.5, y: 10.5 }, { x: 3.5, y: 11.5 }], foes: [{ kind, x: 19.5, y: 11.5 }] };
};
export function duel(kind: KindId, seed: number, hands = 'crew'): DuelResult {
  const grip = gripOf(hands);
  const mission = DUEL_MISSION[kind], level = duelLevel(kind);
  const r = createRun(seed * 7919 + mission, 1, 100, mission, undefined, { difficulty: 'medium', upgrades: false });
  r.level = level;
  r.world = createWorld(level, [0], [], (seed * 7919 + mission * 31) >>> 0, [TANKS.sherman]);
  r.world.wits = { ...witsFor(mission) };
  r.phase = 'play'; r.t = 0; r.events = [];
  let seconds = 0, late = false, won = false;
  for (let i = 0; i < Math.ceil(LIMIT / TICK) + 5 && r.phase === 'play'; i++) {
    demo(r, 0, grip);
    seconds += TICK;
    stepRun(r);
    r.events = [];
    if ((r.phase as string) === 'clear') won = true;
    if (seconds > LIMIT && String(r.phase) === 'play') { late = true; break; }
  }
  return { won, late, seconds };
}
