/**
 * Building up a tank between the missions of a campaign: everybody at the same time. Each column has the own tank as it will
 * look with what is selected, what that changes, and the five parts with their three stages. The rows are the choices.
 * Nothing on this page changes its place or its size, whatever anybody does: every line has its room from the start.
 */
import { LAST_STAGE, firstParts, further, isStep, partOf, shutBy, type Parts, type StepId } from '../core/content';
import { kitOf } from '../core/frame';
import type { TankId, TeamId } from '../core/roster';
import type { NewWay } from '../core/shield';
import { button, h, lock, type Child } from './dom';
import { late } from './hold';
import { icon, stepIcon } from './icons';
import { Pad } from './input';
import { brass, initLook, keyCap, pennant, pin, plinth } from './parts';
import { choosers, nameOf, seatsHere, threads, topOf, valueLabels } from './pick';
import { card } from './preview';
import { colorOf, type Actions, type State } from './state';
import { TANK_NAMES, language, t } from './texts';
import { changesOf, stepAt, type Change } from './values';

/** What this page remembers about a seat: whoever leaves keeps their place for as long as it is there */
interface Shelf { parts: Parts; /** The most choices it has had */ total: number; name: string; color: string; tank: TankId; team: TeamId | null; mine: boolean }
const shelves = new Map<number, Shelf>();
/** The seats that look at all three stages of a part */
const looking = new Set<number>();
/** The next page begins anew. A pause in between is still the same one. */
export function forgetBuilding(): void { if (shelves.size) shelves.clear(); if (looking.size) looking.clear(); }
export function toggleDetails(seat: number): void { if (!looking.delete(seat)) looking.add(seat); }

export const isBuilding = (s: State): boolean => s.game.mode === 'campaign';
const steps = (all: readonly string[] | undefined): StepId[] => (all ?? []).filter(isStep);

function shelve(s: State, seat: number): void {
  const pick = s.frame.pick!, crew = s.frame.crew?.[seat], tank = crew?.tank ?? 'sherman';
  shelves.set(seat, {
    parts: kitOf(s.frame, seat).parts ?? firstParts(tank), total: Math.max(shelves.get(seat)?.total ?? 0, (pick.left[seat] ?? 0) + (pick.taken[seat]?.length ?? 0)),
    name: nameOf(s, seat), color: colorOf(s, seat), tank, team: crew?.team ?? null, mine: !!s.online?.local(s.owners[seat] ?? ''),
  });
}

// ---- the small things

/** Three pieces of metal, those that are there are filled. next: the one that is looked at. */
const pips = (stage: number, next = -1): HTMLElement =>
  h('span', 'mt-pips', ...Array.from({ length: LAST_STAGE }, (_, i) => h('i', `m${i + 1}${i < stage ? ' in' : ''}${i === next ? ' next' : ''}`)));
const change = ({ fact, before, after }: Change): HTMLElement =>
  h('span', 'mt-fact', fact === 'weapon' ? null : h('small', '', t.build.facts[fact]), h('span', '', before), icon('arrow'), h('b', '', after));

/** What a seat looks at: the stage that would be next, or the one it has just taken */
interface Seen { id: StepId; from: Parts; taken: boolean }
/** The same parts without their last stage */
function without(parts: Parts, id: StepId): Parts {
  const { way, ...rest } = parts, stage = parts[partOf(id)] - 1, gone = partOf(id) === 'second' && !stage;
  return { ...rest, [partOf(id)]: stage, ...(way && !gone && { way }) };
}

/** The line below the tank: what it is called, what it does, and the one number that matters most */
function now(seat: number, { tank, color }: Shelf, seen: Seen | null, way: NewWay | undefined, take: (() => void) | null): HTMLElement {
  const box = (css: string, ...inside: Child[]): HTMLElement => h('div', `mt-tile mt-now${css}`, ...inside);
  if (!seen) return box(' none', h('strong', '', t.nothing));
  const at = stepAt(seen.from, seen.id, way), [title, line] = t.build.steps[seen.id][at]!, [main] = changesOf(tank, seen.from, seen.id, valueLabels(), language, way);
  const go = take && button(`build${seat}`, take, 'mt-tile mt-btn mt-take', t.build.take);
  if (go) go.dataset.foreign = '';
  return box(seen.taken ? ' done' : '',
    icon(stepIcon(seen.id, seen.from[partOf(seen.id)])),
    h('div', 'mt-now-copy', h('strong', '', title), h('p', '', line), h('div', 'mt-facts', main ? change(main) : null)),
    pin(color), go && late(go), seen.taken ? brass('mt-ready', icon('tick'), t.ready) : null);
}

