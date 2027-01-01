/**
 * What is chosen before a game, for both modes: difficulty, tanks, teams, bots and the rules of a battle. Plain JSON, so it is
 * remembered. No DOM in here.
 */
import { ARENAS, TEAM_MOST } from '../core/arenas';
import { BATTLE_LIMITS, createBattle, deckOf, type Battle } from '../core/battle';
import { BOT_LEVELS, COATS, DIFFICULTIES, type BotLevel, type Coat, type Difficulty } from '../core/content';
import { TANK_IDS, TEAM_IDS, type TankId, type TeamId } from '../core/roster';
import { SHIELD_WAYS, type NewWay, type ShieldWay } from '../core/shield';
import { createRun, type Run } from '../core/run';

export const CAMPAIGN_SEATS = 4, BATTLE_SEATS = BATTLE_LIMITS.seats[1];
/** The campaign is balanced for four, and its maps have room for four */
export const seatsOf = (mode: 'campaign' | 'battle'): number => (mode === 'campaign' ? CAMPAIGN_SEATS : BATTLE_SEATS);
export const WINS = [3, 5, 7] as const;
export type Choice = TankId | 'random';
export const CHOICES: readonly Choice[] = ['random', ...TANK_IDS];
export interface BotSetup { tank: Choice; team: TeamId; level: BotLevel }
export interface Setup {
  difficulty: Difficulty;
  /** By seat, for people */
  tanks: TankId[];
  battleTanks: TankId[];
  teams: TeamId[];
  /** By seat, for both modes: what the tank is coated in, null for its own paint */
  coats?: (Coat | null)[];
  /** Whose those are, by seat: the person in a visit, otherwise the device. See follow(). */
  who?: string[];
  /** null: as many as make the sides even */
  bots: BotSetup[] | null;
  wins: number;
  /** Index into ARENAS for every round, -1: every round another one */
  map: number;
  friendly: boolean;
  /** For both modes, see core/shield.ts */
  shield: ShieldWay;
}

export const fresh = (): Setup => ({ difficulty: 'medium', tanks: [], battleTanks: [], teams: [], bots: null, wins: 3, map: -1, friendly: true, shield: 'front' });

const one = <T>(v: unknown, of: readonly T[], otherwise: T): T => (of.includes(v as T) ? (v as T) : otherwise);
/** Whatever was stored, nothing in it that the game does not know comes through */
export function restore(v: unknown): Setup {
  const s = (v && typeof v === 'object' ? v : {}) as Partial<Record<keyof Setup, unknown>>, base = fresh();
  const list = <T>(x: unknown, of: readonly T[]): T[] => (Array.isArray(x) ? x.slice(0, BATTLE_SEATS).map((e) => one(e, of, of[0]!)) : []);
  const bots = Array.isArray(s.bots) ? (s.bots as Partial<BotSetup>[]).slice(0, BATTLE_SEATS).map((b): BotSetup => ({
    tank: one(b?.tank, CHOICES, 'random'), team: one(b?.team, TEAM_IDS, 'usa'), level: one(b?.level, BOT_LEVELS, 'normal'),
  })) : null;
  return {
    difficulty: one(s.difficulty, Object.keys(DIFFICULTIES) as Difficulty[], 'medium'),
    tanks: list(s.tanks, TANK_IDS), battleTanks: list(s.battleTanks, TANK_IDS), teams: list(s.teams, TEAM_IDS), bots,
    ...(Array.isArray(s.coats) && { coats: s.coats.slice(0, BATTLE_SEATS).map((c): Coat | null => one<Coat | null>(c, COATS, null)) }),
    ...(Array.isArray(s.who) && { who: s.who.slice(0, BATTLE_SEATS).map((id) => (typeof id === 'string' && /^[\w-]{1,40}$/.test(id) ? id : '')) }),
    wins: one(s.wins, WINS, base.wins),
    map: Number.isInteger(s.map) && ARENAS[s.map as number] ? (s.map as number) : -1,
    friendly: s.friendly !== false,
    shield: one(s.shield, SHIELD_WAYS, 'front'),
  };
}

export const tankOf = (s: Setup, mode: 'campaign' | 'battle', seat: number): TankId => (mode === 'campaign' ? s.tanks : s.battleTanks)[seat] ?? 'sherman';
export const coatOf = (s: Setup, seat: number): Coat | null => s.coats?.[seat] ?? null;
/** People go to the two first teams in turns */
export const teamOf = (s: Setup, seat: number): TeamId => s.teams[seat] ?? TEAM_IDS[seat % 2]!;

