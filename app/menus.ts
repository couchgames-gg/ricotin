/**
 * What a device does in the menus. One leads: it goes over every button of the screen. The others move on their own card
 * only, so that everybody can choose at the same time.
 */
import { coreOf, isOver, rests } from './game';
import { Pad, isDown, listen, type Device, type Direction } from './input';
import { buttons, focus, justShown, layer } from './layer';
import { steps } from './dom';
import { keepEscape } from './fullscreen';
import { begin, drawHeld, drawLate, Hold, isHeld, nudge } from './hold';
import { isBuilding, toggleDetails } from './build';
import { choosers } from './pick';
import { allReady, isReady, wouldBegin } from './ready';
import { S, act, claim, covered, desk, inGame, inMenu, leader, present, sit, sound, thumbs, togglePause } from './session';

export interface Press { dir: Direction | null; ok: boolean; back: boolean; start: boolean; /** More about what is selected */ more: boolean; fire: boolean; /** Still down */ oking: boolean; starting: boolean }

const picking = (): boolean => S.screen === 'play' && coreOf(S.game).phase === 'pick';

// ---- what is held

/** Whether the button of a press is still down */
type Still = () => boolean;
/** selected: it only counts as long as the selection is on this button */
interface Holding { id: string; still: Still; hold: Hold; selected: boolean }
/** Everybody can hold something, by device */
const holding = new Map<Device, Holding>();
/** What the devices say in this picture. Whoever says nothing holds nothing. */
const said = new Map<Device, Press>();
const holdOn = (d: Device, id: string, still: Still, selected = false): void => { holding.set(d, { id, still, hold: new Hold(), selected }); };
const byId = (id: string): HTMLElement | null => layer.querySelector<HTMLElement>(`button[data-hold][data-id="${id}"]`);

/** Once for every picture, after its screen is there */
export function followHolds(ms: number): void {
  let done: HTMLElement | null = null;
  for (const [d, h] of Array.from(holding)) {
    const b = byId(h.id);
    // Somebody has joined, or is not ready any more
    if (h.id === 'start' && S.screen === 'setup' && d !== leader() && !allReady(S)) { holding.delete(d); continue; }
    if (covered || !b || (h.selected && S.steering && focus.current !== b)) { holding.delete(d); continue; }
    const now = h.hold.step(h.still(), ms);
    if (now === 'on') continue;
    holding.delete(d);
    if (now === 'done') done = b; else nudge(b, b.querySelector('.mt-hold') ?? layer.querySelector('.mt-hold'));
  }
  said.clear();
  drawLate(layer);
  if (done) holding.clear();
  for (const b of Array.from(layer.querySelectorAll<HTMLElement>('button[data-hold]'))) drawHeld(b, Math.max(0, ...Array.from(holding.values(), (h) => (h.id === b.dataset.id ? h.hold.share : 0))));
  if (done) begin(done);
}

/** Presses the selected button. Where nothing is shown as selected, it is the first one. */
function press(d: Device, still: Still): void {
  const at = S.steering ? focus.current : buttons().find((b) => b.dataset.first !== undefined) ?? buttons()[0];
  // Online the first button of somebody who does not lead may be the way out: only what says so, or is selected
  if (S.online && !S.steering && !(at as HTMLElement | undefined | null)?.dataset.first && !S.online.leads) return;
  if (!at) return;
  if (isHeld(at)) holdOn(d, (at as HTMLElement).dataset.id!, still, true);
  else (at as HTMLElement).click();
}
function move(dir: Direction): void {
  S.steering = true;
  focus.move(dir);
}
function back(): void {
  if (S.online?.blocked) return;
  if (S.asking) { S.asking = false; return; }
  if (S.asks.length) return act.absent();
  if (S.screen === 'pause') return act.goOn();
  if (S.screen === 'setup') act.toTitle();
}

// ---- the setup

const seatOf = (d: Device): number => S.seats.indexOf(d);
const rows = (seat: number): HTMLElement[] => Array.from(layer.querySelectorAll<HTMLElement>(`button[data-own="${seat}"]`));
export const cursorOf = (id: string): number => S.cursors.get(id) ?? 0;

/** Whoever is ready, or not any more: where the selection is then */
let onto: { seat: number; ready: boolean } | null = null;
/** Takes what is on the card, or takes that back */
function setReady(d: Device, on: boolean): void {
  const seat = seatOf(d);
  act.ready(seat, on);
  if (d === leader()) onto = { seat, ready: on };
  else S.cursors.set(d.id, 0);
}
/** The button that confirms, on the own card. It never changes what is chosen. Whoever is the last one, or alone, just keeps holding. */
function confirm(d: Device, still: Still): void {
  if (!isReady(S, seatOf(d))) setReady(d, true);
  if (!allReady(S)) return;
  if (wouldBegin(S)) holdOn(d, 'start', still); else act.start();
}

