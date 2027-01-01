/** Controllers: real ones and phones in the same form, so that a game that can do controllers gets phones as controllers for nothing. */
import type { Lobby } from './connect';
import { realPad } from './contract';
import { asStandard } from './controllers';

/** The part of a Gamepad that games use, in the order of https://w3c.github.io/gamepad/#remapping */
export interface Pad {
  /** false: unplugged, or the phone sleeps. Then nothing is pressed. */
  readonly connected: boolean;
  /** What the browser calls it, for kindOfPad(). Also before the first press. '' for a phone. */
  readonly id?: string;
  /** 'standard', or '' if the browser does not know where the buttons of this controller are */
  readonly mapping: string;
  /** Always at least 17 */
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
  /** Always at least 4: left stick right and down, right stick right and down, from -1 to 1. Without a dead zone. */
  readonly axes: readonly number[];
}

/** What is needed of the browser, so that tests can bring their own */
export interface Controllers { getGamepads(): ArrayLike<Pad | null> }

const NONE = { pressed: false, value: 0 };
const REST: Pad = { connected: false, id: '', mapping: 'standard', buttons: Array.from({ length: 17 }, () => NONE), axes: [0, 0, 0, 0] };
/** Some controllers have fewer than the standard says */
const filled = <T>(list: readonly T[], rest: readonly T[]): readonly T[] => (list.length < rest.length ? [...list, ...rest.slice(list.length)] : list);

/** picture: another number for every picture that is drawn, the same one as long as it is the same picture. now: milliseconds. */
export interface Clock { picture(): number; now(): number }
/** The browser moves this clock on with every picture, before the game gets its turn. So nothing of ours has to run between them. */
const CLOCK: Clock = { picture: () => Number((typeof document === 'undefined' ? null : document.timeline?.currentTime) ?? performance.now()), now: () => performance.now() };

/** Nobody has looked for so long: what was only tapped then is over. Otherwise a game begins with a strike after a pause. */
const OVER = 1000;
/** Less than this is no push of a stick */
const PUSH = 0.25;
const far = (axes: readonly number[], stick: number): number => Math.hypot(axes[stick]!, axes[stick + 1]!);

/**
 * A phone between two pictures. Its messages come in bursts, and press and release may be there before the game looks again. So
 * what has begun since the last look is seen for one picture, also if it is over. Whatever was seen already is let go at once.
 */
class Phone {
  private last = REST;
  private shown = REST;
  private picture = NaN;
  private at = -Infinity;
  private readonly pressed = new Map<number, { value: number; at: number }>();
  private readonly pushed = new Map<number, { x: number; y: number; far: number; at: number }>();
  constructor(private readonly clock: Clock) {}

  say(pad: Pad): void {
    const at = this.clock.now();
    pad.buttons.forEach((b, i) => { if (b.pressed && !this.last.buttons[i]?.pressed) this.pressed.set(i, { value: b.value, at }); });
    for (const stick of [0, 2]) {
      const now = far(pad.axes, stick), before = this.pushed.get(stick);
      // Further than it was seen, not only trembling while it is held
      if (now >= PUSH && now > 2 * far(this.shown.axes, stick) && now >= (before?.far ?? 0)) this.pushed.set(stick, { x: pad.axes[stick]!, y: pad.axes[stick + 1]!, far: now, at });
    }
    this.last = pad;
  }

  /** The same for everybody who asks in the same picture */
  look(): Pad {
    const picture = this.clock.picture(), now = this.clock.now();
    // Where no picture is drawn, in a tab nobody sees, it does not stay the same for ever
    if (picture === this.picture && now - this.at < OVER) return this.shown;
    const fresh = (e: { at: number } | undefined): boolean => !!e && now - e.at < OVER, axes = this.last.axes.slice();
    for (const [stick, p] of Array.from(this.pushed)) if (fresh(p) && far(axes, stick) < p.far / 2) { axes[stick] = p.x; axes[stick + 1] = p.y; }
    const buttons = this.last.buttons.map((b, i) => { const p = this.pressed.get(i); return p && !b.pressed && fresh(p) ? { pressed: true, value: p.value } : b; });
    this.pressed.clear();
    this.pushed.clear();
    this.picture = picture;
    this.at = now;
    return (this.shown = { ...this.last, buttons, axes });
  }
}

export interface Pads {
  /**
   * The controller of this person as it is now. null: they sit somewhere else, or play with something else. Ask in every frame, never
   * keep it. What was tapped on a phone since the last picture in which you have asked is pressed for one picture.
   */
  of(person: string): Pad | null;
  stop(): void;
}

/** Call it once, right after connect(): what a phone has sent before that is lost. */
export function pads(lobby: Pick<Lobby, 'group' | 'seats' | 'on'>, browser: Controllers = navigator, clock: Clock = CLOCK): Pads {
  /** Whoever comes as messages: phones, and real controllers that only the lobby can read */
  const phones = new Map<string, { phone: Phone; real: boolean }>();
  const passedOn = (person: string): boolean => lobby.seats.some((s) => s.person === person && s.pad === null && realPad(s));
  const stop = [
    lobby.on('pad', ({ person, buttons, axes }) => {
      const real = passedOn(person), known = phones.get(person);
      // Unplugged: everything is let go at once. A phone says that by being gone from the group.
      if (real && !buttons.length && !axes.length) { phones.set(person, { phone: new Phone(clock), real }); return; }
      const phone = known?.real === real ? known.phone : new Phone(clock);
      phones.set(person, { phone, real });
      phone.say({ connected: true, mapping: 'standard', buttons: filled(buttons.map((value) => ({ pressed: value >= 0.5, value })), REST.buttons), axes: filled(axes, REST.axes) });
    }),
    // Whoever sleeps or has changed to something else has let go of everything. A real controller says itself whether it is there.
    lobby.on('group', ({ group, seats }) => {
      const holds = (id: string, real: boolean): boolean => seats.some((s) => s.person === id && s.pad === null && realPad(s) === real) && (real || group.people.some((p) => p.id === id && p.here));
      for (const [id, { real }] of Array.from(phones)) if (!holds(id, real)) phones.delete(id);
    }),
  ];
  const real = (index: number, id = ''): Pad => {
    let list: ArrayLike<Pad | null> = [];
    // Safari refuses with an error if the frame may not have controllers
    try { list = browser.getGamepads(); } catch { /* the same as none */ }
    const seen = list[index];
    if (!seen?.connected) return { ...REST, id };
    const pad = asStandard(seen);
    return { connected: true, id: seen.id ?? id, mapping: pad.mapping, buttons: filled(pad.buttons, REST.buttons), axes: filled(pad.axes, REST.axes) };
  };
  return {
    of(person) {
      const seat = lobby.seats.find((s) => s.person === person);
      if (seat?.input !== 'controller') return null;
      if (typeof seat.pad === 'number') return real(seat.pad, seat.padId);
      const pad = phones.get(person)?.phone.look() ?? { ...REST, connected: lobby.group.people.some((p) => p.id === person && p.here) };
      return { ...pad, id: seat.padId ?? '' };
    },
    stop: () => stop.forEach((s) => s()),
  };
}
