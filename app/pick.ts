/**
 * Choosing an improvement between missions and rounds: everybody at the same time on the open map table, with wooden tiles,
 * brass plates, pennants, dark-wood plinths and a player-coloured thread from the red tank part to the selected tile.
 * After a campaign boss (`pick.big`), shows two large A-or-B cards side by side with the tank and red part on each.
 */
import { TANKS, type UpgradeId } from '../core/content';
import { buildAt } from '../core/upgrades';
import { button, h, lock, type Child } from './dom';
import { coreOf } from './game';
import { held, holdKey, type Sign } from './hold';
import { icon } from './icons';
import { appendThread, brass, emptySlot, initLook, pegs, pennant, pin, plinth, watchPlate } from './parts';
import { card } from './preview';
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

/** Remember which slot (0..2) and formatted before/after values a seat saw so a taken tile keeps its exact layout */
const chosenSlot = new Map<number, number>();
const shownPair = new Map<string, [string, string]>();
export function forgetPickSlots(): void {
  if (chosenSlot.size) chosenSlot.clear();
  if (shownPair.size) shownPair.clear();
}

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

function tileContent(id: UpgradeId, before: string, after: string, compactHead: boolean): Child[] {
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

function takenTile(seat: number, taken: readonly UpgradeId[], color: string, many: boolean): HTMLElement[] {
  if (!taken.length) return [h('div', 'mt-nothing', t.nothing)];
  const id = taken[taken.length - 1]!;
  const [title, line] = t.upgrades[id];
  const note = taken.length > 1 ? taken.map((x) => t.upgrades[x][0]).join(', ') : line;
  const keepAt = chosenSlot.get(seat) ?? 1;
  const body = many
    ? [icon(id), h('strong', '', title), h('span', '', note)]
    : [h('div', 'mt-offer-body', icon(id), h('div', 'mt-offer-copy', h('strong', '', title), h('span', '', note)))];
  const tile = h('div', 'mt-tile mt-offer taken',
    ...body,
    pin(color),
    brass('mt-ready', icon('tick'), t.ready));
  tile.dataset.slot = String(keepAt);
  const hPx = many ? 92 : 144;
  return [0, 1, 2].map((i) => (i === keepAt ? tile : emptySlot(308, hPx, seat * 3 + i + 2)));
}

/** Big boss choice: two large cards side by side, each with the tank and that card's changed part painted red */
function bigColumn(s: State, seat: number, cursor: number, act: Actions, solo: boolean): HTMLElement {
  const pick = s.frame.pick!, offers = pick.offers[seat] ?? [], build = buildAt(coreOf(s.game), seat), color = colorOf(s, seat);
  const crew = s.frame.crew?.[seat], tank = crew?.tank ?? 'sherman', team = crew?.team ?? null;
  const left = pick.left[seat] ?? 0, taken = pick.taken[seat] ?? [];
  const locked = !!(s.online && !s.online.local(s.owners[seat] ?? ''));
  const at = offers.length ? Math.min(cursor, offers.length - 1) : 0;
  if (left && offers.length) chosenSlot.set(seat, at);
  const labels = valueLabels();

  const makeBigCard = (id: UpgradeId, i: number, isTaken: boolean): HTMLElement => {
    const remembered = isTaken ? shownPair.get(`${seat}|${id}`) : undefined;
    const [rawBefore, rawAfter] = valuesOf(id, build ?? TANKS[tank]);
    let [before, after] = remembered ?? formatPair(rawBefore, rawAfter, labels, language, id);
    if (isTaken && before === after) [before, after] = formatPair(...valuesOf(id, TANKS[tank]), labels, language, id);
    if (!isTaken) shownPair.set(`${seat}|${id}`, [before, after]);
    const [title, line] = t.upgrades[id];
    const preview = card(tank, team, color, { upgrade: id, seat: seat * 10 + i, pick: true, large: solo });
    const change = changeRow(id, before, after);
    const head = h('div', 'mt-big-head', icon(id), h('div', 'mt-big-copy', h('strong', '', title), h('span', '', line)));
    if (isTaken) {
      return h('div', 'mt-tile mt-big-card taken',
        h('div', 'mt-big-model', preview),
        head,
        change,
        pin(color),
        brass('mt-ready', icon('tick'), t.ready));
    }
    const b = button(`offer${seat}-${i}`, () => { chosenSlot.set(seat, i); act.choose(seat, i); },
      i === at ? 'mt-tile mt-big-card offer at' : 'mt-tile mt-big-card offer',
      h('div', 'mt-big-model', preview),
      head,
      change,
      i === at ? pin(color) : null);
    b.dataset.foreign = '';
    b.dataset.slot = String(i);
    return isLast(s) ? held(b) : b;
  };

  let body: HTMLElement[];
  if (left) {
    body = offers.map((id, i) => makeBigCard(id, i, false));
  } else if (taken.length) {
    const keepAt = Math.min(1, chosenSlot.get(seat) ?? 0), id = taken[taken.length - 1]!;
    body = [0, 1].map((i) => (i === keepAt ? makeBigCard(id, i, true) : emptySlot(460, 340, seat * 3 + i + 5)));
  } else {
    body = [h('div', 'mt-nothing', t.nothing)];
  }

  const header = h('div', 'mt-big-who', pennant(seat, nameOf(s, seat), color), plinth(TANK_NAMES[tank], team));
  const box = h('section', 'card pick mt-big-col', header, h('div', 'mt-big-offers', ...body));
  box.dataset.seat = String(seat);
  box.dataset.color = color;
  box.style.setProperty('--seat', color);
  return locked ? lock(box) : box;
}

function column(s: State, seat: number, cursor: number, act: Actions, solo: boolean, many: boolean): HTMLElement {
  const pick = s.frame.pick!, offers = pick.offers[seat] ?? [], build = buildAt(coreOf(s.game), seat), color = colorOf(s, seat);
  const crew = s.frame.crew?.[seat], tank = crew?.tank ?? 'sherman', team = crew?.team ?? null;
  const left = pick.left[seat] ?? 0, taken = pick.taken[seat] ?? [];
  const locked = !!(s.online && !s.online.local(s.owners[seat] ?? ''));
  const at = offers.length ? Math.min(cursor, offers.length - 1) : 0;
  if (left && offers.length) chosenSlot.set(seat, at);
  const initial: UpgradeId | null = left ? (offers[at] ?? null) : (taken.length ? taken[taken.length - 1]! : null);
  const preview = card(tank, team, color, { upgrade: initial, seat, pick: true, large: solo });
  const labels = valueLabels();
  const lookAt = (id: UpgradeId | null, slot: number | null): void => {
    if (id) preview.dataset.upgrade = id;
    else delete preview.dataset.upgrade;
    if (slot !== null) preview.dataset.hoverSlot = String(slot);
    else delete preview.dataset.hoverSlot;
    const box = preview.closest<HTMLElement>('.box.pick');
    if (box) updateThreads(box);
  };
  const offer = (id: UpgradeId, i: number): HTMLElement => {
    const [rawBefore, rawAfter] = valuesOf(id, build ?? TANKS[tank]);
    const [before, after] = formatPair(rawBefore, rawAfter, labels, language, id);
    const b = button(`offer${seat}-${i}`, () => { chosenSlot.set(seat, i); act.choose(seat, i); },
      i === at ? 'mt-tile mt-offer offer at' : 'mt-tile mt-offer offer',
      ...tileContent(id, before, after, many),
      i === at ? pin(color) : null);
    b.dataset.foreign = '';
    b.dataset.slot = String(i);
    if (isLast(s)) held(b);
    if (!locked) {
      b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') lookAt(id, i); });
      b.addEventListener('focus', () => lookAt(id, i));
    }
    return b;
  };
  const stage = h('div', 'mt-stage',
    h('div', 'mt-stage-id', pennant(seat, nameOf(s, seat), color), plinth(TANK_NAMES[tank], team)),
    h('div', 'model', preview));
  const list = h('div', 'mt-offers',
    ...(left ? [...(left > 1 ? [h('p', 'mt-more', t.more(left - 1))] : []), ...offers.map(offer)]
      : takenTile(seat, taken, color, many)));
  const box = h('section', 'card pick', stage, list);
  box.dataset.seat = String(seat);
  box.dataset.color = color;
  if (!locked && left) box.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') lookAt(initial, null); });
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
  // Online only the own cards, a phone would have to scroll past those of the others
  const all = choosers(s), own = all.filter((i) => s.online?.local(s.owners[i] ?? '')), seats = own.length ? own : all, b = s.frame.battle;
  const solo = seats.length === 1, many = seats.length > 4, big = !!s.frame.pick!.big;
  const missionTitle = t.missions[s.frame.mission - 1];
  const rimText = b
    ? (b.taker ? t.roundWin(b.round, t.teams[b.taker]) : t.roundDraw(b.round))
    : (missionTitle ? `${t.mission} ${s.frame.mission}: ${missionTitle}` : `${t.mission} ${s.frame.mission}`);
  const sign = lastSign(s), headline = h('header', 'mt-headline',
    h('h1', '', big ? t.chooseBig : t.choose),
    h('div', 'mt-meta', ...(sign ? [holdKey(sign)] : []), ...(b ? [pegs(b.teams, b.need, b.taker)] : []), watchPlate(clockText(s))));
  const top = h('div', 'mt-top', brass('mt-rim', rimText), headline);
  if (big) {
    const cardsClass = solo ? 'cards big solo' : `cards big n${seats.length}`;
    const cards = h('div', cardsClass, ...seats.map((i) => bigColumn(s, i, cursorOf(i), act, solo)));
    return [top, cards];
  }
  const cardsClass = solo ? 'cards solo' : many ? `cards many${seats.length > 6 ? '' : ' six'}` : 'cards';
  const cards = h('div', cardsClass, ...seats.map((i) => column(s, i, cursorOf(i), act, solo, many)));
  const threads = !many ? (() => {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    return h('div', 'mt-threads', svg);
  })() : null;
  return [top, cards, ...(threads ? [threads] : [])];
}

export const pickKey = (s: State, cursorOf: (seat: number) => number): string =>
  JSON.stringify([s.online?.key(), s.frame.pick!.big, s.frame.pick!.left, s.frame.pick!.offers, s.frame.pick!.taken, choosers(s).map(cursorOf), s.visit?.revision, lastSign(s)]);
