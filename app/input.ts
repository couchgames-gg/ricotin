/**
 * Keyboard with mouse, and controllers. Whoever presses fire takes a seat.
 *
 * From the zombie game Rotbox (src/input.ts), so that both games feel the same. Changed: mine counts once for
 * every press instead of being held, a device hands out one Intent for the game and the menus, and there is no shop and
 * no changing of keys. Touch has a file of its own, see touch.ts. A device also turns "nothing aims" into the walking direction, which Rotbox does in its
 * simulation.
 */
import { ARROWS, DEFAULTS, isMouse, type Action } from './controls';
import { t } from './texts';
import { PAD_BUTTONS, menuButtons, profileOf, readPad, type PadButton, type PadState, type Profile, type RawPad } from './pads';

export interface Aimed { x: number; y: number }
export type Direction = 'up' | 'down' | 'left' | 'right';
export interface Intent {
  mx: number; my: number;
  /** null: leave the aim as it is */
  aim: number | null;
  /** Nothing aims: the aim is only the way that is driven */
  faces?: boolean;
  /** Fresh presses since the last call */
  fire: boolean; mine: boolean;
  /** Fire is held down, also right after the press */
  firing: boolean;
  /** The second weapon is held down, also right after the press */
  mining: boolean;
  /** Controllers only, for the menus: Start, confirm, back and one step with the pad or the stick */
  start: boolean; ok: boolean; back: boolean; step: -1 | 0 | 1;
  /** The right stick is pressed: more about what is selected */
  more: boolean;
  /** Start and the button that confirms are still down, for what has to be held */
  starting: boolean; oking: boolean;
  /** The same step with its direction, a held one comes again after a while */
  dir: Direction | null;
}
/** What is printed on the buttons for these */
export interface ButtonLabels { fire: string; mine: string; ok: string; back: string; start: string; /** More about what is selected */ more: string; /** ok is the lower button and back the left one, so that hints can say where they are */ placed?: true }
export interface Device {
  readonly id: string;
  read(from: Aimed | null): Intent;
  readonly there: boolean;
  readonly labels: ButtonLabels;
  rumble(strength: number, ms: number): void;
}

/** Dead zones: up to here a stick does nothing, and from "full" on it walks at full speed. Aiming needs a clear direction. */
export const DEAD = { walk: 0.22, full: 0.92, aim: 0.35 } as const;
/** So many pixels without a break and the mouse takes over the aim. A bump on the table is shorter. */
const MOUSE_WAY = 24, MOUSE_BREAK = 250;
/** Held directions repeat in menus: milliseconds until the second time and between the further ones, and how much of a frame counts at most */
const REPEAT = { first: 380, next: 130, frame: 50 };
/** A shorter walk does not turn anybody around */
const FACES = 0.2;

const keys = DEFAULTS.keyboard;
/** Names of the mouse buttons by their number in the browser */
const MOUSE_BUTTONS = ['MouseLeft', 'MouseMiddle', 'MouseRight'] as const;
const AIMING: readonly Action[] = ['aimUp', 'aimLeft', 'aimDown', 'aimRight'];
/** The browser must not react to these keys, e.g. by scrolling or by going back a page with Alt and an arrow */
const IN_USE: ReadonlySet<string> = new Set([...Object.values(ARROWS), ...Object.values(keys).flat().filter((k) => !isMouse(k))]);
/** These open and operate the menus. The browser keeps them, Enter presses the selected button. */
const MENU_KEYS: readonly string[] = ['Escape', 'Enter'];

/** After a touch browsers send mouse events of their own for it, up to about a second later when the page is busy */
const EMULATED = 1000;
let touchedAt = -1e9;
const emulated = (): boolean => performance.now() - touchedAt < EMULATED;
const held = new Set<string>();
const tapped = new Set<string>();
const mouse = {
  aims: false,
  /** A key or the mouse since Desk.takeUsed() was asked */
  used: false,
  /** A tank of the keyboard is on the table: only then does moving the mouse mean aiming */
  playing: false,
  /** In the window */
  pointer: null as Aimed | null,
  /** Position on the screen: now, and where the current movement has started */
  at: null as Aimed | null,
  from: null as Aimed | null,
  movedAt: -1e9,
};

/** The keys aim until the mouse is used, so nobody notices one that is lying around */
function aimByKeys(): void {
  mouse.aims = false;
  mouse.from = mouse.at;
}
function follow(e: MouseEvent, field: boolean): void {
  const now = performance.now(), at = { x: e.screenX, y: e.screenY };
  if (!mouse.from || now - mouse.movedAt > MOUSE_BREAK) mouse.from = mouse.at ?? at;
  mouse.at = at;
  mouse.movedAt = now;
  mouse.pointer = { x: e.clientX, y: e.clientY };
  if (field && (e.type === 'mousedown' || Math.hypot(at.x - mouse.from.x, at.y - mouse.from.y) > MOUSE_WAY)) mouse.aims = true;
}
const onButton = (e: Event): boolean => !!(e.target as Element | null)?.closest?.('button');

