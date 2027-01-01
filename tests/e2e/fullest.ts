/**
 * Games as full as they get, for the check of the surfaces: as many people as there is room for, the longest names, everything on
 * the line at the top at once. Made from the rules, so that nobody has to play until a page shows up.
 */
import { join } from 'node:path';
import type { Game } from '../../app/game';
import { fresh, toBattle, toRun, type BotSetup, type Setup } from '../../app/setup-model';
import type { Saved } from '../../app/store';
import type { Battle } from '../../core/battle';
import { FINALE, RUN, TANKS, built, type Parts, type UpgradeId } from '../../core/content';
import { beginFinale } from '../../core/finale';
import { startBuilding } from '../../core/upgrades';
import { TANK_IDS, TEAM_IDS } from '../../core/roster';
import type { Run } from '../../core/run';

/** Twelve letters are the longest that the lobby takes, these are among the widest */
export const NAMES = ['Wilhelmina M', 'Maximilian W', 'Hannah Wumme', 'Mohammed Ömw', 'Gwendolyn MM', 'Emma Wommaeq', 'Magdalena WW', 'Commodore Mo'];
export const ROOT = join(import.meta.dirname, '../..');

const BOT: BotSetup = { tank: 'random', team: 'britain', level: 'normal' };
/** Four teams, and bots up to eight tanks */
export const setupFor = (people: number, bots = 8 - people): Setup => ({
  ...fresh(), difficulty: 'easy', wins: 7, map: 5, shield: 'tank',
  tanks: TANK_IDS.slice(1, 1 + people), battleTanks: TANK_IDS.slice(1, 1 + people), teams: Array.from({ length: people }, (_, i) => TEAM_IDS[i % 4]!),
  bots: Array.from({ length: bots }, (_, i) => ({ ...BOT, team: TEAM_IDS[(people + i) % 4]! })),
});

/** The offers with the longest texts */
const OFFERS: UpgradeId[] = ['homing', 'armour', 'straight'];
const choices = (people: number, all: number) => ({
  offers: Array.from({ length: all }, (_, i) => (i < people && i !== 1 ? OFFERS.slice() : [])), left: Array.from({ length: all }, (_, i) => (i < people && i !== 1 ? 1 : 0)),
  taken: Array.from({ length: all }, (_, i): UpgradeId[] => (i < people && i !== 1 ? [] : ['homing'])), size: Array.from({ length: all }, () => 3),
});

export type Moment = 'card' | 'play' | 'pick' | 'clear' | 'end';
export function battleAt(moment: Moment, people: number): Game {
  // Bots would shoot, and somebody would win while it is looked at
  const b: Battle = toBattle(1, people, setupFor(people, moment === 'play' ? 0 : 8 - people), () => 0.5);
  b.round = 12;
  b.wins = b.wins.map((_, i) => 6 - i);
  b.seats.forEach((s, i) => { s.kills = 28 - i; });
  const phase = { card: 'card', play: 'play', pick: 'pick', clear: 'clear', end: 'won' } as const;
  b.phase = phase[moment];
  if (moment === 'play') {
    // All with a rocket that loads, and the field is about to close
    b.t = 53;
    b.world.tanks.forEach((t, i) => { t.build = { ...TANKS[b.seats[i]!.crew.tank], second: 'rocket' }; t.rocketIn = 5.5; });
  }
  if (moment === 'pick') b.pick = choices(people, 8);
  if (moment !== 'card' && moment !== 'play') b.taker = b.teams[2]!;
  if (moment === 'end') b.winner = b.teams[2]!;
  return { mode: 'battle', battle: b };
}
export function campaignAt(moment: Moment | 'lap' | 'medals', people: number): Game {
  const r: Run = toRun(1, people, { ...setupFor(people), difficulty: 'medium' }, 20);
  // The twins are the widest bar of a boss there is, with one of them down
  r.lives = 12;
  r.seats.forEach((s, i) => { s.kills = 128 - i; });
  const phase = { card: 'card', play: 'play', pick: 'pick', clear: 'clear', end: 'over', lap: 'finale', medals: 'finale' } as const;
  r.phase = phase[moment];
  const twin = r.world.tanks.find((t) => t.kind === 'twin');
  if (twin) twin.down = 9;
  // Nobody shoots while it is looked at
  for (const t of r.world.tanks) if (t.kind) t.cool = t.skyIn = t.throwIn = 1e6;
  if (moment === 'play') {
    r.builds = r.tanks!.map((id) => ({ ...TANKS[id], second: 'rocket' }));
    for (const t of r.world.tanks) if (!t.kind) { t.build = r.builds[t.seat]!; t.rocketIn = 5.5; }
  }
  if (moment === 'pick') building(r, people);
  // The region with the longest name
  if (moment === 'card') r.mission = 30;
  if (moment === 'lap' || moment === 'medals') {
    Object.assign(r, { mission: RUN.fixed, phase: 'finale', t: moment === 'lap' ? 0 : FINALE.show + 9 });
    // One has all the medals there are
    r.deeds = r.seats.map((_, i) => ({ far: 19 - i, saved: 15 - i, blasts: 28 - i, lost: 10 + i }));
    beginFinale(r);
  }
  return { mode: 'campaign', run: r };
}
/** Tanks that are built up differently, so that every kind of row is there: nothing of the second weapon yet, both of its ways, what waits for a boss and what is complete */
const BUILT: Parts[] = [
  { tracks: 2, gun: 3, loader: 1, second: 0, hull: 1 }, { tracks: 1, gun: 2, loader: 3, second: 2, hull: 2, way: 'grenades' },
  { tracks: 0, gun: 1, loader: 2, second: 2, hull: 3, way: 'rockets' }, { tracks: 3, gun: 2, loader: 2, second: 1, hull: 2, way: 'grenades' },
];
/** Everybody has a stage to choose, and the third has two of them */
function building(r: Run, people: number): void {
  r.builds = r.tanks!.map((id, i) => built(id, { ...BUILT[i % BUILT.length]! }));
  r.pick = startBuilding(r, r.seats.map((_, i) => i < people));
  r.pick.left = r.pick.left.map((n, i) => (n ? 1 + Number(i === 2) : 0));
  r.pickTime = 99;
}
/** How the page keeps it for these people */
export const kept = (g: Game, ids: readonly string[]): Saved => ({
  version: 1, ...(g.mode === 'battle' ? { battle: g.battle } : { run: g.run }), open: true, match: 'match-of-the-check', told: true, played: ids.slice(),
  owners: Array.from({ length: g.mode === 'battle' ? g.battle.seats.length : g.run.seats.length }, (_, i) => ids[i] ?? ''),
  sides: g.mode === 'battle' ? Object.fromEntries(ids.map((id, i) => [id, g.battle.seats[i]!.crew.team!])) : {},
});
