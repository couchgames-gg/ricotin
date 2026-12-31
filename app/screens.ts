/** What lies over the picture: title, cards between, pause and the ends. The setup and the choices have files of their own. */
import { ENDLESS, sealFor } from '../core/content';
import { badge, flag, button, h, lock } from './dom';
import type { Mode } from './game';
import type { Device } from './input';
import { PLAY_WITH_OTHERS, offersOthers } from './online-model';
import { manned, reached, watching } from './visit';
import { colorOf, isCrowd, isFull, type Actions, type State } from './state';
import { store } from './store';
import { names, t } from './texts';

const p = (css: string, text: string): HTMLElement => h('p', css, text);
const first = <T extends HTMLElement>(e: T): T => { e.dataset.first = ''; return e; };

/** A coloured dot and what belongs to it. Names come from outside: textContent only */
export function marked(tag: 'p' | 'span', color: string, ...content: (Node | string)[]): HTMLElement {
  const dot = h('i', 'dot');
  dot.style.background = color;
  return h(tag, 'seat', dot, ...content);
}
/** Back to the lobby, in a visit only. The game stays where it is. */
const wayOut = (s: State, act: Actions): HTMLButtonElement[] => (s.visit ? [button('lobby', act.leave, 'second', t.lobby)] : []);
/** An iPhone has no full screen for pages: no button that does nothing */
const full = (act: Actions): HTMLButtonElement[] => (typeof document.documentElement.requestFullscreen === 'function' && document.fullscreenEnabled !== false ? [button('full', act.toggleFull, 'second', t.full(isFull()))] : []);
/** Only seen on a phone that is held upright, see style.css */
const turn = (): HTMLElement => p('dim turn', t.turn);
const label = (s: State, seat: number): string => (s.visit ? s.visit.name(s.owners[seat]!) : t.player(seat + 1));

const resumeText = (mode: Mode, s: State): string => (mode === 'campaign' ? t.resume(s.old.campaign!.run!.mission) : t.resumeBattle(s.old.battle!.battle!.round));
export const titleKey = (s: State, labels: Device['labels']): string =>
  JSON.stringify([s.online?.key(), s.seats.length, s.old.campaign?.run?.mission, s.old.battle?.battle?.round, store.get('best'), isFull(), s.no3d, s.visit?.revision, Object.values(labels)]);

/** For a page that is on its own: the lobby brings others to it */
const others = (s: State): HTMLElement[] => (offersOthers(window.parent !== window, !!s.visit)
  ? [button('others', () => location.assign(PLAY_WITH_OTHERS), 'second', t.others), p('dim', t.othersLine)] : []);
/** Online only the leader decides, the others are told whom they are waiting for */
const decides = (s: State): boolean => !s.online || s.online.leads;

/** How it is steered: in a visit only with what somebody there really has. Alone, style.css shows keys or fingers. */
function hints(v: State['visit'], labels: Device['labels']): HTMLElement[] {
  if (!v) return [p('dim by-keys', `${t.how} ${t.howFull}`), p('dim by-keys', t.howPad(labels)), p('dim by-touch', t.howTouch)];
  const real = v.lobby.seats.some((s) => typeof s.pad === 'number');
  return [...(v.has('keyboard') ? [t.how] : []), ...(real ? [t.howPad(labels)] : []), ...(v.has('phone') ? [t.howPhone] : []), ...(v.lobby.seats.some((s) => s.input === 'touch') ? [t.howTouch] : [])].map((line) => p('dim', line));
}

export function titleScreen(s: State, act: Actions, labels: Device['labels']): HTMLElement[] {
  const best = store.get<number>('best') ?? 0, seal = sealFor(best), v = s.visit;
  const who = v ? h('div', 'who', ...v.people.map((person) => marked('span', person.color, h('em', '', person.name))))
    : p(s.seats.length ? '' : 'join', s.seats.length ? t.seats(s.seats.length) : t.join(labels.ok));
  const kept = (['campaign', 'battle'] as const).filter((mode) => s.old[mode] && (!v || v.fits(mode)));
  // With more than four the campaign is still there to be seen, and says why it cannot be chosen
  const crowded = !!v && !v.fits('campaign'), waits = crowded && s.old.campaign ? ` ${t.keptAt(s.old.campaign.run!.mission)}` : '';
  const go = kept.map((mode) => button(`resume-${mode}`, () => act.resume(mode), 'big', resumeText(mode, s)));
  const mode = (id: Mode, name: string, line: string): HTMLButtonElement => button(id, () => act.openSetup(id), kept.length ? 'mode second' : 'mode', h('strong', '', name), h('small', '', line));
  return [
    h('h1', '', 'Ricotin'), p('', t.claim), ...(s.no3d ? [p('wrong', t.no3d)] : []), who,
    ...(decides(s) ? [
      ...(go.length ? [h('div', 'row', ...go)] : []),
      h('div', 'row', crowded ? closed(mode('campaign', t.campaign, t.upToFour + waits)) : mode('campaign', t.campaign, t.campaignLine), mode('battle', t.battle, t.battleLine)),
    ] : [p('', t.online.chooses(s.online!.leaderName))]),
    ...(v ? wayOut(s, act) : full(act)),
    ...others(s),
    turn(), ...hints(v, labels), p('dim', t.careful),
    ...(best ? [p('dim', [t.best(best), ...(seal ? [t.seal[seal]] : [])].join(', '))] : []),
  ];
}

const closed = (b: HTMLButtonElement): HTMLButtonElement => { b.className = 'mode second closed'; return lock(b); };

