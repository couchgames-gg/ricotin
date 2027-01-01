/**
 * Map-table overlay screens: title, mission/round cards, pause, start-over confirmation and results.
 * Every screen is built out of the shared map-table parts (feltTray, brass, pegs, wooden/brass buttons, pins).
 */
import { regionOf } from '../look/plain';
import { COAT_OF, ENDLESS, sealFor } from '../core/content';
import type { Honour, Medal } from '../core/finale';
import { icon, type IconId } from './icons';
import { button, flag, h, lock } from './dom';
import { isOver, type Mode } from './game';
import { Pad, type Device } from './input';
import { late } from './hold';
import { PLAY_WITH_OTHERS, offersOthers } from './online-model';
import { brass, feltTray, initLook, noticeBanner, onSeat, pegs, pin } from './parts';
import { shieldLine, shieldSpin } from './setup';
import { colorOf, isFull, type Actions, type State } from './state';
import { store } from './store';
import { TANK_NAMES, names, t } from './texts';
import { manned, reached, watching } from './visit';

const p = (css: string, text: string): HTMLElement => h('p', css, text);
const first = <T extends HTMLElement>(e: T): T => { e.dataset.first = ''; return e; };

/** Player colour badge (circle with seat number if given, or dot) with WCAG contrast */
function seatDot(color: string, seat?: number): HTMLElement {
  const el = h('i', seat !== undefined ? 'mt-seat-num' : 'mt-seat-dot', seat !== undefined ? String(seat + 1) : '');
  el.style.background = color;
  if (seat !== undefined) el.style.color = onSeat(color);
  return el;
}

/** A coloured dot and what belongs to it. Names come from outside: textContent only */
export function marked(tag: 'p' | 'span', color: string, ...content: (Node | string)[]): HTMLElement {
  return h(tag, 'seat mt-seat-line', seatDot(color), ...content);
}

/** Back to the lobby, in a visit only. The game stays where it is. */
const wayOut = (s: State, act: Actions): HTMLButtonElement[] => (s.visit ? [button('lobby', act.leave, 'mt-tile mt-btn', t.lobby)] : []);
/** An iPhone has no full screen for pages: no button that does nothing */
const full = (act: Actions): HTMLButtonElement[] => (typeof document.documentElement.requestFullscreen === 'function' && document.fullscreenEnabled !== false ? [button('full', act.toggleFull, 'mt-tile mt-btn', t.full(isFull()))] : []);
/** Only seen on a phone that is held upright, see style.css */
const turn = (): HTMLElement => p('dim turn mt-felt-dim', t.turn);
const label = (s: State, seat: number): string => (s.visit ? s.visit.name(s.owners[seat]!) : t.player(seat + 1));

const resumeText = (mode: Mode, s: State): string => (mode === 'campaign' ? t.resume(s.old.campaign!.run!.mission) : t.resumeBattle(s.old.battle!.battle!.round));
export const titleKey = (s: State, labels: Device['labels']): string =>
  JSON.stringify([s.online?.key(), s.seats.length, s.old.campaign?.run?.mission, s.old.battle?.battle?.round, store.get('best'), isFull(), s.no3d, s.visit?.revision, Object.values(labels)]);

/** For a page that is on its own: the lobby brings others to it */
const others = (s: State): HTMLElement[] => (offersOthers(window.parent !== window, !!s.visit)
  ? [h('div', 'mt-others-row', button('others', () => location.assign(PLAY_WITH_OTHERS), 'mt-tile mt-btn', t.others), p('dim mt-felt-dim', t.othersLine))] : []);
/** Online only the leader decides, the others are told whom they are waiting for */
const decides = (s: State): boolean => !s.online || s.online.leads;

/** How it is steered: in a visit only with what somebody there really has. Alone, style.css shows keys or fingers. */
function hints(v: State['visit'], labels: Device['labels']): HTMLElement[] {
  if (!v) return [p('dim by-keys mt-felt-dim', `${t.how} ${t.howFull}`), p('dim by-keys mt-felt-dim', t.howPad(labels)), p('dim by-touch mt-felt-dim', t.howTouch)];
  const real = v.lobby.seats.some((s) => typeof s.pad === 'number');
  return [...(v.has('keyboard') ? [t.how] : []), ...(real ? [t.howPad(labels)] : []), ...(v.has('phone') ? [t.howPhone] : []), ...(v.lobby.seats.some((s) => s.input === 'touch') ? [t.howTouch] : [])].map((line) => p('dim mt-felt-dim', line));
}