/**
 * Tanks and teams belong to people and not to places: once somebody has left, or the order is another one, everybody still has
 * theirs. Somebody new gets what nobody has chosen. A list of people who are all unknown is another evening, by place as it was.
 */
export function follow(s: Setup, ids: readonly string[]): Setup {
  const who = s.who ?? [];
  if (who.length === ids.length && who.every((id, i) => id === ids[i])) return s;
  if (!ids.some((id) => id && who.includes(id))) return { ...s, who: ids.slice() };
  const sorted = <T>(list: readonly T[], of: (i: number) => T, otherwise: (i: number) => T): T[] => Array.from({ length: Math.max(ids.length, list.length) }, (_, i) => {
    const from = ids[i] ? who.indexOf(ids[i]!) : -1;
    if (from >= 0) return of(from);
    return i >= who.length ? of(i) : otherwise(i);
  });
  const tank = (): TankId => 'sherman';
  return {
    ...s, who: ids.slice(), tanks: sorted(s.tanks, (i) => tankOf(s, 'campaign', i), tank), battleTanks: sorted(s.battleTanks, (i) => tankOf(s, 'battle', i), tank),
    teams: sorted(s.teams, (i) => teamOf(s, i), (i) => TEAM_IDS[i % 2]!),
    ...(s.coats && { coats: sorted(s.coats, (i) => coatOf(s, i), () => null) }),
  };
}

/** The team with the fewest among these, germany before usa before the rest */
function smallest(teams: readonly TeamId[]): TeamId {
  const count = (t: TeamId): number => teams.filter((x) => x === t).length;
  return count('germany') < count('usa') ? 'germany' : 'usa';
}

/** The bots of a battle for so many people */
export function botsOf(s: Setup, people: number): BotSetup[] {
  if (s.bots) return s.bots.slice(0, BATTLE_SEATS - people);
  const teams = Array.from({ length: people }, (_, i) => teamOf(s, i)), out: BotSetup[] = [];
  // One person gets one bot. More people get bots until both sides are even.
  const count = (t: TeamId): number => teams.filter((x) => x === t).length;
  const short = (): boolean => (people < 2 ? out.length < 1 : new Set(teams).size < 2 || (new Set(teams).size === 2 && count('germany') !== count('usa') && count('germany') + count('usa') === teams.length));
  while (short() && teams.length < BATTLE_SEATS) {
    const team = smallest(teams);
    teams.push(team);
    out.push({ tank: 'random', team, level: 'normal' });
  }
  return out;
}

const shieldOf = ({ shield }: Setup): { shield?: NewWay } => (shield === 'front' ? {} : { shield });

/** Why a battle cannot start, null if it can */
export function problem(s: Setup, people: number): 'teams' | 'seats' | 'large' | null {
  const teams = [...Array.from({ length: people }, (_, i) => teamOf(s, i)), ...botsOf(s, people).map((b) => b.team)];
  if (teams.length < BATTLE_LIMITS.seats[0]) return 'seats';
  const different = new Set(teams);
  if (different.size < BATTLE_LIMITS.teams[0] || different.size > BATTLE_LIMITS.teams[1]) return 'teams';
  return [...different].some((t) => teams.filter((x) => x === t).length > TEAM_MOST) ? 'large' : null;
}

export function toRun(seed: number, people: number, s: Setup, first = 1): Run {
  const tanks = Array.from({ length: people }, (_, i) => tankOf(s, 'campaign', i));
  return createRun(seed, people, 100, first, tanks, { difficulty: s.difficulty, ...shieldOf(s), ...(s.coats?.some(Boolean) && { coats: Array.from({ length: people }, (_, i) => coatOf(s, i)) }) });
}

/** The people have the first seats, the bots follow. roll: a number from 0 to 1, for tanks by chance. deck: what the battle before has left of the maps. */
export function toBattle(seed: number, people: number, s: Setup, roll: () => number = Math.random, deck?: unknown): Battle {
  return createBattle(seed, {
    seats: [
      ...Array.from({ length: people }, (_, i) => ({ tank: tankOf(s, 'battle', i), team: teamOf(s, i), bot: false, ...(coatOf(s, i) && { coat: coatOf(s, i)! }) })),
      ...botsOf(s, people).map((b) => ({ tank: b.tank === 'random' ? TANK_IDS[Math.floor(roll() * TANK_IDS.length)]! : b.tank, team: b.team, bot: true, level: b.level })),
    ],
    wins: s.wins, friendly: s.friendly, ...(s.map >= 0 ? { map: s.map } : { deck: deckOf(deck) }), ...shieldOf(s),
  });
}
