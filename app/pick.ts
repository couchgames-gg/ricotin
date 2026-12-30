/** Choosing an improvement between missions and rounds: everybody at the same time, each on their own card. */
import { TANKS, type UpgradeId } from '../core/content';
import { buildAt } from '../core/upgrades';
import { valuesOf, type Value } from './values';
import { badge, button, flag, h, lock } from './dom';
import { coreOf } from './game';
import { card } from './preview';
import { colorOf, isCrowd, type Actions, type State } from './state';
import { TANK_NAMES, t } from './texts';

const shown = (v: Value): string => {
  if ('second' in v) return { mine: t.mines, rocket: t.guided, straight: t.rocket }[v.second];
  if ('armour' in v) return v.armour ? t.front : t.no;
  return v.unit ? `${v.number} ${v.unit}` : String(v.number);
};
const name = (s: State, seat: number): string => (s.visit ? s.visit.name(s.owners[seat]!) : t.player(seat + 1));

/** The seats of people who have a tank that can be improved */
export function choosers(s: State): number[] {
  const game = s.game, pick = coreOf(game).pick;
  if (!pick) return [];
  return pick.offers.flatMap((_, i) => (game.mode === 'battle' ? (s.owners[i] && !game.battle.seats[i]?.crew.bot ? [i] : []) : game.run.seats[i]?.active && !game.run.seats[i]?.out ? [i] : []));
}

function column(s: State, seat: number, cursor: number, act: Actions): HTMLElement {
  const pick = s.frame.pick!, offers = pick.offers[seat] ?? [], build = buildAt(coreOf(s.game), seat), color = colorOf(s, seat);
  const crew = s.frame.crew?.[seat], tank = crew?.tank ?? 'sherman', team = crew?.team ?? null;
  const left = pick.left[seat] ?? 0, taken = pick.taken[seat] ?? [];
  const locked = !!(s.online && !s.online.local(s.owners[seat] ?? ''));
  const at = offers.length ? Math.min(cursor, offers.length - 1) : 0;
  const initial: UpgradeId | null = left ? (offers[at] ?? null) : (taken.length ? taken[taken.length - 1]! : null);
  const preview = card(tank, team, color, { upgrade: initial, seat, pick: true });
  const lookAt = (id: UpgradeId | null): void => {
    if (id) preview.dataset.upgrade = id;
    else delete preview.dataset.upgrade;
  };
  const offer = (id: UpgradeId, i: number): HTMLElement => {
    const [before, after] = valuesOf(id, build ?? TANKS[tank]), [title, line] = t.upgrades[id];
    const b = button(`offer${seat}-${i}`, () => act.choose(seat, i), i === at ? 'offer at' : 'offer',
      h('strong', '', title), h('span', '', line), h('b', '', `${shown(before)} → ${shown(after)}`));
    b.dataset.foreign = '';
    if (!locked) {
      b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') lookAt(id); });
      b.addEventListener('focus', () => lookAt(id));
    }
    return b;
  };
  const box = h('section', 'card pick',
    h('header', '', badge(color, seat, isCrowd(s)), h('em', '', name(s, seat)), h('small', '', TANK_NAMES[tank])),
    h('div', 'model', preview),
    ...(left ? [...(left > 1 ? [h('p', 'line', t.more(left - 1))] : []), ...offers.map(offer)]
      : [h('p', 'ready', taken.length ? `${t.ready}: ${taken.map((id) => t.upgrades[id][0]).join(', ')}` : t.nothing)]));
  if (!locked && left) box.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') lookAt(initial); });
  box.style.setProperty('--seat', color);
  return locked ? lock(box) : box;
}

const clockText = (s: State): string => t.waits(Math.ceil(s.frame.pick!.time));
/**
 * The clock alone is written anew every second. A screen that is built again would take the button away from under a
 * finger that is just tapping it.
 */
export function tickClock(s: State): void {
  const clock = document.querySelector('#layer .clock');
  if (!clock || !s.frame.pick) return;
  const now = clockText(s);
  if (clock.textContent !== now) clock.textContent = now;
}

export function pickScreen(s: State, act: Actions, cursorOf: (seat: number) => number): HTMLElement[] {
  // Online only the own cards, a phone would have to scroll past those of the others
  const all = choosers(s), own = all.filter((i) => s.online?.local(s.owners[i] ?? '')), seats = own.length ? own : all, b = s.frame.battle;
  const many = seats.length > 4, choose = h('h2', '', t.choose), clock = h('div', 'clock', clockText(s)), taken = b && h('p', 'line', b.taker ? t.roundTo(t.teams[b.taker]) : t.draw);
  const cards = h('div', many ? `cards many${seats.length > 6 ? '' : ' six'}` : 'cards', ...seats.map((i) => column(s, i, cursorOf(i), act)));
  // With many cards all that is above them is one line, how it stands is at the top of the screen as well
  if (many) return [h('div', 'above', choose, clock, taken || null), cards];
  const standing = b && h('div', 'standing', ...b.teams.map((x) => h('span', b.taker === x.team ? 'took' : '', flag(x.team), ` ${t.teams[x.team]} `, h('b', '', String(x.wins)))));
  return [...(taken ? [taken, standing!] : []), choose, clock, cards];
}
export const pickKey = (s: State, cursorOf: (seat: number) => number): string =>
  JSON.stringify([s.online?.key(), s.frame.pick!.left, s.frame.pick!.offers, s.frame.pick!.taken, choosers(s).map(cursorOf), s.visit?.revision]);
