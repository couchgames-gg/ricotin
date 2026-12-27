/** The line at the top: how the game stands, and for everybody who plays their hits and second weapon. */
import { ENDLESS } from '../core/content';
import { kitOf } from '../core/frame';
import { warning } from '../look/plain';
import { flag, h } from './dom';
import { tickClock } from './pick';
import { marked } from './screens';
import { colorOf, type State } from './state';
import { t } from './texts';

const hud = document.getElementById('hud')!;

/** What a player has as second weapon and whether it is there, empty without a tank */
function second(s: State, seat: number): string {
  const tank = s.frame.tanks.find((x) => x[1] === -1 - seat);
  if (!tank) return '';
  const left = tank[8] ?? 0;
  const says = { mine: () => t.minesLeft(left), rocket: () => (left ? t.guidedReady : t.guidedWaits), straight: () => (left ? t.rocketReady : t.rocketWaits) };
  return says[kitOf(s.frame, seat).second ?? 'mine']();
}

interface Chip { color: string; name: string; kills: number; extra: string; own: boolean }
function chips(s: State): Chip[] {
  const game = s.game;
  const chip = (seat: number, kills: number, extra: string): Chip => ({ color: colorOf(s, seat), name: s.visit ? s.visit.name(s.owners[seat]!) : '', kills, extra, own: !!s.online?.local(s.owners[seat] ?? '') });
  if (game.mode === 'campaign') return game.run.seats.flatMap((x, i) => (s.visit && !s.owners[i] ? [] : [chip(i, x.kills, x.out ? t.out : second(s, i))]));
  return game.battle.seats.flatMap((x, i) => (x.crew.bot ? [] : [chip(i, x.kills, second(s, i))]));
}

let shown = '';
export function drawHud(s: State): void {
  tickClock(s);
  const on = s.screen === 'play' || s.screen === 'pause', f = s.frame, b = f.battle;
  const lives = f.difficulty === 'hardcore' ? null : f.lives === ENDLESS ? '∞' : String(f.lives);
  const numbers: [string, string][] = !on || b ? [] : [[t.mission, String(f.mission)], ...(lives === null ? [] : [[t.lives, lives] as [string, string]]), [t.left, String(f.foes)]];
  const closing = on && b ? warning(f) : 0;
  const note = closing ? t.closing(Math.ceil(closing)) : on && b && b.close > 0 && f.phase === 'play' ? t.closed : '';
  const teams = on && b ? b.teams.map((x) => [x.team, x.wins] as const) : [];
  const players = on ? chips(s) : [];
  const key = JSON.stringify([numbers, teams, note, players, on && b?.round, t.mission]);
  if (key === shown) return;
  shown = key;
  hud.classList.toggle('many', teams.length + players.length > 5);
  hud.replaceChildren(
    ...numbers.map(([text, n]) => h('span', '', text, h('b', '', n))),
    ...(on && b ? [h('span', '', t.round(b.round))] : []),
    ...teams.map(([team, wins]) => h('span', 'team', flag(team), t.teams[team], h('b', '', String(wins)))),
    ...players.map((c) => {
      const chip = marked('span', c.color, c.name ? h('em', '', c.name) : h('span', '', t.kills), h('b', '', String(c.kills)), h('small', c.extra === t.out ? 'out' : '', c.extra));
      chip.classList.toggle('own', c.own);
      return chip;
    }),
    ...(note ? [h('em', 'warning', note)] : []),
  );
}
