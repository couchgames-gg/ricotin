/** Which tanks and teams there are. Only ids and rules in here: the models are in look/, the names in the text files. */
import type { KindId } from './content';

/** Real tanks of the 1940s. Anybody can drive any of them for any team. */
export const TANK_IDS = ['sherman', 't34', 'tiger', 'panzer3', 'panzer4', 'panther', 'churchill', 'cromwell', 'kv1'] as const;
export type TankId = (typeof TANK_IDS)[number];

/** Every kind of enemy has a tank of its own, so that it is known by its outline */
export const TANK_OF: Record<KindId, TankId> = {
  tack: 'panzer3', crank: 'panzer4', crumb: 'cromwell', needle: 'panther', trio: 'sherman', prism: 'tiger', hornet: 't34', moth: 'churchill', stag: 'kv1',
};

/** Teams carry the plain civil flag of a country and nothing else: no emblem of any army, party or regime, on no tank. */
export const TEAM_IDS = ['germany', 'usa', 'britain', 'france', 'poland', 'canada'] as const;
export type TeamId = (typeof TEAM_IDS)[number];

/** Who sits on a seat, for drawing. Bots of a battle have seats like people. team: null in the campaign, where all play together. */
export interface Crew { tank: TankId; team: TeamId | null; bot: boolean }