/** WASD walks. Arrow keys and mouse both aim, whatever was used last counts. */
export class Desk implements Device {
  readonly id = 'keys';
  readonly there = true;
  private ax = 0;
  private ay = 0;
  private diagX = 0;
  private diagY = 0;
  private diagT = -1e9;
  private aimT = -1e9;
  private aimDiagT = -1e9;
  constructor(private readonly toDesk: (x: number, y: number) => Aimed) {}
  /** Mouse buttons while the mouse aims, otherwise keys */
  get labels(): ButtonLabels {
    const k = t.keys;
    return { fire: mouse.aims ? k.left : k.space, mine: mouse.aims ? k.right : k.alt, ok: k.enter, back: k.esc, start: k.esc, more: 'R' };
  }
  get mouseAims(): boolean { return mouse.aims; }
  takeUsed(): boolean {
    const used = mouse.used || held.size > 0;
    mouse.used = false;
    return used;
  }
  /** A new run: the keys or the walking direction aim again, until the mouse is moved or clicked */
  freshAim(): void {
    aimByKeys();
    mouse.movedAt = -1e9;
    this.ax = this.ay = 0;
    this.diagT = this.aimT = this.aimDiagT = -1e9;
  }
  rumble(_strength: number, _ms: number): void {}
  read(from: Aimed | null): Intent {
    mouse.playing = !!from;
    const now = performance.now(), walks = (a: Action) => (keys[a]!.some((k) => held.has(k)) ? 1 : 0);
    const mx = walks('right') - walks('left'), my = walks('down') - walks('up');
    if (mx && my) { this.diagX = mx; this.diagY = my; this.diagT = now; }
    const fire = keys.fire!.some((k) => tapped.has(k)), firing = keys.fire!.some((k) => held.has(k)), mine = keys.mine!.some((k) => tapped.has(k)), mining = keys.mine!.some((k) => held.has(k));
    tapped.clear();
    const aim = this.aim(from, now, walks, mx, my);
    return { mx, my, aim, faces: !this.ax && !this.ay, fire, mine, firing, mining, start: false, ok: false, back: false, starting: false, oking: false, more: false, step: 0, dir: null };
  }
  private aim(from: Aimed | null, now: number, walks: (a: Action) => number, mx: number, my: number): number | null {
    if (mouse.aims) {
      if (!from || !mouse.pointer) return null;
      const { x, y } = mouse.pointer, at = this.toDesk(x, y), dx = at.x - from.x, dy = at.y - from.y;
      // Right on top of the tank there is no direction, keep the last one
      const near = Math.abs(this.toDesk(x + 6, y).x - at.x);
      if (Math.hypot(dx, dy) > near) { this.ax = dx; this.ay = dy; }
    } else this.aimKeys(now, walks('aimRight') - walks('aimLeft'), walks('aimDown') - walks('aimUp'));
    if (this.ax || this.ay) return Math.atan2(this.ay, this.ax);
    // Two keys are never released at exactly the same time. Hold the diagonal for a moment,
    // otherwise the aim snaps back to a straight direction.
    if (!(mx && my) && now - this.diagT < 70) return Math.atan2(this.diagY, this.diagX);
    return mx || my ? Math.atan2(my, mx) : null;
  }
  private aimKeys(now: number, x: number, y: number): void {
    if (!x && !y) {
      if (now - this.aimT > 200) { this.ax = 0; this.ay = 0; } // keep the aim while changing keys
      return;
    }
    const diagonal = x !== 0 && y !== 0;
    this.aimT = now;
    if (diagonal) this.aimDiagT = now;
    if (!diagonal && now - this.aimDiagT < 70) return; // same as for walking: hold the diagonal while letting go
    this.ax = x; this.ay = y;
  }
}

const getPads = (): (Gamepad | null)[] => Array.from(navigator.getGamepads?.() ?? []);
export const connectedPads = (): number[] => getPads().flatMap((p) => (p?.connected ? [p.index] : []));

/** Nobody has seen it yet */
const NO_PAD: RawPad = { id: '', mapping: 'standard', buttons: [], axes: [] };
/** Signs for what is drawn on a button instead of written, see pads.ts */
const SIGNS: Partial<Record<string, string>> = {
  ArrowUp: '↑', ArrowLeft: '←', ArrowDown: '↓', ArrowRight: '→',
  PsCross: '✕', PsSquare: '□', PsCircle: '○', PsTriangle: '△',
};
type Rumbling = Gamepad & { vibrationActuator?: { playEffect(t: string, o: object): Promise<unknown> } | null };

