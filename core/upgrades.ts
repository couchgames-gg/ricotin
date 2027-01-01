/** Choosing improvements, between the missions of a run and between the rounds of a battle. */
import type { Battle } from './battle';
import { BUILDING, PICK, STEPS, TASTE, UPGRADES, UPGRADE_IDS, built, choicesBy, firstParts, further, isStep, partOf, shutBy, stagesOf, startOf, type Build, type ChoiceId, type Parts, type StepId, type UpgradeId } from './content';
import type { TankId } from './roster';
import { next, type Dice } from './rng';
import type { Run } from './run';
import { withShield } from './shield';

/** By seat: what is offered now, how many choices are still to make, what has been taken this time, how many are offered */
export interface Picking { offers: ChoiceId[][]; left: number[]; taken: ChoiceId[][]; size: number[];
  /** By seat, what was before each of its choices, so that the last one can be taken back until it goes on */
  before?: Before[][];
  /** By seat and by what it has taken: what was offered then, so that taking a choice back is no new draw. Battles only, the campaign offers everything. */
  then?: Record<string, ChoiceId[]>[];
  /** Seconds of the phase at which the last choice of all was made. Gone again once somebody takes theirs back. */
  since?: number }
interface Before { build: Build; offers: ChoiceId[]; left: number }

export const raised = (b: Build, id: UpgradeId): Build => UPGRADES[id].up(b) ?? b;
export const open = (b: Build): UpgradeId[] => UPGRADE_IDS.filter((id) => UPGRADES[id].up(b));

const some = (dice: Dice, from: UpgradeId[], count: number): UpgradeId[] => {
  const out: UpgradeId[] = [];
  while (out.length < count && from.length) out.push(...from.splice(Math.floor(next(dice) * from.length), 1));
  return out;
};
export const draw = (dice: Dice, b: Build, count: number): UpgradeId[] => some(dice, open(b), count);

/** What can go up next about a tank of the campaign after this mission */
export const stepsOf = (parts: Parts, mission: number): StepId[] => STEPS.filter((id) => !shutBy(parts, id, mission));

export const buildAt = (game: Run | Battle, seat: number): Build => ('teams' in game ? game.seats[seat]!.build : game.builds?.[seat] ?? startOf(game.tanks?.[seat] ?? 'sherman'));
/** The same as the offers see it */
const offerable = (game: Run | Battle, seat: number): Build => withShield(buildAt(game, seat), game.shield);
const tankAt = (r: Run, seat: number): TankId => r.tanks?.[seat] ?? 'sherman';
export const partsAt = (r: Run, seat: number): Parts => buildAt(r, seat).parts ?? firstParts(tankAt(r, seat));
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

/** In the campaign: one stage for everybody who is in it. Whoever came later, or has had nothing to choose for another reason, catches up with the others. */
export function startBuilding(r: Run, who: readonly boolean[]): Picking {
  const offers = who.map((is, seat): ChoiceId[] => (is ? stepsOf(partsAt(r, seat), r.mission) : []));
  const behind = (seat: number): number => choicesBy(r.mission) - stagesOf(partsAt(r, seat), tankAt(r, seat));
  return { offers, left: offers.map((o, seat) => (o.length ? Math.max(1, behind(seat)) : 0)), taken: offers.map(() => []), size: offers.map((o) => o.length) };
}
/** Seconds for it: longer if somebody has more than one choice */
export const buildingTime = (p: Picking): number => BUILDING.time + BUILDING.more * (Math.max(1, ...p.left.map((n, seat) => n + p.taken[seat]!.length)) - 1);

const isRun = (game: Run | Battle): game is Run => !('teams' in game);
function choose(game: Run | Battle, seat: number, id: ChoiceId): void {
  if (!isStep(id)) { give(game, seat, raised(buildAt(game, seat), id)); return; }
  if (isRun(game)) give(game, seat, built(tankAt(game, seat), further(partsAt(game, seat), id)));
}
/** What is offered after a choice. The same way always leads to the same offers. */
function following(game: Run | Battle, p: Picking, seat: number): ChoiceId[] {
  if (isRun(game)) return stepsOf(partsAt(game, seat), game.mission);
  const same = ((p.then ??= [])[seat] ??= {}), way = p.taken[seat]!.join();
  return (same[way] ??= draw(diceOf(game), offerable(game, seat), p.size[seat]!)).slice();
}

/** The choice of a seat: index into its offers. false: there was nothing to choose like that. */
export function pick(game: Run | Battle, seat: number, index: number): boolean {
  const p = game.pick, id = p?.offers[seat]?.[index];
  if (!p || game.phase !== 'pick' || !id || !p.left[seat]) return false;
  ((p.before ??= [])[seat] ??= []).push({ build: { ...buildAt(game, seat) }, offers: p.offers[seat]!.slice(), left: p.left[seat]! });
  choose(game, seat, id);
  p.taken[seat]!.push(id);
  p.left[seat]!--;
  p.offers[seat] = p.left[seat] ? following(game, p, seat) : [];
  if (!p.offers[seat]!.length) p.left[seat] = 0;
  return true;
}

/** Takes the last choice of a seat back: the same offers are there again. false: there is none, or nothing is chosen any more. */
export function unpick(game: Run | Battle, seat: number): boolean {
  const p = game.pick, was = p?.before?.[seat]?.pop();
  if (!p || game.phase !== 'pick' || !was) return false;
  give(game, seat, was.build);
  p.taken[seat]!.pop();
  p.offers[seat] = was.offers;
  p.left[seat] = was.left;
  delete p.since;
  return true;
}

/** What is worth having next for somebody who does not want anything in particular: what is least far, and of those the most useful. The index into the offers. */
export function sensible(r: Run, seat: number): number {
  const parts = partsAt(r, seat), offers = r.pick!.offers[seat] as StepId[], worth = (id: StepId): number => TASTE[id] - parts[partOf(id)] * 10;
  return offers.reduce((best, id, i) => (worth(id) > worth(offers[best]!) ? i : best), 0);
}
/** For whoever is away or slow: in a battle the first of each, in the campaign something sensible. true: everybody has chosen, and nobody has taken it back for a moment */
export function picked(game: Run | Battle, t: number, limit: number): boolean {
  const p = game.pick!;
  if (t >= limit) p.left.forEach((_, seat) => { while (p.left[seat] && pick(game, seat, isRun(game) ? sensible(game, seat) : 0)); });
  if (p.left.some((n) => n)) return false;
  p.since ??= t;
  return t >= limit || t - p.since >= PICK.linger;
}

/** With some sense: what it likes best, with a little chance so that not every bot drives the same */
export function botPick(game: Run | Battle, seat: number, any: boolean): void {
  const p = game.pick!, parts = isRun(game) ? () => partsAt(game, seat) : null;
  const taste = (id: ChoiceId): number => (isStep(id) ? TASTE[id] * (1.6 - 0.4 * parts!()[partOf(id)]) : UPGRADES[id].taste);
  const worth = (id: ChoiceId): number => (any && !parts ? 1 : taste(id)) * (0.5 + next(diceOf(game)));
  while (p.left[seat]) {
    // Easy bots have no idea how to steer
    const scores = p.offers[seat]!.map((id) => (any && id === 'rocket' ? -1 : worth(id)));
    pick(game, seat, scores.indexOf(Math.max(...scores)));
  }
}