const closed = (b: HTMLButtonElement): HTMLButtonElement => { b.className = 'mt-tile mt-mode mode off closed'; return lock(b); };

export function titleScreen(s: State, act: Actions, labels: Device['labels']): HTMLElement[] {
  initLook();
  const best = store.get<number>('best') ?? 0, seal = sealFor(best), v = s.visit;
  const who = v
    ? h('div', 'who mt-who', ...v.people.map((person, i) => h('span', 'seat mt-who-chip', seatDot(person.color, i), h('em', '', person.name))))
    : p(s.seats.length ? 'mt-felt-sub' : 'join mt-felt-sub', s.seats.length ? t.seats(s.seats.length) : t.join(labels.ok));
  const kept = (['campaign', 'battle'] as const).filter((mode) => s.old[mode] && (!v || v.fits(mode)));
  const crowded = !!v && !v.fits('campaign'), waits = crowded && s.old.campaign ? ` ${t.keptAt(s.old.campaign.run!.mission)}` : '';
  const go = kept.map((mode) => late(button(`resume-${mode}`, () => act.resume(mode), 'mt-tile mt-btn mt-main big', resumeText(mode, s))));
  const mode = (id: Mode, name: string, line: string): HTMLButtonElement =>
    button(id, () => act.openSetup(id), kept.length ? 'mt-tile mt-mode mode' : 'mt-tile mt-mode mt-main mode', h('strong', '', name), h('small', '', line));
  const no3dBar = s.no3d ? (() => { const n = noticeBanner(t.no3d); n.classList.add('wrong'); return n; })() : null;
  const extraBtns = v ? wayOut(s, act) : full(act);
  const record = best ? brass('mt-rim mt-best', [t.best(best), ...(seal ? [t.seal[seal]] : [])].join(', ')) : null;

  return [
    feltTray(
      h('header', 'mt-title-head', h('h1', '', 'Ricotin'), record),
      p('mt-felt-claim', t.claim),
      no3dBar,
      who,
      ...(decides(s) ? [
        ...(go.length ? [h('div', 'row mt-btn-row', ...go)] : []),
        h('div', 'row mt-mode-row', crowded ? closed(mode('campaign', t.campaign, t.upToFour + waits)) : mode('campaign', t.campaign, t.campaignLine), mode('battle', t.battle, t.battleLine)),
      ] : [p('mt-felt-sub', t.online.chooses(s.online!.leaderName))]),
      ...(extraBtns.length ? [h('div', 'row mt-btn-row mt-btn-sub', ...extraBtns)] : []),
      ...others(s),
      turn(),
      h('div', 'mt-hints-foot', ...hints(v, labels), p('dim mt-felt-dim', t.careful)),
    ),
  ];
}

/** A kept game would be thrown away by a new one */
export function askScreen(s: State, act: Actions): HTMLElement[] {
  initLook();
  const old = s.old[s.mode]!;
  const keepBtn = button('keep', () => { s.asking = false; }, 'mt-tile mt-btn mt-main', t.keep, pin(colorOf(s, 0)));
  keepBtn.style.setProperty('--seat', colorOf(s, 0));
  return [
    feltTray(
      h('h2', '', t.sure),
      p('mt-felt-sub', s.mode === 'campaign' ? t.gone(old.run!.mission) : t.goneBattle(old.battle!.round)),
      h('div', 'row mt-btn-row mt-ask-row', keepBtn, late(button('restart', () => act.start(true), 'mt-tile mt-btn', t.restart))),
      ...(s.visit ? [h('div', 'row mt-btn-row mt-btn-sub', ...wayOut(s, act))] : []),
    ),
  ];
}

/** Online: which of the tanks on the table is one's own */
const yours = (s: State): HTMLElement[] => (s.online?.client.seats ?? []).map(({ seat }) =>
  h('p', 'seat mt-seat-line mt-yours', seatDot(colorOf(s, seat), seat), h('span', '', t.online.yours(label(s, seat)))));