export class Pad implements Device {
  readonly id: string;
  protected before: PadState['down'] = new Set();
  /** The kind of controller, worked out again when there is another one */
  private known: Profile = profileOf(NO_PAD);
  private knownFor = '';
  private called = '';
  private dirPrev: Direction | null = null;
  /** Milliseconds until a held direction counts again, and when that was looked at last */
  private dirWait = 0;
  private dirSeen = 0;
  constructor(readonly index: number, id = `pad${index}`) { this.id = id; }
  protected get pad(): RawPad | null { return getPads()[this.index] ?? null; }
  get there(): boolean { return !!getPads()[this.index]?.connected; }
  /** What the browser calls it: the same for all that are alike. A phone has none. */
  get kind(): string { return (this.called = this.pad?.id ?? this.called); }

  private recognise(p: RawPad | null): Profile {
    if (!p) return this.known;
    const key = `${p.mapping} ${p.buttons.length} ${p.axes.length} ${p.id}`;
    if (key !== this.knownFor) { this.knownFor = key; this.known = profileOf(p); }
    return this.known;
  }

  /** A single Joy-Con has only one stick, and its press is that of the left one */
  protected get more(): PadButton { return this.known.missing.includes('R3') ? 'L3' : 'R3'; }

  get labels(): ButtonLabels {
    const { family, labels, missing } = this.recognise(this.pad);
    const printed = (k: PadButton) => SIGNS[labels[k]] ?? labels[k];
    // The first button of the action that is there: a single Joy-Con has only one trigger
    const first = (a: 'fire' | 'mine') => { const all = DEFAULTS.pad[a] as readonly PadButton[]; return printed(all.find((k) => !missing.includes(k)) ?? all[0]!); };
    return { fire: first('fire'), mine: first('mine'), ok: printed(menuButtons(family).confirm[0]!), back: printed(menuButtons(family).back[0]!), start: printed('Start'), more: printed(missing.includes('R3') ? 'L3' : 'R3'), placed: true };
  }

  read(_from?: Aimed | null): Intent {
    const p = this.pad, { family, mapping } = this.recognise(p), s = readPad(p ?? NO_PAD, mapping);
    const on = (k: PadButton) => (s.down.has(k) ? 1 : 0), before = this.before, menu = menuButtons(family);
    const hit = (k: string) => s.down.has(k as PadButton) && !before.has(k as PadButton);
    this.before = s.down;
    let mx = 0, my = 0;
    const len = Math.hypot(s.lx, s.ly);
    if (len > DEAD.walk) { const by = Math.min(1, (len - DEAD.walk) / (DEAD.full - DEAD.walk)) / len; mx = s.lx * by; my = s.ly * by; }
    const dx = on('Right') - on('Left'), dy = on('Down') - on('Up');
    if (dx || dy) { const l = Math.hypot(dx, dy); mx = dx / l; my = dy / l; }
    const walk = Math.hypot(mx, my) > FACES ? Math.atan2(my, mx) : null;
    const faces = Math.hypot(s.rx, s.ry) <= DEAD.aim, aim = faces ? walk : Math.atan2(s.ry, s.rx);
    const dir = this.repeat(direction(mx, my));
    return {
      mx, my, aim, faces, fire: DEFAULTS.pad.fire!.some(hit), mine: DEFAULTS.pad.mine!.some(hit),
      firing: (DEFAULTS.pad.fire as readonly PadButton[]).some((k) => s.down.has(k)), mining: (DEFAULTS.pad.mine as readonly PadButton[]).some((k) => s.down.has(k)),
      starting: !!on('Start'), oking: menu.confirm.some((k) => s.down.has(k)),
      start: hit('Start'), ok: menu.confirm.some(hit), back: menu.back.some(hit), more: hit(this.more),
      step: dir === 'up' || dir === 'left' ? -1 : dir ? 1 : 0, dir,
    };
  }

  /** The direction that counts in this frame: a new one right away, a held one again after every wait, otherwise none */
  private repeat(dir: Direction | null): Direction | null {
    const now = performance.now();
    // Nobody knows what happened during a long frame: it must not turn a short press into a held one
    this.dirWait -= Math.min(REPEAT.frame, now - this.dirSeen);
    this.dirSeen = now;
    if (dir !== this.dirPrev) { this.dirPrev = dir; this.dirWait = REPEAT.first; return dir; }
    if (!dir || this.dirWait > 0) return null;
    this.dirWait += REPEAT.next;
    return dir;
  }