/** All three stages of a part, over the tank */
function details({ tank, parts }: Shelf, seen: Seen, way: NewWay | undefined): HTMLElement {
  const { id } = seen, part = partOf(id), first = part === 'second' ? 0 : firstParts(tank)[part], has = parts[part];
  let at: Parts = { ...seen.from, [part]: first };
  const rows = Array.from({ length: LAST_STAGE }, (_, i) => {
    const [title, line] = t.build.steps[id][stepAt({ ...at, [part]: i }, id, way)]!, all = i < first ? [] : changesOf(tank, at, id, valueLabels(), language, way).filter((c) => c.fact !== 'weapon');
    if (i >= first) at = further(at, id);
    return h('li', i < has ? 'in' : '', h('i', `m${i + 1}`), h('div', '', h('strong', '', title), all.length ? h('div', 'mt-facts', ...all.map(change)) : h('p', '', line)));
  });
  return h('div', 'mt-details', h('h2', '', t.build.parts[id]), h('ol', '', ...rows));
}

// ---- one seat

interface Turn { left: number; taken: StepId[]; offers: StepId[]; at: number; locked: boolean }

function column(s: State, seat: number, cursor: number, act: Actions, select: (seat: number, index: number) => void, solo: boolean, here: boolean): HTMLElement {
  const pick = s.frame.pick!, shelf = shelves.get(seat)!, { parts, tank, team, color, name } = shelf, way = s.frame.shield as NewWay | undefined;
  const offers = here ? steps(pick.offers[seat]) : [];
  const turn: Turn = { left: here ? pick.left[seat] ?? 0 : 0, taken: here ? steps(pick.taken[seat]) : [], offers, at: Math.min(cursor, offers.length - 1), locked: !here || !!(s.online && !s.online.local(s.owners[seat] ?? '')) };
  // Whoever has left and come back may begin with another tank
  const took = turn.taken[turn.taken.length - 1], last = took && parts[partOf(took)] ? took : undefined, wants = turn.left ? turn.offers[turn.at] : undefined;
  const seen: Seen | null = wants ? { id: wants, from: parts, taken: false } : last ? { id: last, from: without(parts, last), taken: true } : null;
  const model = card(tank, team, color, { upgrade: seen ? partOf(seen.id) : null, seat, pick: true, large: solo, built: wants ? further(parts, wants) : parts, coat: s.frame.crew?.[seat]?.coat ?? null });

  const back = turn.taken.length && !turn.locked ? (): void => act.unchoose(seat) : null;
  // A device that moves by itself is not led by a mouse that somebody has bumped into
  const pointed = !(s.seats[seat] instanceof Pad);
  const row = (id: StepId, half: boolean): HTMLElement => {
    const nr = turn.left ? turn.offers.indexOf(id) : -1, at = nr >= 0 && nr === turn.at, stage = parts[partOf(id)], own = last === id && !turn.left, shut = nr >= 0 ? null : shutBy(parts, id, s.frame.mission);
    const why = shut === 'boss' ? t.build.boss : shut === 'full' ? t.build.full : '';
    const inside = [icon(stepIcon(id, Math.max(0, stage - 1))), h('span', 'mt-part', h('strong', '', t.build.parts[id]), why ? h('small', '', why) : null), half ? null : pips(stage, at ? stage : -1)];
    const css = `mt-tile mt-step${half ? ' half' : ''}${at ? ' at' : ''}${own ? ' taken' : ''}${nr < 0 && !own ? ' shut' : ''}`;
    if (own && back) {
      const b = button(`taken${seat}`, back, css, ...inside);
      b.dataset.foreign = '';
      return b;
    }
    if (nr < 0) return h('div', css, ...inside);
    let finger = false;
    // A finger looks first and builds with the second tap. A mouse has looked by being there.
    const b = button(`offer${seat}-${nr}`, () => { if (finger && !at) select(seat, nr); else act.choose(seat, nr); }, css, ...inside);
    b.addEventListener('pointerdown', (e) => { finger = e.pointerType === 'touch'; });
    if (!turn.locked) b.addEventListener('pointermove', (e) => { if (pointed && !at && e.pointerType !== 'touch' && (e.movementX || e.movementY)) select(seat, nr); });
    b.dataset.foreign = '';
    b.dataset.step = id;
    return late(b);
  };
  // As long as nobody has decided for one of its two ways, the second weapon shows both
  const split = !parts.second;
  const rows = [row('tracks', false), row('gun', false), row('loader', false), split ? h('div', 'mt-two', row('rockets', true), row('grenades', true)) : row(parts.way ?? 'rockets', false), row('hull', false)];

  const sign = s.seats[seat]?.labels.more, open = looking.has(seat) && !!seen;
  const more = button(`details${seat}`, () => { toggleDetails(seat); }, `mt-tile mt-btn mt-more-btn${open ? ' on' : ''}`, sign ? keyCap(sign) : null, h('span', '', t.build.details));
  more.dataset.foreign = '';
  const box = h('section', 'card pick mt-build',
    h('div', 'mt-look',
      h('div', 'mt-stage', h('div', 'mt-stage-id', pennant(seat, name, color), plinth(TANK_NAMES[tank], team)), h('div', 'model', model)),
      now(seat, shelf, seen, way, wants && !turn.locked ? () => act.choose(seat, turn.at) : null),
      open ? details(shelf, seen, way) : null,
      more),
    h('div', 'mt-steps', // Whoever came later has more than one to choose. The line is there for everybody, so that nothing moves when somebody takes a seat meanwhile.
      h('p', 'mt-more', shelf.total > 1 && turn.left ? t.more(turn.left) : '\u00a0'), ...rows));
  box.dataset.seat = String(seat);
  box.dataset.color = color;
  box.style.setProperty('--seat', color);
  if (!here) box.classList.add('gone');
  return turn.locked ? lock(box) : box;
}

