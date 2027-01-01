/**
 * Choosing an improvement between missions and rounds: everybody at the same time on the open map table, with wooden tiles,
 * brass plates, pennants, dark-wood plinths and a player-coloured thread from the red tank part to the selected tile.
 * After a campaign boss (`pick.big`), shows two large A-or-B cards side by side with the tank and red part on each.
 */
import { PICK, TANKS, type UpgradeId } from '../core/content';
import type { TankId, TeamId } from '../core/roster';
import { buildAt } from '../core/upgrades';
import { button, h, lock, type Child } from './dom';
import { coreOf } from './game';
import { held, holdKey, type Sign } from './hold';
import { icon } from './icons';
import { appendThread, brass, emptySlot, initLook, pegs, pennant, pin, plinth, watchPlate } from './parts';
import { card } from './preview';
import { waitsFor } from './ready';
import { colorOf, type Actions, type State } from './state';
import { language, TANK_NAMES, t } from './texts';
import { formatPair, valuesOf, type ValueLabels } from './values';

const NS = 'http://www.w3.org/2000/svg';
const valueLabels = (): ValueLabels => ({
  second: { mine: t.mines, rocket: t.guided, straight: t.rocket, launcher: t.launcher },
  front: t.front,
  yes: t.yes,
  no: t.no,
});
const nameOf = (s: State, seat: number): string => (s.visit ? s.visit.name(s.owners[seat]!) : t.player(seat + 1));

/**
 * What a seat has been offered on this page, and how it looked. Once it has chosen, the frame has no offers any more, but the
 * others stay where they were, as empty outlines of exactly their size. Whoever leaves keeps their place for as long as the
 * page is there. So nothing on it moves, whatever anybody does.
 */
interface Shelf {
  offers: UpgradeId[]; pairs: [string, string][]; at: number; /** The most choices it has had */ total: number;
  name: string; color: string; tank: TankId; team: TeamId | null; mine: boolean;
}
const shelves = new Map<number, Shelf>();
/** The next page for improvements begins anew. A pause in between is still the same one. */
export function forgetShelves(): void { if (shelves.size) shelves.clear(); }

/** The seats of people who have a tank that can be improved */
export function choosers(s: State): number[] {
  const game = s.game, pick = coreOf(game).pick;
  if (!pick) return [];
  return pick.offers.flatMap((_, i) => (game.mode === 'battle' ? (s.owners[i] && !game.battle.seats[i]?.crew.bot ? [i] : []) : game.run.seats[i]?.active && !game.run.seats[i]?.out ? [i] : []));
}

/** One choice is missing, and with it everybody goes on */
export const isLast = (s: State): boolean => !!s.frame.pick && choosers(s).reduce((n, i) => n + (s.frame.pick!.left[i] ?? 0), 0) === 1;
/** What is printed on the button of whoever has the last choice, null if it is not that far or they tap */
export function lastSign(s: State): Sign | null {
  const seat = isLast(s) ? choosers(s).find((i) => s.frame.pick!.left[i]) : undefined;
  if (seat === undefined || (s.online && !s.online.local(s.owners[seat] ?? ''))) return null;
  const has = s.seats[seat]?.labels;
  return has ? { text: has.ok, lower: !!has.placed } : null;
}

function changeRow(id: UpgradeId, before: string, after: string): HTMLElement {
  const what = t.upgradeWhat[id];
  return h('div', 'mt-change', what ? h('small', 'mt-what', what) : null, h('span', '', before), icon('arrow'), h('b', '', after));
}

function tileContent(id: UpgradeId, [before, after]: readonly [string, string], compactHead: boolean): Child[] {
  const [title, line] = t.upgrades[id];
  const change = changeRow(id, before, after);
  if (compactHead) {
    return [icon(id), h('div', 'mt-offer-head', h('strong', '', title), change), h('span', '', line)];
  }
  return [
    h('div', 'mt-offer-body', icon(id), h('div', 'mt-offer-copy', h('strong', '', title), h('span', '', line))),
    change,
  ];
}

/** Brings the shelf of a seat up to date with what it is offered. Without offers it has chosen before this page was there. */
function shelve(s: State, seat: number, cursor: number): Shelf {
  const pick = s.frame.pick!, offers = pick.offers[seat] ?? [], left = pick.left[seat] ?? 0, taken = pick.taken[seat] ?? [];
  const crew = s.frame.crew?.[seat], tank = crew?.tank ?? 'sherman', build = buildAt(coreOf(s.game), seat) ?? TANKS[tank], labels = valueLabels();
  const old = shelves.get(seat), shelf: Shelf = {
    offers: old?.offers ?? [], pairs: old?.pairs ?? [], at: old?.at ?? 0, total: Math.max(old?.total ?? 0, left + taken.length),
    name: nameOf(s, seat), color: colorOf(s, seat), tank, team: crew?.team ?? null, mine: !!s.online?.local(s.owners[seat] ?? ''),
  };
  if (left && offers.length) {
    shelf.offers = offers.slice();
    shelf.pairs = offers.map((id) => formatPair(...valuesOf(id, build), labels, language, id));
    shelf.at = Math.min(cursor, offers.length - 1);
  }
  shelves.set(seat, shelf);
  return shelf;
}

