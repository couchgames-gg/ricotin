/**
 * The signs during a mission and battle: brass round/mission plates, dark-wood score pegboard, wooden player tags with
 * colour number tabs, hits and live second-weapon status, striped closing notice banner, crowd bar and spectator bar.
 */
import { ENDLESS, RUN } from '../core/content';
import { endlessAt } from '../core/finale';
import { kitOf, loadedOf } from '../core/frame';
import { warning } from '../look/plain';
import { TEAM_IDS } from '../core/roster';
import { rests } from './game';
import { compact } from './layer';
import { flag, h } from './dom';
import { icon } from './icons';
import { brass, initLook, noticeBanner, onSeat, pegs, playerTag, type TagWeapon } from './parts';
import { measureAgain } from './picture';
import { tickClock } from './pick';
import { colorOf, type State } from './state';
import { names, t } from './texts';
import { watching } from './visit';

const hud = document.getElementById('hud')!, row = document.getElementById('crew')!, watch = document.getElementById('watch')!;
hud.classList.add('table-ui');
row.classList.add('table-ui');
watch.classList.add('table-ui');
/** From so many people on they have a row of their own at the bottom: the line at the top is too short for their names */
const CROWD = 5;

/** A rocket or a launcher in the line at the top: its sign, how it is, and how far it has loaded */
interface Rocket { sign: 'rocket' | 'straight' | 'launcher'; state: 'ready' | 'wait' | 'fly'; loaded: number }
/** What a player has as second weapon: the words about it and, for a rocket, the rest. Empty without a tank. */
function second(s: State, seat: number): { extra: string; rocket?: Rocket; mine?: boolean } {
  const tank = s.frame.tanks.find((x) => x[1] === -1 - seat);
  if (!tank) return { extra: '' };
  const kit = kitOf(s.frame, seat), sign = kit.second ?? 'mine';
  if (sign === 'mine') return { extra: t.minesLeft(tank[8] ?? 0), mine: true };
  const loaded = loadedOf(s.frame, seat) ?? 0;
  const state = loaded >= 1 ? 'ready' : sign === 'rocket' && s.frame.rockets?.some((r) => r[4] === seat) ? 'fly' : 'wait';
  // Whole seconds, so that the line is built again once a second only
  const seconds = kit.wait && s.frame.loaded ? Math.max(1, Math.ceil((1 - loaded) * kit.wait - 0.05)) : undefined;
  const says = {
    rocket: { ready: () => t.guidedReady, wait: () => t.guidedWaits(seconds), fly: () => t.guidedFlies },
    straight: { ready: () => t.rocketReady, wait: () => t.rocketWaits(seconds), fly: () => t.rocketWaits(seconds) },
    launcher: { ready: () => t.grenadeReady, wait: () => t.grenadeWaits(seconds), fly: () => t.grenadeWaits(seconds) },
  };
  return { extra: says[sign][state](), rocket: { sign, state, loaded } };
}

interface Chip { seat: number; gone: boolean; color: string; name: string; kills: number; extra: string; own: boolean; rocket?: Rocket; mine?: boolean }
function chips(s: State): Chip[] {
  const game = s.game;
  const chip = (seat: number, kills: number, has: { extra: string; rocket?: Rocket; mine?: boolean }): Chip => ({
    seat,
    gone: s.frame.phase === 'play' && !s.frame.tanks.some((x) => x[1] === -1 - seat),
    color: colorOf(s, seat),
    name: s.visit ? s.visit.name(s.owners[seat]!) : '',
    kills,
    own: !!s.online?.local(s.owners[seat] ?? ''),
    ...has,
  });
  if (game.mode === 'campaign') return game.run.seats.flatMap((x, i) => (s.visit && !s.owners[i] ? [] : [chip(i, x.kills, x.out ? { extra: t.out } : second(s, i))]));
  return game.battle.seats.flatMap((x, i) => (x.crew.bot ? [] : [chip(i, x.kills, second(s, i))]));
}

let shown = '';
/** The bars of the rockets that load, in the order of the chips. They move without the line being built again. */
let bars: (HTMLElement | null)[] = [];