/** It changes how one drives: everybody sees it before it begins */
const shield = (s: State): HTMLElement[] => (s.frame.shield ? [shieldLine(s.frame.shield)] : []);

export function cardScreen(s: State): HTMLElement[] {
  initLook();
  const tray = cardTray(s);
  if (s.frame.shield) tray.classList.add('with-shield');
  return [tray];
}
function cardTray(s: State): HTMLElement {
  const f = s.frame, b = f.battle;
  if (b) {
    return feltTray(
      brass('mt-rim', t.round(b.round)),
      h('h2', 'mt-card-title', t.maps[t.mapIds.indexOf(b.map)] ?? b.map),
      p('mt-felt-sub', t.firstTo(b.need)),
      ...shield(s),
      ...yours(s),
      turn(),
    );
  }
  const lives = f.difficulty === 'hardcore' ? t.hardcore : f.lives === ENDLESS ? '' : `${t.lives}: ${f.lives}`;
  const title = t.missions[f.mission - 1];
  return feltTray(
    h('h2', 'mt-brass mt-rim', t.missionAt(f.mission), h('span', 'mt-region', ` — ${t.regions[regionOf(f.mission)]}`)),
    ...(title ? [p('mt-card-title title', title)] : []),
    p('mt-felt-sub', lives ? `${t.foes(f.foes)} — ${lives}` : t.foes(f.foes)),
    ...shield(s),
    ...yours(s),
    turn(),
  );
}

export const pauseKey = (s: State, free: number, ok: string): string => JSON.stringify([s.online?.key(), s.muted, free, s.lost, s.visit?.revision, s.seats.filter((d) => d instanceof Pad).length, isFull(), ok, s.fps, s.frame.shield]);
/** In a campaign with more than four: who is not in it, and why */
const looksOn = (s: State): HTMLElement[] => {
  const who = s.visit ? watching(s.visit.people, s.owners) : [];
  return who.length ? [p('mt-felt-sub', t.looksOn(names(who.map((x) => x.name))))] : [];
};
/** What this pause means for the others */
function meaning(s: State): HTMLElement[] {
  const online = s.online;
  if (!online) return [];
  if (online.leads) return [p('mt-felt-sub', t.online.pausedAll)];
  return [p('mt-felt-sub', online.paused ? t.online.pausedBy(online.leaderName) : t.online.goesOn(online.leaderName))];
}

/** Compact hits ledger displayed beside pause buttons (like ricotin-c-pause) */
function pauseScores(s: State): HTMLElement | null {
  const g = s.game;
  const entries = g.mode === 'campaign'
    ? g.run.seats.map((seat, i) => ({ i, name: label(s, i), kills: seat.kills, show: !s.visit || !!s.owners[i] })).filter((x) => x.show)
    : g.battle.seats.map((seat, i) => ({ i, name: seat.crew.bot && !s.owners[i] ? t.bot : label(s, i), kills: seat.kills })).slice(0, 8);
  if (entries.length < 2) return null;
  return h('div', 'mt-pause-scores',
    h('h3', '', t.kills),
    ...entries.map((e) => h('div', 'mt-score-row', seatDot(colorOf(s, e.i), e.i), h('em', '', e.name), h('b', '', String(e.kills)))));
}

