/** The line at the top: how the game stands, and for everybody who plays their hits and second weapon. */
import { ENDLESS } from '../core/content';
import { kitOf, loadedOf } from '../core/frame';
import { MISSILE, UPRIGHT, warning } from '../look/plain';
import { TEAM_IDS } from '../core/roster';
import { isOver } from './game';
import { compact } from './layer';
import { flag, h, number } from './dom';
import { measureAgain } from './picture';
import { tickClock } from './pick';
import { marked } from './screens';
import { colorOf, type State } from './state';
import { names, t } from './texts';
import { watching } from './visit';

const hud = document.getElementById('hud')!, row = document.getElementById('crew')!, watch = document.getElementById('watch')!;
/** From so many people on they have a row of their own at the bottom: the line at the top is too short for their names */
const CROWD = 5;

/** A rocket in the line at the top: its sign, how it is, and how far it has loaded */
interface Rocket { sign: 'rocket' | 'straight'; state: 'ready' | 'wait' | 'fly'; loaded: number }
/** What a player has as second weapon: the words about it and, for a rocket, the rest. Empty without a tank. */
function second(s: State, seat: number): { extra: string; rocket?: Rocket } {
  const tank = s.frame.tanks.find((x) => x[1] === -1 - seat);
  if (!tank) return { extra: '' };
  const kit = kitOf(s.frame, seat), sign = kit.second ?? 'mine';
  if (sign === 'mine') return { extra: t.minesLeft(tank[8] ?? 0) };
  const loaded = loadedOf(s.frame, seat) ?? 0;
  const state = loaded >= 1 ? 'ready' : sign === 'rocket' && s.frame.rockets?.some((r) => r[4] === seat) ? 'fly' : 'wait';
  // Whole seconds, so that the line is built again once a second only
  const seconds = kit.wait && s.frame.loaded ? Math.max(1, Math.ceil((1 - loaded) * kit.wait - 0.05)) : undefined;
  const says = {
    rocket: { ready: () => t.guidedReady, wait: () => t.guidedWaits(seconds), fly: () => t.guidedFlies },
    straight: { ready: () => t.rocketReady, wait: () => t.rocketWaits(seconds), fly: () => t.rocketWaits(seconds) },
  };
  return { extra: says[sign][state](), rocket: { sign, state, loaded } };
}

/** The same shapes as around the tanks, nose up */
function signOf(sign: Rocket['sign']): SVGSVGElement {
  const points = sign === 'straight' ? UPRIGHT : MISSILE.map(([x, y]) => [y, -x] as const);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), shape = document.createElementNS(svg.namespaceURI, 'polygon');
  svg.setAttribute('viewBox', '-0.22 -0.22 0.44 0.44');
  svg.setAttribute('aria-hidden', 'true');
  shape.setAttribute('points', points.map((p) => p.join(',')).join(' '));
  svg.append(shape);
  return svg;
}

interface Chip { seat: number; gone: boolean; color: string; name: string; kills: number; extra: string; own: boolean; rocket?: Rocket }
function chips(s: State): Chip[] {
  const game = s.game;
  const chip = (seat: number, kills: number, has: { extra: string; rocket?: Rocket }): Chip => ({ seat, gone: s.frame.phase === 'play' && !s.frame.tanks.some((x) => x[1] === -1 - seat), color: colorOf(s, seat), name: s.visit ? s.visit.name(s.owners[seat]!) : '', kills, own: !!s.online?.local(s.owners[seat] ?? ''), ...has });
  if (game.mode === 'campaign') return game.run.seats.flatMap((x, i) => (s.visit && !s.owners[i] ? [] : [chip(i, x.kills, x.out ? { extra: t.out } : second(s, i))]));
  return game.battle.seats.flatMap((x, i) => (x.crew.bot ? [] : [chip(i, x.kills, second(s, i))]));
}