interface Look { css: string; content: (id: UpgradeId, pair: readonly [string, string], slot: number) => Child[] }
const ghost = ({ css, content }: Look, id: UpgradeId, pair: readonly [string, string], slot: number, seed: number): HTMLElement => {
  const e = h('div', `mt-tile ${css} ghost`, ...content(id, pair, slot), emptySlot(308, 144, seed));
  e.setAttribute('aria-hidden', 'true');
  return e;
};
/** What is left of the offers once a seat has chosen: its choice, and the outlines of the others */
function chosenTiles(seat: number, shelf: Shelf, taken: readonly UpgradeId[], look: Look, big: boolean, back: (() => void) | null): HTMLElement[] {
  const { offers, pairs, color } = shelf, id = taken[taken.length - 1], seed = (i: number): number => seat * 3 + i + 2;
  const tile = (id: UpgradeId, pair: readonly [string, string] | undefined, slot: number): HTMLElement => {
    const inside = [...look.content(id, pair ?? ['', ''], slot), pin(color), brass('mt-ready', icon('tick'), t.ready)], css = `mt-tile ${look.css} taken`;
    // A click or a tap takes it back, on a controller the button that goes back does
    const e = back ? button(`taken${seat}`, back, css, ...inside) : h('div', css, ...inside);
    e.dataset.foreign = '';
    // A page that was loaded afterwards does not know what it was before
    if (!pair) e.classList.add('no-values');
    e.dataset.slot = String(slot);
    return e;
  };
  if (!offers.length) {
    if (!id) return [h('div', 'mt-nothing', t.nothing)];
    return Array.from({ length: big ? 2 : PICK.offers }, (_, i) => (i === 0 ? tile(id, undefined, i) : emptySlot(308, 144, seed(i))));
  }
  const found = id ? offers.indexOf(id) : -1, at = found < 0 ? shelf.at : found;
  return offers.map((o, i) => (id && i === at ? tile(id, found < 0 ? undefined : pairs[i], i) : ghost(look, o, pairs[i]!, i, seed(i))));
}

function offerTiles(s: State, seat: number, shelf: Shelf, look: Look, act: Actions): HTMLButtonElement[] {
  return shelf.offers.map((id, i) => {
    const b = button(`offer${seat}-${i}`, () => { shelf.at = i; act.choose(seat, i); },
      `mt-tile ${look.css} offer${i === shelf.at ? ' at' : ''}`, ...look.content(id, shelf.pairs[i]!, i), i === shelf.at ? pin(shelf.color) : null);
    b.dataset.foreign = '';
    b.dataset.slot = String(i);
    return isLast(s) ? held(b) : b;
  });
}

interface Column { shelf: Shelf; left: number; taken: readonly UpgradeId[]; locked: boolean }
function columnOf(s: State, seat: number, cursor: number, here: boolean): Column {
  const pick = s.frame.pick!;
  // Somebody has left: their place stays, with nothing in it
  if (!here) return { shelf: shelves.get(seat)!, left: 0, taken: [], locked: true };
  return { shelf: shelve(s, seat, cursor), left: pick.left[seat] ?? 0, taken: pick.taken[seat] ?? [], locked: !!(s.online && !s.online.local(s.owners[seat] ?? '')) };
}
const backFor = (act: Actions, seat: number, { taken, locked }: Column): (() => void) | null => (taken.length && !locked ? () => act.unchoose(seat) : null);
function dress(box: HTMLElement, seat: number, { shelf, locked }: Column, here: boolean): HTMLElement {
  box.dataset.seat = String(seat);
  box.dataset.color = shelf.color;
  box.style.setProperty('--seat', shelf.color);
  if (!here) box.classList.add('gone');
  return locked ? lock(box) : box;
}

