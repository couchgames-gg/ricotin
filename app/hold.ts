/**
 * Where everybody has chosen something with the same button, what begins for all is held on a controller and on the keyboard, not
 * just pressed: whoever presses twice while choosing begins nothing. Only a new press counts, for as long as it is down. A click or
 * a tap is enough, but not right after the page has come up. That is the page of the tanks and nothing else, everywhere else one
 * press is enough. This is the one place for it: held() makes such a button, Hold follows a press, menus.ts asks both.
 */
import { h, hooks } from './dom';
import { icon } from './icons';
import { keyCap } from './parts';
import { t } from './texts';

/** Milliseconds */
export const HOLD = 600;
/** One picture counts at most this many of them, so a page that hangs begins nothing */
const FRAME = 50;

/** One press of one button by one device. A new press is a new one of these. */
export class Hold {
  private ms = 0;
  /** Once for every picture. short: it was let go too early */
  step(down: boolean, ms: number): 'on' | 'short' | 'done' {
    if (!down) return 'short';
    this.ms += Math.min(FRAME, Math.max(0, ms));
    return this.ms >= HOLD ? 'done' : 'on';
  }
  get share(): number { return Math.min(1, this.ms / HOLD); }
}

const begins = new WeakMap<Element, () => void>();
/** What is printed on the button that is held. lower: it is the lower one of the four, which is drawn next to it */
export interface Sign { text: string; lower: boolean }
/** The key and the word that belongs to it */
export function holdKey({ text, lower }: Sign): HTMLElement {
  const e = h('span', 'mt-hold by-keys', keyCap(lower ? icon('lower') : null, text), h('b', '', t.hold));
  // It is no part of what the button is called
  e.setAttribute('aria-hidden', 'true');
  return e;
}
/** Makes a button one that counts only once its page has been there for a moment, see settle times in layer.ts. Until then it looks like it. */
export function late<B extends HTMLButtonElement>(b: B): B {
  const press = b.onclick as unknown as (e: MouseEvent) => void;
  b.dataset.late = '';
  // Until the first picture after the page has settled, see drawLate()
  b.setAttribute('aria-disabled', 'true');
  b.onclick = (e) => { if (hooks.settled()) press(e); };
  return b;
}
/** Once for every picture */
export function drawLate(layer: HTMLElement): void {
  if (hooks.settled()) for (const b of Array.from(layer.querySelectorAll('[data-late][aria-disabled]'))) b.removeAttribute('aria-disabled');
}
/** Makes a button one that is held. sign: what is printed on the key, none if it stands somewhere else */
export function held(b: HTMLButtonElement, sign?: Sign): HTMLButtonElement {
  const press = b.onclick as unknown as () => void;
  late(b).dataset.hold = '';
  b.prepend(h('i', 'mt-fill', h('u')));
  if (sign) b.append(holdKey(sign));
  begins.set(b, () => press());
  return b;
}
export const isHeld = (b: Element): boolean => begins.has(b);
/** It was held for long enough */
export const begin = (b: Element): void => begins.get(b)?.();

/** How a held button looks in this picture */
export function drawHeld(b: Element, share: number): void {
  const bar = b.querySelector<HTMLElement>('.mt-fill u'), to = share ? `scaleX(${share.toFixed(3)})` : '';
  if (bar && bar.style.transform !== to) bar.style.transform = to;
}
/** After a short press: the bar falls back and the key with its word moves, that is what was wanted */
export function nudge(b: Element, key: Element | null): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  b.querySelector('.mt-fill u')?.animate([{ transform: 'scaleX(.3)' }, { transform: 'scaleX(0)' }], { duration: 350, easing: 'ease-out' });
  key?.animate([0, -4, 4, -2, 0].map((x) => ({ transform: `translateX(${x}px)` })), 350);
}