function buildTag(c: Chip): HTMLElement {
  const isOut = c.extra === t.out || (c.gone && !c.extra);
  const arm: TagWeapon = isOut
    ? { state: 'out', text: c.extra || t.out }
    : c.rocket
      ? { state: c.rocket.state, text: c.extra, icon: c.rocket.sign, loaded: c.rocket.loaded }
      : { state: 'ready', text: c.extra, ...(c.mine ? { icon: 'mine' as const } : {}) };
  const tag = playerTag(c.seat, c.name || t.kills, c.color, c.kills, arm);
  tag.classList.add('seat');
  if (c.own) tag.classList.add('own');
  if (!c.extra && !isOut) tag.querySelector('.mt-arm')?.remove();
  if (c.mine) tag.querySelector('.mt-arm')?.classList.add('mine');
  if (c.rocket?.state === 'wait') {
    const bar = tag.querySelector<HTMLElement>('.mt-arm.wait u');
    if (bar) {
      bar.style.width = '100%';
      bar.style.transformOrigin = 'left center';
      bars.push(bar);
    }
  }
  return tag;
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
    return own.length ? [h('div', 'side mt-crew-side', flag(team), ...own.map((c) => {
      const num = h('i', 'mt-crew-num', String(c.seat + 1));
      num.style.background = c.color;
      num.style.color = onSeat(c.color);
      return h('span', `seat mt-crew-chip${c.own ? ' own' : ''}${c.gone ? ' gone' : ''}`, num, h('em', '', c.name), h('span', 'mt-crew-hits', icon('hit'), h('b', '', String(c.kills))));
    }))] : [];
  }));
}

/** Who has no tank is told why, for as long as it is like that */
function drawWatch(s: State, on: boolean): void {
  const text = !on || s.screen !== 'play' || rests(s.game) || s.frame.pick ? '' : watchText(s);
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
  const on = !picking && s.frame.phase !== 'finale' && (s.screen === 'play' || s.screen === 'pause'), f = s.frame, b = f.battle;
  const lives = f.difficulty === 'hardcore' ? null : f.lives === ENDLESS ? t.endless : String(f.lives);
  const numbers: [string, string][] = !on || b ? [] : [endlessAt(f.mission) ? [t.endlessRun, String(endlessAt(f.mission))] : [t.mission, `${f.mission}/${RUN.fixed}`], ...(lives === null ? [] : [[t.lives, lives] as [string, string]]), [t.left, String(f.foes)]];
  const closing = on && b ? warning(f) : 0;
  const note = closing ? t.closing(Math.ceil(closing)) : on && b && b.close > 0 && f.phase === 'play' ? t.closed : '';
  const teams = on && b ? b.teams : [];
  const all = on ? chips(s) : [], crowd = !!s.visit && all.length >= CROWD, inRow = crowd && !compact.matches;
  // On a phone there is only room for one's own
  const players = !crowd ? all : inRow ? [] : all.filter((c) => c.own);
  drawRow(s, inRow ? all : []);
  drawWatch(s, on);
  // How far a rocket has loaded is no reason to build anything again
  const key = JSON.stringify([numbers, teams, note, players, on && b?.round, on && b?.need, t.mission], (name, value: unknown) => (name === 'loaded' ? undefined : value));
  if (key === shown) return fill(players);
  shown = key;
  bars = [];
  if (on) initLook();
  // In a visit there is less room beside the code of the lobby
  const dense = teams.length + players.length + (s.visit ? numbers.length : 0) > 5;
  hud.classList.toggle('many', dense);
  const campaignBoard = numbers.length ? h('div', 'mt-hud-board', ...numbers.map(([label, n]) => h('span', 'mt-hud-stat', label, h('b', '', n)))) : null;
  const roundPlate = on && b ? brass('mt-rim mt-hud-round', t.round(b.round)) : null;
  const scoreBoard = teams.length ? pegs(teams, b!.need) : null;
  if (scoreBoard) scoreBoard.classList.add('mt-hud-pegs');
  const warnBanner = note ? (() => {
    const el = noticeBanner(note);
    el.classList.add('warning', 'mt-hud-warn');
    return el;
  })() : null;
  hud.replaceChildren(
    ...(roundPlate ? [roundPlate] : []),
    ...(scoreBoard ? [scoreBoard] : []),
    ...(campaignBoard ? [campaignBoard] : []),
    ...players.map(buildTag),
    ...(warnBanner ? [warnBanner] : []),
  );
  fill(players);
}