/** Big boss choice: two large cards side by side, each with the tank and that card's changed part painted red */
function bigColumn(s: State, seat: number, cursor: number, act: Actions, solo: boolean, here: boolean): HTMLElement {
  const col = columnOf(s, seat, cursor, here), { shelf } = col, { tank, team, color } = shelf;
  const look: Look = {
    css: 'mt-big-card',
    content: (id, [before, after], i) => {
      const [title, line] = t.upgrades[id];
      return [
        h('div', 'mt-big-model', card(tank, team, color, { upgrade: id, seat: seat * 10 + i, pick: true, large: solo })),
        h('div', 'mt-big-head', icon(id), h('div', 'mt-big-copy', h('strong', '', title), h('span', '', line))),
        changeRow(id, before, after),
      ];
    },
  };
  const body = col.left ? offerTiles(s, seat, shelf, look, act) : chosenTiles(seat, shelf, col.taken, look, true, backFor(act, seat, col));
  const header = h('div', 'mt-big-who', pennant(seat, shelf.name, color), plinth(TANK_NAMES[tank], team));
  return dress(h('section', 'card pick mt-big-col', header, h('div', 'mt-big-offers', ...body)), seat, col, here);
}

function column(s: State, seat: number, cursor: number, act: Actions, solo: boolean, many: boolean, here: boolean): HTMLElement {
  const col = columnOf(s, seat, cursor, here), { shelf, left, taken, locked } = col, { tank, team, color } = shelf;
  const initial: UpgradeId | null = (left ? shelf.offers[shelf.at] : taken[taken.length - 1]) ?? null;
  const preview = card(tank, team, color, { upgrade: initial, seat, pick: true, large: solo });
  const lookAt = (id: UpgradeId | null, slot: number | null): void => {
    if (id) preview.dataset.upgrade = id;
    else delete preview.dataset.upgrade;
    if (slot !== null) preview.dataset.hoverSlot = String(slot);
    else delete preview.dataset.hoverSlot;
    const box = preview.closest<HTMLElement>('.box.pick');
    if (box) updateThreads(box);
  };
  const look: Look = { css: 'mt-offer', content: (id, pair) => tileContent(id, pair, many) };
  const tiles = left ? offerTiles(s, seat, shelf, look, act) : chosenTiles(seat, shelf, taken, look, false, backFor(act, seat, col));
  if (left && !locked) tiles.forEach((b, i) => {
    b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') lookAt(shelf.offers[i]!, i); });
    b.addEventListener('focus', () => lookAt(shelf.offers[i]!, i));
  });
  const stage = h('div', 'mt-stage',
    h('div', 'mt-stage-id', pennant(seat, shelf.name, color), plinth(TANK_NAMES[tank], team)),
    h('div', 'model', preview));
  // With two choices this line stays: first how many are to come, then what the first one was
  const more = left > 1 ? t.more(left - 1) : taken.slice(0, left ? undefined : -1).map((x) => t.upgrades[x][0]).join(', ');
  const box = h('section', shelf.total > 1 ? 'card pick twice' : 'card pick', stage, h('div', 'mt-offers', shelf.total > 1 ? h('p', 'mt-more', more || '\u00a0') : null, ...tiles));
  if (!locked && left) box.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') lookAt(initial, null); });
  return dress(box, seat, col, here);
}