/** Marks on the cards where those who do not lead are */
export function drawCursors(): void {
  if (onto && S.screen === 'setup') {
    const { seat, ready } = onto, to = ready ? layer.querySelector<HTMLElement>(`[data-id="ready${seat}"]`) : rows(seat)[0];
    if (to) focus.set(to);
  }
  onto = null;
  for (const e of layer.querySelectorAll('.theirs')) e.classList.remove('theirs');
  if (S.screen !== 'setup' || S.asking) return;
  const lead = leader();
  S.seats.forEach((d, i) => { if (d && d !== lead && !isReady(S, i) && !(S.online && !rows(i)[0])) rows(i)[cursorOf(d.id)]?.classList.add('theirs'); });
}

function onCard(d: Device, i: Press, still: Still): void {
  const seat = seatOf(d), ready = isReady(S, seat);
  if (i.back && ready && !justShown()) return setReady(d, false);
  const mine = rows(seatOf(d)), at = Math.min(cursorOf(d.id), mine.length - 1), row = mine[at];
  // One press costs nobody their seat: the card asks, and staying is selected. In a visit the lobby gives the seats.
  if (i.back && !S.visit && !justShown()) {
    S.cursors.set(d.id, 0);
    if (!S.leaving.delete(d.id)) S.leaving.add(d.id);
    return;
  }
  // Giving up the seat is asked about on the card
  if (row && S.leaving.has(d.id)) { if (i.ok && !justShown()) return row.click(); }
  else if (i.ok && !justShown()) return confirm(d, still);
  if (!row || ready) return;
  if (i.dir === 'up' || i.dir === 'down') S.cursors.set(d.id, Math.max(0, Math.min(mine.length - 1, at + (i.dir === 'up' ? -1 : 1))));
  if (i.dir === 'left') steps.get(row)?.(-1);
  if (i.dir === 'right') steps.get(row)?.(1);
}
const ownSpin = (d: Device): HTMLElement | null => (focus.current?.dataset.own === String(seatOf(d)) ? focus.current : null);
function leading(d: Device, i: Press, still: Still): void {
  if (i.dir) {
    const own = ownSpin(d);
    // Left and right of the own card change what is on it, everywhere else they move
    if (own && (i.dir === 'left' || i.dir === 'right')) { S.steering = true; steps.get(own)?.(i.dir === 'left' ? -1 : 1); } else move(i.dir);
  }
  if (justShown()) return;
  // Nothing is shown as selected yet: the own card comes first
  const at = S.steering ? focus.current : buttons().find((b) => b.dataset.first !== undefined);
  if (i.ok && at?.dataset.own === String(seatOf(d))) confirm(d, still);
  else if (i.ok) press(d, still);
  if (i.back && isReady(S, seatOf(d))) setReady(d, false);
  else if (i.back) back();
}

// ---- the choices

const chosen = new Map<number, number>();
function choosing(d: Device, i: Press): void {
  const seat = seatOf(d);
  if (seat < 0 || justShown() || !choosers(S).includes(seat) || !S.frame.pick) return;
  if (i.more && isBuilding(S)) return toggleDetails(seat);
  // What was taken last can be taken back, until it goes on
  if (i.back && S.frame.pick.taken[seat]?.length) { chosen.delete(seat); return act.unchoose(seat); }
  if (!S.frame.pick.left[seat]) return;
  // Each offer has a row of its own there, and the two ways of the second weapon share one
  const key = `pick${seat}`, count = S.frame.pick.offers[seat]!.length, at = Math.min(cursorOf(key), count - 1);
  if (i.dir) S.cursors.set(key, (at + (i.dir === 'up' || i.dir === 'left' ? count - 1 : 1)) % count);
  // One press, one choice: with two to make the second one is not taken by a double press
  if (!i.ok || performance.now() - (chosen.get(seat) ?? 0) < 400) return;
  chosen.set(seat, performance.now());
  act.choose(seat, at);
}

// ---- every device

/** true: the press has been used to sit down. A controller joins with the button that confirms. */
function join(d: Device, i: Press): boolean {
  // Any button will do, only the left one says that somebody is not there. Whoever pressed a moment ago has not read yet who is meant.
  if (S.asks.length) return d instanceof Pad && !S.seats.includes(d) && !i.back && !i.dir && (i.ok || i.fire || i.more || i.start) && !justShown() && claim(d, true);
  // Not with the trigger in a menu: whoever still shoots there does not mean a seat
  const asks = d === desk || d === thumbs ? i.fire : i.ok || (i.fire && !inMenu());
  if (S.visit || !asks || S.seats.includes(d)) return false;
  if (S.screen === 'title' || S.screen === 'setup') return !S.asking && sit(d);
  // At the end of the campaign only in its pause: whoever has loaded the page again takes their tank back there
  return !(S.screen === 'pause' ? isOver(S.game) : rests(S.game)) && claim(d);
}

/** From the setup, wherever the selection is */
function beginSetup(d: Device, still: Still): void {
  if (byId('start')) holdOn(d, 'start', still); else act.start();
}