let shown = '';
/** The bars of the rockets that load, in the order of the chips. They move without the line being built again. */
let bars: (HTMLElement | null)[] = [];
/** The words about the second weapon of a chip, with a rocket its sign and while it loads a bar */
function words(c: Chip): HTMLElement {
  if (!c.rocket) return h('small', c.extra === t.out ? 'out' : '', c.extra);
  const e = h('small', `load ${c.rocket.state}`, h('span', '', c.extra));
  e.prepend(signOf(c.rocket.sign));
  if (c.rocket.state === 'wait') {
    const bar = h('s');
    bars.push(bar);
    e.append(h('u', '', bar));
  }
  return e;
}
function fill(players: readonly Chip[]): void {
  players.filter((c) => c.rocket?.state === 'wait').forEach((c, i) => {
    const bar = bars[i];
    if (bar) bar.style.transform = `scaleX(${c.rocket!.loaded})`;
  });
}
let inRow = '', below = false;
/** Everybody at the bottom, by their teams, with the number that is at their tank as well. What their weapon does is seen there. */
function drawRow(s: State, all: readonly Chip[]): void {
  if (below !== all.length > 0) {
    below = all.length > 0;
    document.body.classList.toggle('crowd', below);
    measureAgain();
  }
  const key = JSON.stringify(all.map((c) => [c.seat, c.color, c.name, c.kills, c.own, c.gone]));
  if (key === inRow) return;
  inRow = key;
  const { game } = s, teamOf = (c: Chip) => (game.mode === 'battle' ? game.battle.seats[c.seat]!.crew.team : null);
  row.replaceChildren(...TEAM_IDS.flatMap((team) => {
    const own = all.filter((c) => teamOf(c) === team);
    return own.length ? [h('div', 'side', flag(team), ...own.map((c) => {
      const chip = h('span', `seat${c.own ? ' own' : ''}${c.gone ? ' gone' : ''}`, number(c.color, c.seat), h('em', '', c.name), h('b', '', String(c.kills)));
      return chip;
    }))] : [];
  }));
}
/** Who has no tank is told why, for as long as it is like that */
function drawWatch(s: State, on: boolean): void {
  const text = !on || s.screen !== 'play' || isOver(s.game) || s.frame.pick ? '' : watchText(s);
  if (watch.textContent !== text) watch.textContent = text;
  if (watch.hidden === !!text) watch.hidden = !text;
}
function watchText(s: State): string {
  const campaign = s.game.mode === 'campaign';
  if (s.online) return !s.online.looksOn ? '' : campaign && !s.visit!.fits('campaign') ? t.online.youLook : t.online.youWait;
  const who = s.visit && campaign ? watching(s.visit.people, s.owners) : [];
  return who.length ? t.looksOn(names(who.map((x) => x.name))) : '';
}

export function drawHud(s: State): void {
  tickClock(s);
  // During improvement selection the pick screen shows round, score and clock on the map table itself
  const picking = s.screen === 'play' && s.frame.phase === 'pick' && !!s.frame.pick;
  const on = !picking && (s.screen === 'play' || s.screen === 'pause'), f = s.frame, b = f.battle;
  const lives = f.difficulty === 'hardcore' ? null : f.lives === ENDLESS ? '∞' : String(f.lives);
  const numbers: [string, string][] = !on || b ? [] : [[t.mission, String(f.mission)], ...(lives === null ? [] : [[t.lives, lives] as [string, string]]), [t.left, String(f.foes)]];
  const closing = on && b ? warning(f) : 0;
  const note = closing ? t.closing(Math.ceil(closing)) : on && b && b.close > 0 && f.phase === 'play' ? t.closed : '';
  const teams = on && b ? b.teams.map((x) => [x.team, x.wins] as const) : [];
  const all = on ? chips(s) : [], crowd = !!s.visit && all.length >= CROWD, inRow = crowd && !compact.matches;
  // On a phone there is only room for one's own
  const players = !crowd ? all : inRow ? [] : all.filter((c) => c.own);
  drawRow(s, inRow ? all : []);
  drawWatch(s, on);
  // How far a rocket has loaded is no reason to build anything again
  const key = JSON.stringify([numbers, teams, note, players, on && b?.round, t.mission], (name, value: unknown) => (name === 'loaded' ? undefined : value));
  if (key === shown) return fill(players);
  shown = key;
  bars = [];
  // In a visit there is less room beside the code of the lobby
  hud.classList.toggle('many', teams.length + players.length + (s.visit ? numbers.length : 0) > 5);
  hud.replaceChildren(
    ...numbers.map(([text, n]) => h('span', '', text, h('b', '', n))),
    ...(on && b ? [h('span', '', t.round(b.round))] : []),
    ...teams.map(([team, wins]) => h('span', 'team', flag(team), t.teams[team], h('b', '', String(wins)))),
    ...players.map((c) => {
      const chip = marked('span', c.color, c.name ? h('em', '', c.name) : h('span', '', t.kills), h('b', '', String(c.kills)), words(c));
      chip.classList.toggle('own', c.own);
      return chip;
    }),
    ...(note ? [h('em', 'warning', note)] : []),
  );
  fill(players);
}