export function pauseScreen(s: State, act: Actions, free: number, ok: string): HTMLElement[] {
  initLook();
  const v = s.visit, empty = !!v && s.game.mode === 'campaign' && !manned(s.owners, v.here());
  const go = s.online ? s.online.leads || !s.online.paused : !empty;
  const goBtn = go ? (() => {
    const b = button('go', act.goOn, 'mt-tile mt-btn mt-main', t.go, pin(colorOf(s, 0)));
    b.style.setProperty('--seat', colorOf(s, 0));
    return b;
  })() : null;
  const btns = [
    ...(goBtn ? [goBtn] : []),
    button('sound', act.toggleSound, 'mt-tile mt-btn', t.sound(!s.muted)),
    button('fps', act.toggleFps, 'mt-tile mt-btn', t.showFps(s.fps)),
    ...(s.online ? [button('direct', act.toggleDirect, 'mt-tile mt-btn', t.localHost(s.online.client.directAllowed))] : []),
    ...(!s.visit && s.seats.filter((d) => d instanceof Pad).length > 1 && !isOver(s.game) ? [button('sort', act.sort, 'mt-tile mt-btn', t.sort.again)] : []),
    ...(s.visit ? [] : full(act)),
    ...(decides(s) && !isOver(s.game) ? [shieldSpin(s.frame.shield ?? 'front', act.shield)] : []),
    ...(decides(s) ? [button('quit', act.toTitle, 'mt-tile mt-btn', t.quit)] : []),
    ...wayOut(s, act),
  ];
  const notes = [
    ...meaning(s),
    ...(decides(s) ? [] : shield(s)),
    ...(v && s.game.mode === 'campaign' ? looksOn(s) : []),
    ...(s.lost ? [p('mt-felt-sub', !v ? t.lost : v.here().size ? t.noCrew : t.nobody)] : []),
    ...(free ? [p('mt-felt-sub', s.game.mode === 'battle' ? t.freeBattle(free, ok) : t.free(free, ok))] : []),
  ];
  const ledger = pauseScores(s);
  return [
    feltTray(
      h('div', 'mt-pause-head', h('h2', '', t.pause), ...(s.game.mode === 'campaign' ? [p('mt-felt-sub mt-pause-at', t.missionAt(s.game.run.mission))] : [])),
      ...notes,
      h('div', ledger ? 'mt-pause-body has-scores' : 'mt-pause-body',
        h('div', 'mt-pause-btns', ...btns),
        ledger),
      turn(),
    ),
  ];
}

/** One person after the other presses a button on their controller. back: what is printed on the left one, '' as long as there is no controller. */
export function sortScreen(s: State, act: Actions, back: string): HTMLElement[] {
  initLook();
  const seat = s.asks[0]!, tank = s.game.mode === 'campaign' ? s.frame.crew?.[seat]?.tank : s.game.battle.seats[seat]!.crew.tank, name = label(s, seat);
  const there = s.seats.flatMap((d, i) => (d ? [marked('span', colorOf(s, i), label(s, i))] : []));
  const absent = button('absent', act.absent, 'mt-tile mt-btn', back ? `${t.sort.absent(name)} (${back})` : t.sort.absent(name));
  return [feltTray(
    h('div', 'mt-sort-who', seatDot(colorOf(s, seat), seat), h('h2', '', t.sort.press(name))),
    p('mt-felt-sub', `${tank ? `${TANK_NAMES[tank]}. ` : ''}${t.sort.why}`),
    ...(there.length ? [h('div', 'mt-sort-there', h('span', 'mt-felt-dim', t.sort.there), ...there)] : []),
    h('div', 'mt-pause-btns mt-sort-btns', absent, ...(s.seats.some((d) => d instanceof Pad) ? [button('sort', act.sort, 'mt-tile mt-btn', t.sort.anew)] : [])),
    turn(),
  )];
}

/** The lap at the end of the campaign: the table is what there is to see, so the words keep to its edges */
export function lapScreen(s: State, act: Actions): HTMLElement[] {
  initLook();
  return [
    h('div', 'mt-lap-title', brass('mt-say-plate', t.won), h('p', 'mt-lap-line', t.finale.all)),
    ...(decides(s) ? [h('div', 'mt-lap-skip', first(late(button('skip', () => act.after('skip'), 'mt-tile mt-btn', t.finale.skip))))] : []),
  ];
}
const MEDAL_ICONS: Record<Medal, IconId> = { kills: 'hit', far: 'arrow', saved: 'plus', blasts: 'mine', steady: 'armour' };
function honourCard(s: State, one: Honour): HTMLElement {
  const words = t.finale, medal = (sign: IconId, text: string): HTMLElement => h('span', 'mt-medal', h('i', 'mt-medal-disc', icon(sign)), h('strong', '', text));
  const did = [words.far(Math.round(one.far)), ...(one.saved ? [words.saved(one.saved)] : []), words.lost(one.lost)].join(', ');
  return h('div', 'mt-honour',
    h('p', 'seat mt-score-row', seatDot(colorOf(s, one.seat), one.seat), h('em', '', label(s, one.seat)), h('b', '', String(one.kills)), h('span', '', t.kills)),
    h('p', one.medals.length ? 'mt-medals' : 'mt-medals none', ...(one.medals.length ? one.medals.map((m) => medal(MEDAL_ICONS[m], words.medals[m])) : [medal('tick', words.there)])),
    p('mt-honour-did', did));
}
/** The medals, and how it goes on */
export function medalScreen(s: State, act: Actions): HTMLElement[] {
  initLook();
  const all = s.frame.honours!, coat = COAT_OF[s.frame.difficulty ?? 'medium'], out = wayOut(s, act).map(late);
  return [
    feltTray(
      brass('mt-rim mt-all-won', t.finale.all),
      h('h2', 'mt-end-title', t.won),
      h('div', all.length > 1 ? 'mt-honours' : 'mt-honours solo', ...all.map((x) => honourCard(s, x))),
      h('p', 'mt-earned', h('i', `mt-coat ${coat}`), h('span', '', t.finale.earned(coat))),
      ...(decides(s)
        ? [h('div', 'row mt-btn-row mt-goes-on', first(late(button('endless', () => act.after('endless'), 'mt-tile mt-btn mt-main', h('strong', '', t.endlessRun), h('small', 'mt-endless-line', t.endlessLine)))), late(button('quit', act.toTitle, 'mt-tile mt-btn', t.quit)), ...out)]
        : [p('mt-felt-sub', t.online.decides(s.online!.leaderName)), h('div', 'row mt-btn-row mt-btn-sub', ...out)]),
    ),
  ];
}

