/** Choosing improvements, between the missions of a run and between the rounds of a battle. */
import type { Battle } from './battle';
import { PICK, TANKS, UPGRADES, UPGRADE_IDS, WEAPONS, type Build, type UpgradeId } from './content';
import { next, type Dice } from './rng';
import type { Run } from './run';

/** By seat: what is offered now, how many choices are still to make, what has been taken this time, how many are offered */
export interface Picking { offers: UpgradeId[][]; left: number[]; taken: UpgradeId[][]; size: number[] }

export const raised = (b: Build, id: UpgradeId): Build => UPGRADES[id].up(b) ?? b;
export const open = (b: Build): UpgradeId[] => UPGRADE_IDS.filter((id) => UPGRADES[id].up(b));

export function draw(dice: Dice, b: Build, count: number): UpgradeId[] {
  const from = open(b), out: UpgradeId[] = [];
  while (out.length < count && from.length) out.push(...from.splice(Math.floor(next(dice) * from.length), 1));
  return out;
}

export const buildAt = (game: Run | Battle, seat: number): Build => ('teams' in game ? game.seats[seat]!.build : game.builds?.[seat] ?? TANKS[game.tanks?.[seat] ?? 'sherman']);
const diceOf = (game: Run | Battle): Dice => ('teams' in game ? game : (game.luck ??= { rng: (game.rng ^ 0x5eed) >>> 0 }));
function give(game: Run | Battle, seat: number, build: Build): void {
  if ('teams' in game) { game.seats[seat]!.build = build; return; }
  (game.builds ??= [])[seat] = build;
}

/** count: choices by seat; more: offers on top by seat */
export function startPicking(game: Run | Battle, count: readonly number[], more: readonly number[] = []): Picking {
  const offers = count.map((n, seat) => (n ? draw(diceOf(game), buildAt(game, seat), PICK.offers + (more[seat] ?? 0)) : []));
  return { offers, left: count.map((n, seat) => (offers[seat]!.length ? n : 0)), taken: count.map(() => []), size: count.map((_, seat) => PICK.offers + (more[seat] ?? 0)) };
}

/** The choice of a seat: index into its offers. false: there was nothing to choose like that. */
export function pick(game: Run | Battle, seat: number, index: number): boolean {
  const p = game.pick, id = p?.offers[seat]?.[index];
  if (!p || game.phase !== 'pick' || !id || !p.left[seat]) return false;
  give(game, seat, raised(buildAt(game, seat), id));
  p.taken[seat]!.push(id);
  p.left[seat]!--;
  p.offers[seat] = p.left[seat] ? draw(diceOf(game), buildAt(game, seat), p.size[seat]!) : [];
  if (!p.offers[seat]!.length) p.left[seat] = 0;
  return true;
}

/** Whoever is away or slow gets the first of each. true: everybody has chosen and it has been seen */
export function picked(game: Run | Battle, t: number, limit: number): boolean {
  const p = game.pick!;
  if (t >= limit) p.left.forEach((_, seat) => { while (pick(game, seat, 0)); });
  return p.left.every((n) => !n) && t >= Math.min(PICK.linger, limit);
}

/** With some sense: what it likes best, with a little chance so that not every bot drives the same */
export function botPick(game: Run | Battle, seat: number, any: boolean): void {
  const p = game.pick!;
  const worth = (id: UpgradeId): number => (any ? 1 : UPGRADES[id].taste) * (0.5 + next(diceOf(game)));
  while (p.left[seat]) {
    // Whoever has a rocket gains little by taking the other one
    const armed = buildAt(game, seat).second !== 'mine';
    // Easy bots have no idea how to steer
    const scores = p.offers[seat]!.map((id) => {
      if (any && id === 'rocket') return -1;
      return armed && WEAPONS.includes(id) ? 0.2 : worth(id);
    });
    pick(game, seat, scores.indexOf(Math.max(...scores)));
  }
}
