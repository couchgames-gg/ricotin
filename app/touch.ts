/**
 * Playing with the fingers: a stick under the left thumb drives, one under the right thumb aims, buttons shoot, use the
 * second weapon and pause.
 *
 * From the zombie game Rotbox (src/touch.ts, src/touchfingers.ts, src/touchview.ts, src/touchlayout.ts), so that both games
 * feel the same: the sticks and their numbers, buttons that aim while a finger drags on them, the places of the buttons.
 * Changed: nothing can be arranged, there is no aiming help, one press of fire is one shot until it is held, and an aim
 * that was given stays, as with the mouse.
 */
import './touch.css';
import type { Aimed, ButtonLabels, Device, Intent } from './input';
import { t } from './texts';

/** In units: how far a stick goes, and how far a finger may tremble before it counts */
export const STICK = { radius: 56, still: 7, full: 40, aim: 13 } as const;
/** Milliseconds: a press that is shorter is exactly one shot. A player reloads in 140, and there are only five shells. */
export const HOLD = 250;
/** A shorter walk does not turn anybody around */
const FACES = 0.2;
/** Further than this and a touch in a menu was not a tap */
const TAP = 12;

/** walk and look are the sticks that appear under a thumb, the others are buttons */
export type Grip = 'walk' | 'look' | 'fire' | 'second' | 'pause';
/** What the second weapon is called at this moment */
export type Second = 'mine' | 'rocket' | 'straight' | 'detonate';
/** How the button of the second weapon looks. wait: loaded says how far, 0 to 1. empty: no mine is left. '': as ever. */
export interface Readiness { state: '' | 'ready' | 'wait' | 'empty'; loaded?: number }
interface Finger { grip: Grip; /** Middle of its stick, follows when the finger goes too far */ from: Aimed; at: Aimed }

/** A stick is dragged along when the finger goes further than its radius */
export function follow(from: Aimed, at: Aimed, radius: number): Aimed {
  const dx = at.x - from.x, dy = at.y - from.y, d = Math.hypot(dx, dy);
  return d <= radius ? from : { x: at.x - (dx / d) * radius, y: at.y - (dy / d) * radius };
}
/** Direction and speed of the walking stick, length 0 to 1 */
export function push(from: Aimed, at: Aimed, unit: number): readonly [number, number] {
  const dx = at.x - from.x, dy = at.y - from.y, d = Math.hypot(dx, dy) / unit;
  if (d <= STICK.still) return [0, 0];
  const by = Math.min(1, (d - STICK.still) / (STICK.full - STICK.still)) / (d * unit);
  return [dx * by, dy * by];
}
/** Pixels per unit: tablets get larger buttons, as in Rotbox */
export const unitOf = (w: number, h: number): number => Math.max(0.85, Math.min(1.3, Math.min(w, h) / 390));

export class Touch implements Device {
  readonly id = 'touch';
  readonly there = true;
  /** A finger was used last. The body carries it as the class "touch". */
  active = false;
  /** In a visit of a lobby: there are no touch controls yet */
  off = false;
  /** The controls are on the screen: a game is running */
  playing = false;
  /** Pixels per unit */
  unit = 1;
  /** By the number of the pointer */
  private readonly down = new Map<number, Finger>();
  private fired = false;
  private firedAt = 0;
  private mine = false;
  private start = false;
  /** A tap beside the buttons of a menu, which takes a seat like a click does */
  private tapped = false;
  private readonly taps = new Map<number, Aimed>();
  /** The aim of the finger that moved last, and whether it has not been read yet */
  private angle: number | null = null;
  private fresh = false;
  /** Once somebody has aimed, driving no longer turns the gun: aim, let go, shoot */
  private hasAimed = false;
  private root: HTMLElement | null = null;

  get labels(): ButtonLabels {
    const k = t.touch;
    return { fire: k.fire, mine: t.mines, ok: k.fire, back: t.back, start: t.pause };
  }

  rumble(_strength: number, ms: number): void { if (this.active) navigator.vibrate?.(ms); }

  /** A new run: the driving direction aims again */
  freshAim(): void {
    this.hasAimed = false;
    this.angle = null;
  }

  /** false if the finger does nothing: every stick and button takes one */
  press(id: number, grip: Grip, x: number, y: number, now = performance.now()): boolean {
    if (this.of(grip)) return false;
    this.down.set(id, { grip, from: { x, y }, at: { x, y } });
    if (grip === 'fire') { this.fired = true; this.firedAt = now; }
    if (grip === 'second') this.mine = true;
    return true;
  }
  move(id: number, x: number, y: number): void {
    const f = this.down.get(id);
    if (!f || f.grip === 'pause') return;
    f.at = { x, y };
    f.from = follow(f.from, f.at, STICK.radius * this.unit);
    const dx = x - f.from.x, dy = y - f.from.y;
    // Back in the middle there is no direction, the last one stays
    if (f.grip === 'walk' || Math.hypot(dx, dy) <= STICK.aim * this.unit) return;
    this.angle = Math.atan2(dy, dx);
    this.fresh = this.hasAimed = true;
  }
  /** cancelled: the browser took the finger away, that is no press of the pause button */
  lift(id: number, cancelled = false): void {
    if (this.down.get(id)?.grip === 'pause' && !cancelled) this.start = true;
    this.down.delete(id);
  }
  /** Everything is let go, nothing that was pressed still counts */
  clear(): void {
    this.down.clear();
    this.taps.clear();
    this.fired = this.mine = this.start = this.tapped = this.fresh = false;
  }

