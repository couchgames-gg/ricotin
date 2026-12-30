/** How the recorded games begin */
import { ARENAS } from '../../core/arenas';
import { createBattle } from '../../core/battle';
import { TANKS, type BotLevel, type Build } from '../../core/content';
import type { TankId, TeamId } from '../../core/roster';
import { createRun } from '../../core/run';
import { campaign, fight, type Game } from '../../app/game';

/** One seat, "tiger germany": its tank and its team. The people have the first seats. */
export interface Setup {
  mode: 'campaign' | 'battle' | 'online';
  people: number;
  seats: string[];
  /** Battles: name of the map */
  map?: string;
  level?: BotLevel;
  /** Battles: what seats have been improved to */
  builds?: Record<number, Partial<Build>>;
  /** Battles: the first round is so many seconds old when it begins. The field closes in after 60, and by then most rounds are over. */
  clock?: number;
  /** Campaign: the first one */
  mission?: number;
  /** So many steps are over when it begins. Nobody looks at them, that is much quicker. */
  skip?: number;
}

export function freshGame(seed: number, { mode, people, seats, map, level, builds, clock, mission }: Setup): Game {
  const all = seats.map((s) => s.split(' ') as [TankId, TeamId]);
  if (mode === 'campaign') return campaign(createRun(seed, people, 100, mission, all.map(([tank]) => tank), { difficulty: 'easy' }));
  const battle = createBattle(seed, {
    seats: all.map(([tank, team], i) => ({ tank, team, bot: i >= people, level, build: { ...TANKS[tank], ...builds?.[i] } })),
    map: ARENAS.findIndex((a) => a.name === map), wins: 7,
  });
  if (clock !== undefined) Object.assign(battle, { phase: 'play', t: clock });
  return fight(battle);
}