/** It comes by itself, while people still shoot: none of its buttons counts at once */
export function endScreen(s: State, act: Actions): HTMLElement[] {
  initLook();
  const game = s.game, quit = late(button('quit', act.toTitle, 'mt-tile mt-btn', t.quit)), out = wayOut(s, act).map(late);
  if (game.mode === 'campaign') {
    const fits = !s.visit || s.visit.fits('campaign'), run = game.run, seats = run.seats.map((seat, i) => ({ seat, i })).filter(({ i }) => !s.visit || s.owners[i]);
    const mainBtn = first(late(fits ? button('again', () => act.start(true), 'mt-tile mt-btn mt-main', t.again) : button('battle', () => act.openSetup('battle'), 'mt-tile mt-btn mt-main', t.playBattle)));
    return [
      feltTray(
        brass('mt-rim', t.overAt(run.mission)),
        h('h2', 'mt-end-title', run.phase === 'won' ? t.won : reached(run) ? t.wonEnough : t.over),
        h('div', 'scores mt-end-scores', ...seats.map(({ seat, i }) =>
          h('p', 'seat mt-score-row', seatDot(colorOf(s, i), i), h('em', '', label(s, i)), h('b', '', String(seat.kills)), h('span', '', t.kills)))),
        ...(fits ? [] : [p('mt-felt-sub', t.upToFour)]),
        ...(decides(s) ? [h('div', 'row mt-btn-row', mainBtn, quit, ...out)] : [p('mt-felt-sub', t.online.decides(s.online!.leaderName)), ...(s.visit ? [h('div', 'row mt-btn-row mt-btn-sub', ...out)] : [])]),
      ),
    ];
  }
  const b = game.battle, winner = b.winner!;
  const standings = b.teams.map((team, i) => ({ team, wins: b.wins[i]! }));
  return [
    feltTray(
      h('div', 'mt-end-head', h('div', 'trophy mt-trophy', flag(winner)), h('h2', 'mt-end-title', t.winner(t.teams[winner]))),
      h('div', 'standing mt-end-pegs', pegs(standings, b.need, winner)),
      h('div', 'scores mt-end-scores', ...b.seats.map((seat, i) =>
        h('p', 'seat mt-score-row', seatDot(colorOf(s, i), i), h('em', '', seat.crew.bot && !s.owners[i] ? t.bot : label(s, i)), flag(seat.crew.team!), h('b', '', String(seat.kills)), h('span', '', t.kills)))),
      ...(decides(s)
        ? [h('div', 'row mt-btn-row', first(late(button('again', () => act.start(true), 'mt-tile mt-btn mt-main', t.rematch))), late(button('change', () => act.openSetup('battle'), 'mt-tile mt-btn', t.change)), quit, ...out)]
        : [p('mt-felt-sub', t.online.decides(s.online!.leaderName)), ...(s.visit ? [h('div', 'row mt-btn-row mt-btn-sub', ...out)] : [])]),
    ),
  ];
}