/** Whom it waits for, once somebody is ready. On a device of one's own only when one is ready oneself, until then it says what to do. */
function waitsText(s: State): string {
  const all = choosers(s), { left } = s.frame.pick!, late = all.filter((i) => left[i]);
  if (!late.length || late.length === all.length || (s.online && late.some((i) => s.online!.local(s.owners[i] ?? '')))) return '';
  return waitsFor(late.map((i) => nameOf(s, i)));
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

/** Draws player-coloured threads from each tank's highlighted red part to the pin of its selected or taken tile */
export function updateThreads(root: HTMLElement): void {
  const box = root.classList.contains('pick') ? root : root.querySelector<HTMLElement>('.box.pick');
  const svg = box?.querySelector<SVGSVGElement>('.mt-threads svg');
  if (!box || !svg) return;
  if (getComputedStyle(svg.parentElement!).display === 'none') return;
  const boxRect = box.getBoundingClientRect();
  if (boxRect.width < 1 || boxRect.height < 1) return;
  const sx = box.offsetWidth / boxRect.width, sy = box.offsetHeight / boxRect.height;
  svg.setAttribute('viewBox', `0 0 ${box.offsetWidth} ${box.offsetHeight}`);
  svg.replaceChildren();
  const solo = !!box.querySelector('.cards.solo');
  for (const col of Array.from(box.querySelectorAll<HTMLElement>('.card.pick:not(.mt-big-col)'))) {
    const canvas = col.querySelector<HTMLCanvasElement>('canvas.tank');
    if (!canvas || !canvas.dataset.spotX || !canvas.dataset.spotY) continue;
    const hover = canvas.dataset.hoverSlot;
    const target = (hover !== undefined ? col.querySelector<HTMLElement>(`.mt-tile[data-slot="${hover}"]`) : null)
      ?? col.querySelector<HTMLElement>('.mt-tile.at, .mt-tile.taken');
    if (!target) continue;
    const cr = canvas.getBoundingClientRect(), tr = target.getBoundingClientRect();
    if (cr.width < 1 || tr.width < 1) continue;
    const x0 = (cr.left - boxRect.left + Number(canvas.dataset.spotX) * cr.width) * sx;
    const y0 = (cr.top - boxRect.top + Number(canvas.dataset.spotY) * cr.height) * sy;
    const color = col.dataset.color || canvas.dataset.color || '#2b7de9';
    const tileLeft = (tr.left - boxRect.left) * sx;
    const tileRight = (tr.right - boxRect.left) * sx;
    const tileTop = (tr.top - boxRect.top) * sy;
    const taken = target.classList.contains('taken');
    const slot = Number(target.dataset.slot ?? 0);
    if (solo) {
      // Tank on left, tiles on right: arc cleanly from the red part directly to the pin at the tile's top-left corner
      const ex = tileLeft + 8, ey = tileTop - 10;
      const midX = (x0 + ex) / 2;
      const d = `M${x0.toFixed(1)} ${y0.toFixed(1)}C${(x0 + 80).toFixed(1)} ${(y0 - 30).toFixed(1)} ${(midX - 10).toFixed(1)} ${(ey - 25).toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
      appendThread(svg, color, d);
    } else {
      const ex = tileRight - 18, ey = tileTop - 3;
      if (taken || slot === 0) {
        const d = `M${x0.toFixed(1)} ${y0.toFixed(1)}C${(x0 + 24).toFixed(1)} ${(y0 + 75).toFixed(1)} ${(ex - 40).toFixed(1)} ${(ey - 75).toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
        appendThread(svg, color, d);
      } else {
        // Route cleanly down the right column margin so the thread never crosses the text of tiles above
        const edge = tileRight + 11;
        const d = `M${x0.toFixed(1)} ${y0.toFixed(1)}C${(edge + 8).toFixed(1)} ${(y0 + 24).toFixed(1)} ${(edge + 4).toFixed(1)} ${(ey - 80).toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
        appendThread(svg, color, d);
      }
    }
  }
}

export function pickScreen(s: State, act: Actions, cursorOf: (seat: number) => number): HTMLElement[] {
  initLook();
  const here = choosers(s), all = Array.from(new Set([...shelves.keys(), ...here])).sort((a, z) => a - z);
  // Online only the own cards, a phone would have to scroll past those of the others
  const own = all.filter((i) => (here.includes(i) ? s.online?.local(s.owners[i] ?? '') : shelves.get(i)!.mine)), seats = own.length ? own : all, b = s.frame.battle;
  const solo = seats.length === 1, many = seats.length > 4, big = !!s.frame.pick!.big;
  const missionTitle = t.missions[s.frame.mission - 1];
  const rimText = b
    ? (b.taker ? t.roundWin(b.round, t.teams[b.taker]) : t.roundDraw(b.round))
    : (missionTitle ? `${t.mission} ${s.frame.mission}: ${missionTitle}` : `${t.mission} ${s.frame.mission}`);
  const sign = lastSign(s), headline = h('header', 'mt-headline',
    h('h1', '', big ? t.chooseBig : t.choose),
    h('div', 'mt-meta', ...(b ? [pegs(b.teams, b.need, b.taker)] : []), watchPlate(clockText(s), t.waits(88))));
  // It comes with the last choice and has a place of its own, so that the page does not get wider in that moment
  const waits = waitsText(s), top = h('div', `mt-top${sign || waits ? ' last' : ''}${waits ? ' waits' : ''}`, brass('mt-rim', rimText), headline,
    sign || waits ? h('div', 'mt-last', waits ? h('span', 'mt-waits', waits) : null, sign ? holdKey(sign) : null) : null);
  if (big) {
    const cardsClass = solo ? 'cards big solo' : `cards big n${seats.length}`;
    const cards = h('div', cardsClass, ...seats.map((i) => bigColumn(s, i, cursorOf(i), act, solo, here.includes(i))));
    return [top, cards];
  }
  const cardsClass = solo ? 'cards solo' : many ? `cards many${seats.length > 6 ? '' : ' six'}` : 'cards';
  const cards = h('div', cardsClass, ...seats.map((i) => column(s, i, cursorOf(i), act, solo, many, here.includes(i))));
  const threads = !many ? (() => {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    return h('div', 'mt-threads', svg);
  })() : null;
  return [top, cards, ...(threads ? [threads] : [])];
}

export const pickKey = (s: State, cursorOf: (seat: number) => number): string =>
  JSON.stringify([s.online?.key(), s.frame.pick!.big, s.frame.pick!.left, s.frame.pick!.offers, s.frame.pick!.taken, choosers(s).map((i) => [i, cursorOf(i)]), s.visit?.revision, lastSign(s)]);
