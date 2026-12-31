/** The small parts that every screen is made of. Names from outside only ever become textContent. */
import type { TeamId } from '../core/roster';
import { drawFlag } from '../look/flags';
import { isDark } from '../look/plain';

export type Child = Node | string | null | undefined | false;
/** An element of a tag, with a class and children */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, css = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (css) e.className = css;
  for (const c of children) if (c || c === '') e.append(c);
  return e;
}

export function flag(team: TeamId): HTMLCanvasElement {
  const c = h('canvas', 'flag');
  c.width = 48; c.height = 32;
  drawFlag(c.getContext('2d')!, team, 0, 0, c.width, c.height);
  return c;
}

/** The number of a seat on its colour, as at its tank */
export function number(color: string, seat: number): HTMLElement {
  const e = h('i', 'number', String(seat + 1));
  e.style.background = color;
  e.style.color = isDark(color) ? '#fff' : '#17100a';
  return e;
}
/** Who is meant: a dot in their colour, and with more than four of them their number as well */
export function badge(color: string, seat: number, crowd: boolean): HTMLElement {
  if (crowd) return number(color, seat);
  const dot = h('i', 'dot');
  dot.style.background = color;
  return dot;
}

/** Set by the page. press: what every press on a button does first; settled: the screen has been there long enough for a click to be meant for it */
export const hooks = { press: (): void => {}, settled: (): boolean => true };

/** id: keeps the selection on the button when the screen is built again */
export function button(id: string, onPress: () => void, css: string, ...content: Child[]): HTMLButtonElement {
  const b = h('button', css, ...content);
  b.type = 'button';
  b.dataset.id = id;
  b.onclick = () => { hooks.press(); b.blur(); onPress(); };
  return b;
}

/** How a button that goes through values is stepped with left and right */
export const steps = new WeakMap<Element, (by: 1 | -1) => void>();
/**
 * One value out of several. A press goes on to the next one, a click on the left edge goes back. own: the seat whose card it
 * is on, so that left and right of that device change it.
 */
export function spin(id: string, label: string, onStep: (by: 1 | -1) => void, value: Child[], own?: number): HTMLButtonElement {
  const b = h('button', 'spin', label ? h('small', '', label) : null, h('i', 'back', '‹'), h('span', '', ...value), h('i', 'on', '›'));
  b.type = 'button';
  b.dataset.id = id;
  if (own !== undefined) b.dataset.own = String(own);
  steps.set(b, onStep);
  b.onclick = (e) => {
    hooks.press();
    b.blur();
    // A press from a key or a controller has no place
    const at = b.getBoundingClientRect();
    onStep(e.detail && e.clientX < at.left + at.width * 0.3 ? -1 : 1);
  };
  return b;
}

/** Shows what somebody else chooses: nothing in it can be pressed or selected here */
export function lock<T extends HTMLElement>(box: T): T {
  for (const b of [box, ...Array.from(box.querySelectorAll('button'))]) {
    if (!(b instanceof HTMLButtonElement)) continue;
    b.disabled = true;
    b.dataset.foreign = '';
    delete b.dataset.own;
    delete b.dataset.first;
  }
  return box;
}

/**
 * Makes what does not fit onto the screen smaller as a whole. On a screen for several it is read from the couch: everything is as large as on a
 * screen with 720 lines, however many there are.
 */
export function fit(box: HTMLElement): void {
  box.style.transform = '';
  const wanted = document.body.classList.contains('couch') ? innerHeight / 720 : 1;
  // The room of the layer, which in a visit is less than the whole window
  const room = box.parentElement!;
  const pad = box.classList.contains('pick') || box.classList.contains('setup') ? 8 : 24;
  const scale = Math.min(wanted, (room.clientWidth - pad) / box.offsetWidth, (room.clientHeight - pad) / box.offsetHeight);
  if (scale !== 1) box.style.transform = `scale(${scale})`;
}
