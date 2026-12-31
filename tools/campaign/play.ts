/** Plays the campaign with the stand-in players of core/demo.ts, for tools/campaign.mjs */
import { BODY, MINE, TICK, type Difficulty } from '../../core/content';
import { AVERAGE, STICK, demo, type Hands } from '../../core/demo';
import { createRun, isOver, stepRun, type Run } from '../../core/run';
import { botPick } from '../../core/upgrades';
import { NOBODY } from '../../core/world';

const HANDS: Record<string, Hands> = { stick: STICK, average: AVERAGE };

export interface Try { mission: number; won: boolean; late: boolean; seconds: number; /** What the players were destroyed by */ by: Record<string, number>; boss: number }
export interface Played { tries: Try[]; /** The mission at which the run ended */ end: number; lives: number }
const LIMIT = 150;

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

/** only: one mission with one try, otherwise a run until it is over or past the last one. hands: stick if missing */
export function play(seed: number, players: number, first: number, last: number, only: boolean, difficulty: Difficulty, hands = 'stick'): Played {
  const grip = HANDS[hands] ?? STICK;
  const r = createRun(seed * 7919 + first, players, 100, first, undefined, { difficulty }), tries: Try[] = [];
  let now: Try | null = null, end = first;
  while (!isOver(r)) {
    if (r.phase === 'play') {
      now ??= { mission: r.mission, won: false, late: false, seconds: 0, by: {}, boss: 0 };
      for (let s = 0; s < players; s++) demo(r, s, grip);
      now.seconds += TICK;
    }
    if (r.phase === 'pick') r.seats.forEach((_, s) => botPick(r, s, true));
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
    if (only || (now.won && r.mission >= last)) break;
    // Nobody gets on any more: the try counts as lost
    if (now.late) { for (const t of r.world.tanks) if (t.seat >= 0) t.alive = false; stepRun(r); r.events = []; }
    now = null;
  }
  return { tries, end: isOver(r) ? end : end + 1, lives: r.lives };
}