/** A kept game would be thrown away by a new one */
export function askScreen(s: State, act: Actions): HTMLElement[] {
  const old = s.old[s.mode]!;
  return [
    h('h2', '', t.sure), p('', s.mode === 'campaign' ? t.gone(old.run!.mission) : t.goneBattle(old.battle!.round)),
    h('div', 'row', button('keep', () => { s.asking = false; }, '', t.keep), button('restart', () => act.start(true), 'second', t.restart)),
    ...wayOut(s, act),
  ];
}

/** Online: which of the tanks on the table is one's own */
const yours = (s: State): HTMLElement[] => (s.online?.client.seats ?? []).map(({ seat }) => marked('p', colorOf(s, seat), t.online.yours(label(s, seat))));
export function cardScreen(s: State): HTMLElement[] {
  const f = s.frame, b = f.battle;
  if (b) return [h('h2', '', t.round(b.round)), p('', t.maps[t.mapIds.indexOf(b.map)] ?? b.map), p('', t.firstTo(b.need)), ...yours(s), turn()];
  const lives = f.difficulty === 'hardcore' ? t.hardcore : f.lives === ENDLESS ? '' : `${t.lives}: ${f.lives}`;
  const title = t.missions[f.mission - 1];
  return [h('h2', '', `${t.mission} ${f.mission}`), ...(title ? [p('title', title)] : []), p('', t.foes(f.foes)), ...(lives ? [p('', lives)] : []), ...yours(s), turn()];
}

export const pauseKey = (s: State, free: number, ok: string): string => JSON.stringify([s.online?.key(), s.muted, free, s.lost, s.visit?.revision, isFull(), ok, s.fps]);
/** In a campaign with more than four: who is not in it, and why */
const looksOn = (s: State): HTMLElement[] => {
  const who = s.visit ? watching(s.visit.people, s.owners) : [];
  return who.length ? [p('', t.looksOn(names(who.map((x) => x.name))))] : [];
};
/** What this pause means for the others */
function meaning(s: State): HTMLElement[] {
  const online = s.online;
  if (!online) return [];
  if (online.leads) return [p('', t.online.pausedAll)];
  return [p('', online.paused ? t.online.pausedBy(online.leaderName) : t.online.goesOn(online.leaderName))];
}
export function pauseScreen(s: State, act: Actions, free: number, ok: string): HTMLElement[] {
  // Somebody else's pause cannot be ended from here
  const v = s.visit, empty = !!v && s.game.mode === 'campaign' && !manned(s.owners, v.here());
  const go = s.online ? s.online.leads || !s.online.paused : !empty;
  return [
    h('h2', '', t.pause),
    ...meaning(s), ...(v && s.game.mode === 'campaign' ? looksOn(s) : []),
    ...(s.lost ? [p('', !v ? t.lost : v.here().size ? t.noCrew : t.nobody)] : []),
    ...(free ? [p('', s.game.mode === 'battle' ? t.freeBattle(free, ok) : t.free(free, ok))] : []),
    ...(go ? [button('go', act.goOn, '', t.go)] : []), button('sound', act.toggleSound, 'second', t.sound(!s.muted)), button('fps', act.toggleFps, 'second', t.showFps(s.fps)),
    ...(s.online ? [button('direct', act.toggleDirect, 'second', t.localHost(s.online.client.directAllowed))] : []),
    ...(s.visit ? [] : full(act)), ...(decides(s) ? [button('quit', act.toTitle, 'second', t.quit)] : []), ...wayOut(s, act), turn(),
  ];
}

export function endScreen(s: State, act: Actions): HTMLElement[] {
  const game = s.game, quit = button('quit', act.toTitle, 'second', t.quit);
  if (game.mode === 'campaign') {
    const fits = !s.visit || s.visit.fits('campaign'), run = game.run, seats = run.seats.map((seat, i) => ({ seat, i })).filter(({ i }) => !s.visit || s.owners[i]);
    return [
      h('h2', '', run.phase === 'won' ? t.won : reached(run) ? t.wonEnough : t.over), p('', t.overAt(run.mission)),
      h('div', 'scores', ...seats.map(({ seat, i }) => marked('p', colorOf(s, i), h('em', '', label(s, i)), h('b', '', String(seat.kills)), h('span', '', t.kills)))),
      ...(fits ? [] : [p('', t.upToFour)]),
      ...(decides(s) ? [h('div', 'row', first(fits ? button('again', () => act.start(true), '', t.again) : button('battle', () => act.openSetup('battle'), '', t.playBattle)), quit)] : [p('', t.online.decides(s.online!.leaderName))]), ...wayOut(s, act),
    ];
  }
  const b = game.battle, winner = b.winner!;
  return [
    h('div', 'trophy', flag(winner)), h('h2', '', t.winner(t.teams[winner])),
    h('div', 'standing', ...b.teams.map((team, i) => h('span', team === winner ? 'took' : '', flag(team), ` ${t.teams[team]} `, h('b', '', String(b.wins[i]))))),
    h('div', 'scores', ...b.seats.map((seat, i) => h('p', 'seat', badge(colorOf(s, i), i, isCrowd(s)), h('em', '', seat.crew.bot && !s.owners[i] ? t.bot : label(s, i)), flag(seat.crew.team!), h('b', '', String(seat.kills)), h('span', '', t.kills)))),
    ...(decides(s) ? [h('div', 'row', first(button('again', () => act.start(true), '', t.rematch)), button('change', () => act.openSetup('battle'), 'second', t.change), quit)] : [p('', t.online.decides(s.online!.leaderName))]), ...wayOut(s, act),
  ];
}
