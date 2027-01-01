/** Choosing improvements, between the missions of a run and between the rounds of a battle. */
import type { Battle } from './battle';
import { PICK, SMALL, SMALL_MOST, UPGRADES, UPGRADE_IDS, startOf, type Build, type UpgradeId } from './content';
import { next, type Dice } from './rng';
import type { Run } from './run';
import { withShield } from './shield';

/** By seat: what is offered now, how many choices are still to make, what has been taken this time, how many are offered */
export interface Picking { offers: UpgradeId[][]; left: number[]; taken: UpgradeId[][]; size: number[]; /** Campaign: one of two big ones, the other one is gone */ big?: boolean;
  /** By seat, what was before each of its choices, so that the last one can be taken back until it goes on */
  before?: Before[][];
  /** By seat and by what it has taken: what was offered then, so that taking a choice back is no new draw */
  then?: Record<string, UpgradeId[]>[];
  /** Seconds of the phase at which the last choice of all was made. Gone again once somebody takes theirs back. */
  since?: number }
interface Before { build: Build; offers: UpgradeId[]; left: number }

export const raised = (b: Build, id: UpgradeId): Build => UPGRADES[id].up(b) ?? b;
export const open = (b: Build): UpgradeId[] => UPGRADE_IDS.filter((id) => UPGRADES[id].up(b));

const some = (dice: Dice, from: UpgradeId[], count: number): UpgradeId[] => {
  const out: UpgradeId[] = [];
  while (out.length < count && from.length) out.push(...from.splice(Math.floor(next(dice) * from.length), 1));
  return out;
};
export const draw = (dice: Dice, b: Build, count: number): UpgradeId[] => some(dice, open(b), count);

export const buildAt = (game: Run | Battle, seat: number): Build => ('teams' in game ? game.seats[seat]!.build : game.builds?.[seat] ?? startOf(game.tanks?.[seat] ?? 'sherman'));
/** The same as the offers see it */
const offerable = (game: Run | Battle, seat: number): Build => withShield(buildAt(game, seat), game.shield);
const diceOf = (game: Run | Battle): Dice => ('teams' in game ? game : (game.luck ??= { rng: (game.rng ^ 0x5eed) >>> 0 }));
function give(game: Run | Battle, seat: number, build: Build): void {
  if ('teams' in game) { game.seats[seat]!.build = build; return; }
  (game.builds ??= [])[seat] = build;
}

/** count: choices by seat; more: offers on top by seat */
export function startPicking(game: Run | Battle, count: readonly number[], more: readonly number[] = []): Picking {
  const offers = count.map((n, seat) => (n ? draw(diceOf(game), offerable(game, seat), PICK.offers + (more[seat] ?? 0)) : []));
  return { offers, left: count.map((n, seat) => (offers[seat]!.length ? n : 0)), taken: count.map(() => []), size: count.map((_, seat) => PICK.offers + (more[seat] ?? 0)) };
}

/** The offers of the campaign, one choice for everybody who is in it */
const offering = (offers: UpgradeId[][]): Picking => ({ offers, left: offers.map((o) => (o.length ? 1 : 0)), taken: offers.map(() => []), size: offers.map(() => PICK.offers) });
/** Small ones, each at most SMALL_MOST times in a run */
export function startSmall(r: Run, who: readonly boolean[]): Picking {
  return offering(who.map((is, seat) => {
    const b = buildAt(r, seat), had = r.had?.[seat] ?? [];
    return is ? some(diceOf(r), SMALL.filter((id) => UPGRADES[id].up(b) && had.filter((h) => h === id).length < SMALL_MOST), PICK.offers) : [];
  }));
}
/** One of two. A run saved before may have one of them already. */
export const startBig = (r: Run, who: readonly boolean[], two: readonly UpgradeId[]): Picking =>
  ({ ...offering(who.map((is, seat) => (is ? two.filter((id) => UPGRADES[id].up(offerable(r, seat))) : []))), big: true });

/** The choice of a seat: index into its offers. false: there was nothing to choose like that. */
export function pick(game: Run | Battle, seat: number, index: number): boolean {
  const p = game.pick, id = p?.offers[seat]?.[index];
  if (!p || game.phase !== 'pick' || !id || !p.left[seat]) return false;
  ((p.before ??= [])[seat] ??= []).push({ build: { ...buildAt(game, seat) }, offers: p.offers[seat]!.slice(), left: p.left[seat]! });
  give(game, seat, raised(buildAt(game, seat), id));
  p.taken[seat]!.push(id);
  if (!('teams' in game) && !p.big) ((game.had ??= [])[seat] ??= []).push(id);
  p.left[seat]!--;
  const same = ((p.then ??= [])[seat] ??= {}), way = p.taken[seat]!.join();
  p.offers[seat] = p.left[seat] ? (same[way] ??= draw(diceOf(game), offerable(game, seat), p.size[seat]!)).slice() : [];
  if (!p.offers[seat]!.length) p.left[seat] = 0;
  return true;
}

/** Takes the last choice of a seat back: the same offers are there again. false: there is none, or nothing is chosen any more. */
export function unpick(game: Run | Battle, seat: number): boolean {
  const p = game.pick, was = p?.before?.[seat]?.pop();
  if (!p || game.phase !== 'pick' || !was) return false;
  give(game, seat, was.build);
  p.taken[seat]!.pop();
  if (!('teams' in game) && !p.big) game.had?.[seat]?.pop();
  p.offers[seat] = was.offers;
  p.left[seat] = was.left;
  delete p.since;
  return true;
}

/** Whoever is away or slow gets the first of each. true: everybody has chosen, and nobody has taken it back for a moment */
export function picked(game: Run | Battle, t: number, limit: number): boolean {
  const p = game.pick!;
  if (t >= limit) p.left.forEach((_, seat) => { while (pick(game, seat, 0)); });
  if (p.left.some((n) => n)) return false;
  p.since ??= t;
  return t >= limit || t - p.since >= PICK.linger;
}

/** With some sense: what it likes best, with a little chance so that not every bot drives the same */
export function botPick(game: Run | Battle, seat: number, any: boolean): void {
  const p = game.pick!;
  const worth = (id: UpgradeId): number => (any ? 1 : UPGRADES[id].taste) * (0.5 + next(diceOf(game)));
  while (p.left[seat]) {
    // Easy bots have no idea how to steer
    const scores = p.offers[seat]!.map((id) => (any && id === 'rocket' ? -1 : worth(id)));
    pick(game, seat, scores.indexOf(Math.max(...scores)));
  }
}
