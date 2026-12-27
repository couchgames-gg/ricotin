/**
 * What a device does in the menus. One leads: it goes over every button of the screen. The others move on their own card
 * only, so that everybody can choose at the same time.
 */
import { isOver, coreOf } from './game';
import { listen, type Device, type Direction } from './input';
import { buttons, focus, justShown, layer } from './layer';
import { steps } from './dom';
import { keepEscape } from './fullscreen';
import { choosers } from './pick';
import { S, act, claim, covered, desk, inGame, inMenu, leader, present, sit, sound, standUp, thumbs, togglePause } from './session';

export interface Press { dir: Direction | null; ok: boolean; back: boolean; start: boolean; fire: boolean }

const picking = (): boolean => S.screen === 'play' && coreOf(S.game).phase === 'pick';

/** Presses the selected button. Where nothing is shown as selected, it is the first one. */
function press(): void {
  const at = S.steering ? focus.current : buttons().find((b) => b.dataset.first !== undefined) ?? buttons()[0];
  // Online the first button of somebody who does not lead may be the way out: only what says so, or is selected
  if (S.online && !S.steering && !(at as HTMLElement | undefined | null)?.dataset.first && !S.online.leads) return;
  (at as HTMLElement | undefined | null)?.click();
}
function move(dir: Direction): void {
  S.steering = true;
  focus.move(dir);
}
function back(): void {
  if (S.online?.blocked) return;
  if (S.asking) { S.asking = false; return; }
  if (S.screen === 'pause') return act.goOn();
  if (S.screen === 'setup') act.toTitle();
}

// ---- the setup

const seatOf = (d: Device): number => S.seats.indexOf(d);
const rows = (seat: number): HTMLElement[] => Array.from(layer.querySelectorAll<HTMLElement>(`button[data-own="${seat}"]`));
export const cursorOf = (id: string): number => S.cursors.get(id) ?? 0;

/** Marks on the cards where those who do not lead are */
export function drawCursors(): void {
  for (const e of layer.querySelectorAll('.theirs')) e.classList.remove('theirs');
  if (S.screen !== 'setup' || S.asking) return;
  const lead = leader();
  S.seats.forEach((d, i) => { if (d && d !== lead && !(S.online && !rows(i)[0])) rows(i)[cursorOf(d.id)]?.classList.add('theirs'); });
}

function onCard(d: Device, i: Press): void {
  const mine = rows(seatOf(d)), at = Math.min(cursorOf(d.id), mine.length - 1), row = mine[at];
  if (i.back) return standUp(d);
  if (!row) return;
  if (i.dir === 'up' || i.dir === 'down') S.cursors.set(d.id, Math.max(0, Math.min(mine.length - 1, at + (i.dir === 'up' ? -1 : 1))));
  if (i.dir === 'left') steps.get(row)?.(-1);
  if (i.dir === 'right' || (i.ok && !justShown())) steps.get(row)?.(1);
}
const ownSpin = (d: Device): HTMLElement | null => (focus.current?.dataset.own === String(seatOf(d)) ? focus.current : null);
function leading(d: Device, i: Press): void {
  if (i.dir) {
    const own = ownSpin(d);
    // Left and right of the own card change what is on it, everywhere else they move
    if (own && (i.dir === 'left' || i.dir === 'right')) { S.steering = true; steps.get(own)?.(i.dir === 'left' ? -1 : 1); } else move(i.dir);
  }
  if (i.ok && !justShown()) press();
  if (i.back) back();
}

// ---- the choices

const chosen = new Map<number, number>();
function choosing(d: Device, i: Press): void {
  const seat = seatOf(d);
  if (seat < 0 || justShown() || !choosers(S).includes(seat) || !S.frame.pick?.left[seat]) return;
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
  // Not with fire in a menu: on a Nintendo controller the lower button is fire and goes back
  const asks = d === desk || d === thumbs ? i.fire : i.ok || (i.fire && !inMenu());
  if (S.visit || !asks || S.seats.includes(d)) return false;
  if (S.screen === 'title' || S.screen === 'setup') return !S.asking && sit(d);
  return !isOver(S.game) && claim(d);
}

/** Start: the same as pressing the button that goes on */
function start(d: Device): void {
  if (S.screen === 'title') { sit(d); return press(); }
  if (S.screen === 'setup') {
    if (S.asking) return press();
    // Start is a way to sit down as well, otherwise the own tank would be missing
    if (!S.visit && !S.seats.includes(d) && present().length) { sit(d); return; }
    sit(d);
    return act.start();
  }
  if (isOver(S.game)) return press();
  if (!S.visit) claim(d);
  togglePause();
}

/** Who a press comes from. Online the keyboard speaks for a person. */
const from = (d: Device): Device => S.online?.as(d) ?? d;

export function handle(by: Device, i: Press): void {
  const d = from(by);
  // Whoever holds a controller needs to see which button is theirs
  if (by !== thumbs && (i.start || i.ok || i.dir || (by !== desk && i.fire))) S.steering = true;
  if (S.online?.blocked) {
    if (i.dir) move(i.dir);
    if (i.ok && !justShown()) press();
    return;
  }
  if (i.start) return start(d);
  if (join(d, i) || !inMenu()) return;
  if (picking()) return choosing(d, i);
  if (S.screen === 'setup' && !S.asking) {
    const lead = leader();
    if (S.online ? lead !== d : lead && lead !== d) return S.seats.includes(d) ? onCard(d, i) : undefined;
    return leading(d, i);
  }
  if (i.dir) move(i.dir);
  if (i.ok && !justShown()) press();
  if (i.back) back();
}

// ---- keyboard and mouse

const WAYS: Partial<Record<string, Direction>> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const NONE: Press = { dir: null, ok: false, back: false, start: false, fire: false };

/** Space and J are fire as well: somebody without a seat takes one with them, where others sit already or a seat is free */
function sitsWithFire(): boolean {
  if (S.visit || S.seats.includes(desk)) return false;
  if (S.screen === 'title' || S.screen === 'setup') return S.seats.length > 0;
  return S.screen === 'pause' && Array.from({ length: S.seats.length }, (_, i) => i).some((i) => !S.seats[i]);
}

function key(code: string, repeat: boolean): boolean {
  const way = WAYS[code];
  if (way) handle(desk, { ...NONE, dir: way });
  const enter = code === 'Enter' || code === 'NumpadEnter', fire = code === 'Space' || code === 'KeyJ';
  if (!enter && !fire) return false;
  if (repeat || (fire && sitsWithFire())) return true;
  if (fire && justShown()) return true;
  // Enter starts from the setup even while the selection is on the own card
  if (enter && S.screen === 'setup' && !S.asking && ownSpin(from(desk)) && !justShown()) { act.start(); return true; }
  handle(desk, { ...NONE, ok: true });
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
