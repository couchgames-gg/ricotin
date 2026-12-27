/**
 * What an online game is made of on the page, without any DOM. The game itself runs on the server: the screens and the line at
 * the top get a stand-in for it that only says what they show.
 */
import type { Battle } from '../core/battle';
import type { Run } from '../core/run';
import type { Slow } from '../net/snapshot';
import type { Game } from './game';

/** Where a page that was opened on its own begins a round for others: the lobby, with this game open */
export const PLAY_WITH_OTHERS = 'https://couchgames.maxkroner.de/#play=ricotin';

/** Not in a visit, and not in any frame: there the way out is not ours to take */
export const offersOthers = (framed: boolean, visit: boolean): boolean => !framed && !visit;

export function standIn(s: Slow): Game {
  const kills = (seat: number): number => s.kills?.[seat] ?? 0;
  const world = { tanks: [] };
  const b = s.battle;
  if (!b) {
    const seats = (s.crew ?? []).map((_, i) => ({ kills: kills(i), active: true, out: !!s.out?.includes(i) }));
    const run = { phase: s.phase, mission: s.mission, difficulty: s.difficulty, seats, builds: s.builds, tanks: s.crew?.map((c) => c.tank), pick: s.pick, world };
    return { mode: 'campaign', run: run as unknown as Run };
  }
  const battle = {
    phase: s.phase, round: b.round, winner: b.winner, teams: b.teams.map((x) => x.team), wins: b.teams.map((x) => x.wins), pick: s.pick, world,
    seats: (s.crew ?? []).map((crew, i) => ({ crew, kills: kills(i), build: s.builds[i] })),
  };
  return { mode: 'battle', battle: battle as unknown as Battle };
}