  read(_from?: Aimed | null): Intent {
    const walking = this.of('walk');
    const [mx, my] = walking ? push(walking.from, walking.at, this.unit) : [0, 0];
    const aiming = this.fresh || Array.from(this.down.values()).some((f) => f.grip !== 'walk' && f.grip !== 'pause');
    let aim = aiming ? this.angle : null;
    if (aim === null && !this.hasAimed && Math.hypot(mx, my) > FACES) aim = Math.atan2(my, mx);
    const firing = !!this.of('fire');
    const out: Intent = {
      mx, my, aim, fire: this.fired || this.tapped, mine: this.mine, firing,
      single: firing && performance.now() - this.firedAt < HOLD,
      start: this.start, ok: false, back: false, step: 0, dir: null,
    };
    this.fired = this.mine = this.start = this.tapped = this.fresh = false;
    return out;
  }

  private of(grip: Grip): Finger | undefined { return Array.from(this.down.values()).find((f) => f.grip === grip); }

  // ---- the page

  use(on: boolean): void {
    if (on === this.active || (on && this.off)) return;
    this.active = on;
    if (!on) this.clear();
    document.body.classList.toggle('touch', on);
  }

  /** Puts the controls onto the page, below `before`, and listens to the fingers */
  attach(before: Element): void {
    const root = document.createElement('div');
    root.id = 'thumbs';
    root.hidden = true;
    for (const [css, grip] of [['stick walk', ''], ['stick look', ''], ['thumb fire', 'fire'], ['thumb second', 'second'], ['thumb pause', 'pause']] as const) {
      const e = document.createElement('div');
      e.className = css;
      if (grip) { e.dataset.b = grip; e.setAttribute('role', 'button'); }
      if (css.startsWith('stick')) { e.append(document.createElement('i')); e.hidden = true; }
      root.append(e);
    }
    before.parentElement!.insertBefore(root, before);
    this.root = root;
    this.listen(root);
  }

  private listen(root: HTMLElement): void {
    const touched = (e: PointerEvent): void => {
      if (e.pointerType !== 'touch') return;
      this.use(true);
      const target = e.target as Element;
      if (!this.playing && !target.closest('button, input, #thumbs')) this.taps.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    addEventListener('pointerdown', touched, { capture: true });
    addEventListener('pointerup', (e) => {
      const from = this.taps.get(e.pointerId);
      this.taps.delete(e.pointerId);
      if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) < TAP) this.tapped = true;
    });
    // A finger that scrolls a menu ends like this
    addEventListener('pointercancel', (e) => this.taps.delete(e.pointerId));

    root.addEventListener('pointerdown', (e) => {
      // The mouse belongs to the keyboard
      if (e.pointerType === 'mouse') return;
      const part = (e.target as Element).closest<HTMLElement>('[data-b]')?.dataset.b as Grip | undefined;
      const grip = part ?? (e.clientX < innerWidth / 2 ? 'walk' : 'look');
      if (this.press(e.pointerId, grip, e.clientX, e.clientY)) root.setPointerCapture?.(e.pointerId);
    });
    root.addEventListener('pointermove', (e) => this.move(e.pointerId, e.clientX, e.clientY));
    root.addEventListener('pointerup', (e) => this.lift(e.pointerId));
    // lostpointercapture comes after pointerup too, then the finger is gone already
    for (const type of ['pointercancel', 'lostpointercapture'] as const) root.addEventListener(type, (e) => this.lift(e.pointerId, true));
    // Neither zooms, selects, scrolls nor clicks. A click would land on the menu that has just opened.
    for (const type of ['touchstart', 'touchmove', 'touchend'] as const) root.addEventListener(type, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    // Safari zooms with two fingers whatever the page says about touch-action
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    addEventListener('blur', () => this.clear());
    addEventListener('resize', () => this.clear());
    document.addEventListener('visibilitychange', () => this.clear());
  }

  /** Once per picture. playing: a game is running. second: what the own tank has there. */
  show(playing: boolean, second: Second, is: Readiness = { state: '' }): void {
    const { root } = this, on = playing && this.active;
    if (!root) return;
    if (this.playing !== on) {
      this.playing = on;
      root.hidden = !on;
      this.clear();
      document.body.classList.toggle('thumbs', on);
    }
    if (!on) return;
    this.unit = unitOf(innerWidth, innerHeight);
    root.style.setProperty('--unit', `${this.unit}px`);
    const fire = root.querySelector<HTMLElement>('.fire')!, other = root.querySelector<HTMLElement>('.second')!;
    const names = { mine: t.mines, rocket: t.guided, straight: t.rocket, detonate: t.touch.detonate };
    if (fire.textContent !== t.touch.fire) fire.textContent = t.touch.fire;
    if (other.textContent !== names[second]) other.textContent = names[second];
    root.querySelector('.pause')!.setAttribute('aria-label', t.pause);
    fire.classList.toggle('down', !!this.of('fire'));
    other.classList.toggle('down', !!this.of('second'));
    for (const state of ['ready', 'wait', 'empty'] as const) other.classList.toggle(state, is.state === state);
    if (is.state === 'wait') other.style.setProperty('--fill', `${Math.round((is.loaded ?? 0) * 360)}deg`);
    this.stick(root.querySelector('.walk')!, this.of('walk'));
    this.stick(root.querySelector('.look')!, this.of('look'));
  }

  private stick(e: HTMLElement, f: Finger | undefined): void {
    e.hidden = !f;
    if (!f) return;
    const r = STICK.radius * this.unit;
    Object.assign(e.style, { left: `${f.from.x - r}px`, top: `${f.from.y - r}px`, width: `${r * 2}px`, height: `${r * 2}px` });
    (e.firstElementChild as HTMLElement).style.transform = `translate(${f.at.x - f.from.x}px, ${f.at.y - f.from.y}px)`;
  }
}
