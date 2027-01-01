/**
 * A run of the campaign or a battle, seen as one thing by the page: seats, time, what is to be drawn, and who sits where in a
 * battle when people come and go. No DOM in here.
 */
import { BATTLE_LIMITS, stepBattle, type Battle } from '../core/battle';
import { BOT_LEVELS, TANKS, TICK, type Coat } from '../core/content';
import { TEAM_MOST } from '../core/arenas';
import { takeBattleFrame, takeFrame, type Frame } from '../core/frame';
import type { TankId, TeamId } from '../core/roster';
import { isOver as runOver, stepRun, type Run } from '../core/run';
import { botPick } from '../core/upgrades';
import { still, type Input, type World } from '../core/world';

export type Mode = 'campaign' | 'battle';
export type Game = { mode: 'campaign'; run: Run } | { mode: 'battle'; battle: Battle };

export const campaign = (run: Run): Game => ({ mode: 'campaign', run });
export const fight = (battle: Battle): Game => ({ mode: 'battle', battle });
const core = (g: Game): Run | Battle => (g.mode === 'campaign' ? g.run : g.battle);
export const frameOf = (g: Game): Frame => (g.mode === 'campaign' ? takeFrame(g.run) : takeBattleFrame(g.battle));
export const step = (g: Game): void => (g.mode === 'campaign' ? stepRun(g.run) : stepBattle(g.battle));
export const isOver = (g: Game): boolean => (g.mode === 'campaign' ? runOver(g.run) : g.battle.phase === 'won');
/** Nobody steers: it is over, or the end of the campaign is shown */
export const rests = (g: Game): boolean => isOver(g) || (g.mode === 'campaign' && g.run.phase === 'finale');
export const worldOf = (g: Game): World => core(g).world;
export const seatCount = (g: Game): number => core(g).seats.length;
export const inputOf = (g: Game, seat: number): Input | undefined => core(g).seats[seat]?.input;
export const pickingOf = (g: Game) => (core(g).phase === 'pick' ? core(g).pick : undefined);
export const coreOf = core;

/** In a battle: a bot steers this seat from now on, or a person again */
export function steerByBot(b: Battle, seat: number, bot: boolean): void {
  const s = b.seats[seat];
  if (!s || s.crew.bot === bot) return;
  s.crew.bot = bot;
  s.input = still();
  s.press = 0;
  if (bot && b.phase === 'pick' && b.pick) botPick(b, seat, s.level === BOT_LEVELS[0]);
}

/** The last step before the next round is set up */
export const betweenRounds = (b: Battle): boolean => (b.phase === 'clear' || b.phase === 'down') && !b.winner;

/**
 * Somebody of a visit comes into a running battle: they take over a bot, or get a seat of their own on the smallest team.
 * Only between two rounds, so that the next one has a tank for them. Returns their seat, -1 if there is no room.
 */
export function joinBattle(b: Battle, tank: TankId, coat: Coat | null = null): number {
  const people = (team: TeamId): number => b.seats.filter((s) => s.crew.team === team && !s.crew.bot).length;
  const bots = b.seats.map((s, i) => ({ s, i })).filter(({ s }) => s.crew.bot);
  const bot = bots.sort((a, z) => people(a.s.crew.team!) - people(z.s.crew.team!))[0];
  if (bot) {
    bot.s.crew = { ...bot.s.crew, bot: false, tank, ...(coat && { coat }) };
    bot.s.build = { ...TANKS[tank] };
    bot.s.kills = 0;
    return bot.i;
  }
  const size = (team: TeamId): number => b.seats.filter((s) => s.crew.team === team).length;
  const team = [...b.teams].sort((a, z) => size(a) - size(z))[0]!;
  if (b.seats.length >= BATTLE_LIMITS.seats[1] || size(team) >= TEAM_MOST) return -1;
  b.seats.push({ crew: { tank, team, bot: false, ...(coat && { coat }) }, level: 'normal', build: { ...TANKS[tank] }, kills: 0, now: 0, input: still(), press: 0 });
  return b.seats.length - 1;
}
/** joinBattle() counts at this step: the next call of step() starts choosing or sets up the next round */
export const roundEnds = (b: Battle, end: number): boolean => betweenRounds(b) && b.t + TICK * 1.5 >= end;