/** Start: the same as pressing the button that goes on */
function start(d: Device, still: Still): void {
  if (S.screen === 'title') { sit(d); return press(d, still); }
  if (S.screen === 'setup') {
    if (S.asking) return press(d, still);
    // Start is a way to sit down as well, otherwise the own tank would be missing
    if (!S.visit && !S.seats.includes(d) && present().length) { sit(d); return; }
    // Nobody was there: the press that sits down begins nothing as well
    if (sit(d)) return;
    // Whoever leads begins from everywhere, also without waiting. For everybody else it is the button that confirms.
    if (d === leader()) return beginSetup(d, still);
    return S.leaving.has(d.id) ? undefined : confirm(d, still);
  }
  if (rests(S.game)) return justShown() ? undefined : press(d, still);
  if (S.asks.length) return void join(d, { ...NONE, start: true });
  if (!S.visit) claim(d);
  togglePause();
}

/** The question at which somebody has gone to the buttons */
let chooses = -1;

/** Who a press comes from. Online the keyboard speaks for a person. */
const from = (d: Device): Device => S.online?.as(d) ?? d;

/** key: how a press of the keyboard says that it goes on. Everything else is asked with every picture. */
export function handle(by: Device, i: Press, key?: Still): void {
  const d = from(by), still = key ?? ((): boolean => !!said.get(by)?.[i.start ? 'starting' : 'oking']);
  if (!key) said.set(by, i);
  // Whoever moves on does not mean it any more
  if (i.dir || i.back) holding.delete(d);
  // Whoever holds a controller needs to see which button is theirs
  if (by !== thumbs && (i.start || i.ok || i.dir || (by !== desk && i.fire))) S.steering = true;
  if (S.online?.blocked) {
    if (i.dir) move(i.dir);
    if (i.ok && !justShown()) press(d, still);
    return;
  }
  if (i.start) return start(d, still);
  if (join(d, i) || !inMenu()) return;
  if (picking()) return choosing(d, i);
  if (S.screen === 'setup' && !S.asking) {
    const lead = leader();
    if (S.online ? lead !== d : lead && lead !== d) return S.seats.includes(d) ? onCard(d, i, still) : undefined;
    return leading(d, i, still);
  }
  if (S.asks.length && d instanceof Pad && !i.back) {
    if (i.dir && S.seats.includes(d)) chooses = S.asks[0]!;
    // Nothing is selected until somebody who has their controller moves there: a press too many sends nobody away
    if (chooses !== S.asks[0]) { S.steering = false; return; }
  }
  if (i.dir) move(i.dir);
  if (i.ok && !justShown()) press(d, still);
  if (i.back && !justShown()) back();
}

// ---- keyboard and mouse

const WAYS: Partial<Record<string, Direction>> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const NONE: Press = { dir: null, ok: false, back: false, start: false, more: false, fire: false, oking: false, starting: false };

/** Space and J are fire as well: somebody without a seat takes one with them, where others sit already or a seat is free */
function sitsWithFire(): boolean {
  if (S.visit || S.seats.includes(desk)) return false;
  if (S.screen === 'title' || S.screen === 'setup') return S.seats.length > 0;
  return S.screen === 'pause' && Array.from({ length: S.seats.length }, (_, i) => i).some((i) => !S.seats[i]);
}

function key(code: string, repeat: boolean): boolean {
  const way = WAYS[code];
  const still = (): boolean => isDown(code);
  if (way) handle(desk, { ...NONE, dir: way }, still);
  // Escape is the pause there
  if (code === 'Backspace' && !repeat && picking()) { handle(desk, { ...NONE, back: true }, still); return true; }
  if (code === 'KeyR' && !repeat) handle(desk, { ...NONE, more: true }, still);
  const enter = code === 'Enter' || code === 'NumpadEnter', fire = code === 'Space' || code === 'KeyJ';
  if (!enter && !fire) return false;
  if (repeat || (fire && sitsWithFire())) return true;
  if (fire && justShown()) return true;
  handle(desk, { ...NONE, ok: true }, still);
  return true;
}

export function listenToKeys(): void {
  listen((code) => {
    sound.unlock();
    if (covered) return;
    const keys: Record<string, () => void> = {
      Escape: () => (S.screen === 'setup' || S.asking ? back() : togglePause()),
      KeyP: () => togglePause(), KeyM: act.toggleSound,
      // Fullscreen belongs to the lobby
      ...(S.visit ? {} : { KeyF: act.toggleFull }),
    };
    keys[code]?.();
  }, () => { S.steering = false; (document.activeElement as HTMLElement | null)?.blur(); });
  // After listen(): what a button does forgets the press, so the key that confirms never fires as well
  addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || covered || !inMenu()) return;
    // Or the browser presses a button that has the focus a second time
    if (key(ev.code, ev.repeat)) ev.preventDefault();
  });
  // Firefox presses a focused button when Space is let go
  addEventListener('keyup', (ev) => { if (ev.code === 'Space') ev.preventDefault(); });
  /** Whoever goes through the buttons with Tab */
  layer.addEventListener('focusin', (ev) => { S.steering = true; focus.set(ev.target as HTMLElement); });
  /** Escape or the browser has ended fullscreen, not F or the button: a running game waits */
  keepEscape(() => { if (!S.visit && inGame() && S.screen === 'play') togglePause(); });
}