  rumble(strength: number, ms: number): void {
    const p = getPads()[this.index] as Rumbling | null | undefined;
    p?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.7 }).catch(() => {});
  }
}

/**
 * A controller whose buttons come in messages of the lobby. A press that is over before the next frame still counts.
 * name: what the browser of the lobby calls it
 */
export abstract class SentPad extends Pad {
  private state: RawPad = NO_PAD;
  private readonly taps = new Set<number>();
  constructor(id: string, public name: string) { super(-1, id); }
  set(buttons: readonly number[], axes: readonly number[]): void {
    const next = buttons.map((value) => ({ value, pressed: value > 0.5 }));
    next.forEach((b, i) => { if (b.pressed && !this.state.buttons[i]?.pressed) this.taps.add(i); });
    this.state = { id: this.name, mapping: 'standard', buttons: next, axes };
  }
  /** Nothing stays pressed */
  clear(): void { this.state = { ...NO_PAD, id: this.name }; this.taps.clear(); }
  protected override get pad(): RawPad {
    const { state, taps } = this;
    return { ...state, id: this.name, buttons: state.buttons.map((b, i) => (taps.has(i) ? { value: 1, pressed: true } : b)) };
  }
  override get there(): boolean { return true; }
  override rumble(): void {}
  override read(): Intent {
    // Let go and pressed again between two frames is a new press as well
    this.before = new Set([...this.before].filter((k) => !this.taps.has(PAD_BUTTONS.indexOf(k))));
    const out = super.read();
    this.taps.clear();
    return out;
  }
}
/** A phone that the lobby makes a controller of: the same as a standard controller */
export class PhonePad extends SentPad {
  constructor(person: string) { super(`phone-${person}`, 'phone'); }
  /** As the lobby writes them on the phone, and the game in public/couchgame.json */
  override get labels(): ButtonLabels { return { fire: t.phone.fire, mine: t.phone.extra, ok: 'OK', back: t.back, start: t.menu, more: t.phone.extra }; }
  /** It has no sticks that can be pressed, and its second weapon means nothing in a menu */
  protected override get more(): PadButton { return 'LT'; }
}
/** A real controller that only the lobby can read, as in Firefox. It has put the buttons into their usual places. */
export class PassedPad extends SentPad {
  private plugged = true;
  constructor(person: string, name: string) { super(`passed-${person}`, name); }
  override set(buttons: readonly number[], axes: readonly number[]): void {
    // That is how the lobby says that it is unplugged
    this.plugged = buttons.length + axes.length > 0;
    if (this.plugged) super.set(buttons, axes); else this.clear();
  }
  override get there(): boolean { return this.plugged; }
}

/** Direction in menus */
function direction(x: number, y: number): Direction | null {
  if (Math.hypot(x, y) < 0.5) return null;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left';
  return y > 0 ? 'down' : 'up';
}

export function listen(onKey: (code: string) => void, onPoint: () => void): void {
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey) return;
    // Left Alt drops a mine, so the other keys of the game work while it is held. Everything else with Alt is a shortcut.
    if (e.altKey && !IN_USE.has(e.code) && !MENU_KEYS.includes(e.code)) return;
    if (IN_USE.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    tapped.add(e.code);
    mouse.used = true;
    if (AIMING.some((a) => keys[a]!.includes(e.code))) aimByKeys();
    onKey(e.code);
  });
  addEventListener('keyup', (e) => {
    held.delete(e.code);
    if (e.code === 'AltLeft') e.preventDefault(); // or the browser opens its menu
  });
  addEventListener('blur', () => held.clear());
  // A finger must not count as the mouse as well
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const)
    addEventListener(type, (e) => { if (e.pointerType === 'touch') touchedAt = performance.now(); }, { capture: true });
  addEventListener('mousemove', (e) => { if (emulated()) return; follow(e, mouse.playing); mouse.used = true; onPoint(); });
  // mousedown, not pointerdown: that one stays silent for a second button while the first is held
  addEventListener('mousedown', (e) => {
    if (emulated()) return;
    // A click on a button is meant for the button, it is never a shot and never aiming
    const button = MOUSE_BUTTONS[e.button], field = !onButton(e);
    follow(e, field && mouse.playing);
    if (!button || !field) return;
    if (button === 'MouseMiddle') e.preventDefault(); // no scrolling
    held.add(button);
    tapped.add(button);
    mouse.used = true;
  });
  addEventListener('mouseup', (e) => { const button = MOUSE_BUTTONS[e.button]; if (button) held.delete(button); });
  addEventListener('contextmenu', (e) => e.preventDefault());
}
/** Whether a key is still down. Keys of the menus come one by one, see menus.ts */
export const isDown = (code: string): boolean => held.has(code);
export const forgetPresses = (): void => { tapped.clear(); };
