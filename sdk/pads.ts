/** Controllers: real ones and phones in the same form, so that a game that can do controllers gets phones as controllers for nothing. */
import type { Lobby } from './connect';

/** The part of a Gamepad that games use, in the order of https://w3c.github.io/gamepad/#remapping */
export interface Pad {
  /** false: unplugged, or the phone sleeps. Then nothing is pressed. */
  readonly connected: boolean;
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
const REST: Pad = { connected: false, mapping: 'standard', buttons: Array.from({ length: 17 }, () => NONE), axes: [0, 0, 0, 0] };
/** Some controllers have fewer than the standard says */
const filled = <T>(list: readonly T[], rest: readonly T[]): readonly T[] => (list.length < rest.length ? [...list, ...rest.slice(list.length)] : list);

export interface Pads {
  /** The controller of this person as it is now. null: they sit somewhere else, or play with something else. Ask in every frame, never keep it. */
  of(person: string): Pad | null;
  stop(): void;
}

/** Call it once, right after connect(): what a phone has sent before that is lost. */
export function pads(lobby: Pick<Lobby, 'group' | 'seats' | 'on'>, browser: Controllers = navigator): Pads {
  const phones = new Map<string, Pad>();
  const stop = [
    lobby.on('pad', ({ person, buttons, axes }) => {
      phones.set(person, { connected: true, mapping: 'standard', buttons: filled(buttons.map((value) => ({ pressed: value >= 0.5, value })), REST.buttons), axes: filled(axes, REST.axes) });
    }),
    // Whoever sleeps or has changed to something else has let go of everything
    lobby.on('group', ({ group, seats }) => {
      const holds = (id: string): boolean => seats.some((s) => s.person === id && s.pad === null) && group.people.some((p) => p.id === id && p.here);
      for (const id of Array.from(phones.keys())) if (!holds(id)) phones.delete(id);
    }),
  ];
  const real = (index: number): Pad => {
    let list: ArrayLike<Pad | null> = [];
    // Safari refuses with an error if the frame may not have controllers
    try { list = browser.getGamepads(); } catch { /* the same as none */ }
    const pad = list[index];
    if (!pad?.connected) return REST;
    return { connected: true, mapping: pad.mapping, buttons: filled(pad.buttons, REST.buttons), axes: filled(pad.axes, REST.axes) };
  };
  return {
    of(person) {
      const seat = lobby.seats.find((s) => s.person === person);
      if (seat?.input !== 'controller') return null;
      if (typeof seat.pad === 'number') return real(seat.pad);
      return phones.get(person) ?? { ...REST, connected: lobby.group.people.some((p) => p.id === person && p.here) };
    },
    stop: () => stop.forEach((s) => s()),
  };
}