/** The tanks of those who choose on a device of their own: what they have built so far */
function other(s: State, seat: number, here: boolean): HTMLElement {
  const { tank, team, color, name, parts } = shelves.get(seat)!, ready = here && !s.frame.pick!.left[seat];
  const e = h('div', `mt-other${here ? '' : ' gone'}`,
    h('div', 'model', card(tank, team, color, { seat, pick: true, built: parts, coat: s.frame.crew?.[seat]?.coat ?? null })),
    h('div', 'mt-other-copy', h('em', '', name),
      h('span', 'mt-five', ...(['tracks', 'gun', 'loader', parts.way ?? 'rockets', 'hull'] as const).map((id) => h('i', `m${parts[partOf(id)]}`, icon(stepIcon(id, Math.max(0, parts[partOf(id)] - 1)))))),
    ready ? icon('tick', 'mt-other-ready') : null));
  e.style.setProperty('--seat', color);
  e.dataset.other = String(seat);
  return e;
}

export function buildScreen(s: State, act: Actions, cursorOf: (seat: number) => number, select: (seat: number, index: number) => void): HTMLElement[] {
  initLook();
  const { here, all, seats } = seatsHere(s, shelves), solo = seats.length === 1, others = all.filter((i) => !seats.includes(i));
  for (const i of here) shelve(s, i);
  const cards = h('div', solo ? 'cards build one' : `cards build n${seats.length}`, ...seats.map((i) => column(s, i, cursorOf(i), act, select, solo, here.includes(i))));
  return [topOf(s, t.build.title), cards, ...(others.length ? [h('div', 'mt-others', ...others.map((i) => other(s, i, here.includes(i))))] : []), threads()];
}

export const buildKey = (s: State, cursorOf: (seat: number) => number): string =>
  JSON.stringify([s.online?.key(), s.frame.pick!.left, s.frame.pick!.offers, s.frame.pick!.taken, choosers(s).map((i) => [i, cursorOf(i), kitOf(s.frame, i).parts, s.seats[i]?.labels.more]), Array.from(looking), s.visit?.revision]);
