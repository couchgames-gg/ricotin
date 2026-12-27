/** Battles between bots of any kind, the ones of the game and the yardstick, and what happens in them. */
import { closed, createBattle, stepBattle, type Battle } from '../core/battle';
import { TICK, TANKS, type BotLevel } from '../core/content';
import { flow } from '../core/map';
import { TEAM_IDS, type TankId } from '../core/roster';
import { buildOf, rocketOf, sideOf } from '../core/world';
import { OLD, oldInput, type OldLevel } from './old-bot';

/** A level of the game, or one of old with old- in front */
export type Driver = BotLevel | `old-${OldLevel}`;
export interface Entry { driver: Driver; team: number; tank?: TankId }
const oldOf = (d: Driver): OldLevel | null => (d === 'person' ? 'person' : d.startsWith('old-') ? (d.slice(4) as OldLevel) : null);

export interface Tally { rounds: number; draws: number; seconds: number; won: number[]; deaths: number; own: number; stuck: number; shots: number; tankSeconds: number; ms: number; worst: number; steps: number; causes: Record<string, number> }

export function fight(entries: readonly Entry[], rounds: number, seed = 1, options: { map?: number } = {}): Tally {
  const teams = [...new Set(entries.map((e) => e.team))];
  const seats = entries.map((e) => ({ tank: e.tank ?? 'sherman', team: TEAM_IDS[e.team]!, bot: !oldOf(e.driver), level: (oldOf(e.driver) ? 'normal' : e.driver) as BotLevel }));
  const out: Tally = { rounds: 0, draws: 0, seconds: 0, won: teams.map(() => 0), deaths: 0, own: 0, stuck: 0, shots: 0, tankSeconds: 0, ms: 0, worst: 0, steps: 0, causes: {} };
  const fresh = (): Battle => createBattle(seed + out.rounds * 7919, { seats, wins: 1e9, reward: 'none', ...options });
  let b = fresh(), ways: number[][] = [];
  const spots: { x: number; y: number; t: number }[] = [];
  while (out.rounds < rounds) {
    const was = b.phase;
    if (was !== 'play') {
      // Skips the cards and pauses
      b.t = Math.max(b.t, 99);
      stepBattle(b);
      spots.length = 0; ways = [];
      b.events = [];
      continue;
    }
    const w = b.world;
    if (!ways.length || Math.round(w.time / TICK) % 20 === 0) ways = teams.map((_, side) => flow(w.grid, w.tanks.filter((t) => t.alive && sideOf(t) !== side)));
    entries.forEach((e, i) => {
      const old = oldOf(e.driver), t = w.tanks[i]!;
      if (old && t.alive) b.seats[i]!.input = oldInput(w, t, old, ways[sideOf(t)]!, b.middle, closed(b));
    });
    const up = w.tanks.filter((t) => t.alive), kills = b.seats.reduce((a, s) => a + s.kills, 0), close = closed(b);
    const flying = w.shells.map((s) => ({ ...s }));
    const from = performance.now();
    stepBattle(b);
    const ms = performance.now() - from;
    out.ms += ms; out.worst = Math.max(out.worst, ms); out.steps++;
    for (const [name, , , id] of b.events) {
      if (name !== 'shot' && name !== 'rocket') continue;
      out.shots++;
      const i = id - 100, old = oldOf(entries[i]!.driver), t = w.tanks[i]!;
      if (old) { t.cool += OLD[old].rest * Math.min(1, buildOf(t).cooldown / TANKS[b.seats[i]!.crew.tank].cooldown); b.seats[i]!.press = 0; }
      if (spots[i]) spots[i] = { x: t.x, y: t.y, t: w.time };
    }
    b.events = [];
    const died = up.filter((t) => !t.alive);
    out.deaths += died.length;
    const shut = died.filter((t) => close > 0 && Math.min(t.x, 22 - t.x, t.y, 15 - t.y) < close).length;
    const own = Math.max(0, died.length - shut - (b.seats.reduce((a, s) => a + s.kills, 0) - kills));
    out.own += own;
    for (const t of died.slice(0, own)) {
      const blast = w.blasts.find((o) => Math.hypot(o.x - t.x, o.y - t.y) < (o.reach ?? 2.1) + 0.3);
      const shell = flying.find((s) => Math.hypot(s.x - t.x, s.y - t.y) < 0.9 && !w.shells.some((o) => o.id === s.id));
      const by = blast?.owner ?? shell?.owner, what = blast ? (blast.reach === 0.8 ? 'rocket' : 'mine') : 'shell';
      const key = `${by === t.id ? 'self' : 'friend'} ${what}`;
      out.causes[key] = (out.causes[key] ?? 0) + 1;
    }
    w.tanks.forEach((t, i) => {
      if (!t.alive) return;
      out.tankSeconds += TICK;
      const at = (spots[i] ??= { x: t.x, y: t.y, t: w.time });
      if (Math.hypot(t.x - at.x, t.y - at.y) > 0.3 || rocketOf(w, t.id)) { spots[i] = { x: t.x, y: t.y, t: w.time }; return; }
      if (w.time - at.t < 3) return;
      out.stuck++;
      spots[i] = { x: t.x, y: t.y, t: w.time };
    });
    if ((b.phase as string) === 'play') continue;
    out.rounds++;
    out.seconds += w.time;
    if (b.taker === null) out.draws++;
    else out.won[teams.indexOf(TEAM_IDS.indexOf(b.taker))]!++;
    if (out.rounds % 4 === 0) b = fresh();
  }
  return out;
}

/** Share of the decided rounds of a duel that the first wins */
export function duel(a: Driver, c: Driver, rounds: number, seed = 1, tanks: [TankId, TankId] = ['sherman', 'sherman']): Tally & { share: number } {
  const t = fight([{ driver: a, team: 0, tank: tanks[0] }, { driver: c, team: 1, tank: tanks[1] }], rounds, seed);
  return { ...t, share: t.won[0]! / Math.max(1, t.won[0]! + t.won[1]!) };
}
