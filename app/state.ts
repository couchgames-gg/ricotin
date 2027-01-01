/** What the page knows at this moment, and what its screens can ask for. The screens only read it, main.ts changes it. */
import type { Frame } from '../core/frame';
import type { ShieldWay } from '../core/shield';
import type { Device, Pad } from './input';
import type { Game, Mode } from './game';
import type { Visit } from './lobby';
import type { Online } from './online';
import type { Setup } from './setup-model';
import type { Saved } from './store';

/**
 * By seat. The first four stay apart for the common kinds of colour blindness, by hue between blue and orange and by
 * brightness; from the fifth seat on the number above the tank is what tells them apart for sure.
 */
export const COLORS = ['#1f7ae0', '#ff8a00', '#ffe14d', '#e5468f', '#22b8b0', '#8e4bd8', '#8fd63a', '#f4f4f4'];

export interface State {
  screen: 'title' | 'setup' | 'play' | 'pause';
  /** On the title and in the setup: who has joined. In a game: who sits on which seat, null where nobody does. */
  seats: (Device | null)[];
  /** The device of every seat of the game, in a visit the person. '' where a battle has a bot of its own. */
  owners: string[];
  /** What the controller of every seat is called, '' for everything else. Kept with the game, see sorting.ts. */
  kinds: string[];
  /** Seats whose people are asked for their controller, one after the other, before the game goes on */
  asks: number[];
  game: Game;
  frame: Frame;
  /** The games that wait to be gone on with */
  old: Record<Mode, Saved | null>;
  /** null alone */
  visit: Visit | null;
  /** null unless everybody has the game on their own device and a server runs it */
  online: Online | null;
  /** Which mode is being set up */
  mode: Mode;
  setup: Setup;
  /** On the setup: it would throw a kept game away */
  asking: boolean;
  /** Nobody steers one of the tanks any more */
  lost: boolean;
  /** A key or a controller has moved through the menu: the selection is shown */
  steering: boolean;
  /** Where the devices other than the one that leads are on their own card, by device id */
  cursors: Map<string, number>;
  /** In the setup: who is ready, see ready.ts */
  ready: Set<string>;
  /** In the setup: who is asked whether they really want to give up their seat, by device id */
  leaving: Set<string>;
  /** The browser cannot show the picture */
  no3d: boolean;
  /** The frame rate is shown */
  fps: boolean;
  muted: boolean;
}

export interface Actions {
  openSetup(mode: Mode): void;
  /** From the setup. sure: even if a kept game is thrown away by it */
  start(sure?: boolean): void;
  resume(mode: Mode): void;
  toTitle(): void;
  /** The setup has been changed */
  changed(): void;
  goOn(): void;
  /** In the pause: everybody is asked anew which controller is theirs */
  sort(): void;
  /** Whoever is asked for now is not there */
  absent(): void;
  /** In the pause: another way to have the shield, at once */
  shield(way: ShieldWay): void;
  /** At the end of the campaign: the medals at once, or on without an end */
  after(what: 'skip' | 'endless'): void;
  toggleSound(): void;
  toggleFps(): void;
  toggleDirect(): void;
  toggleFull(): void;
  /** In the setup: this device gives up its seat */
  standUp(id: string): void;
  /** Back to the lobby, in a visit */
  leave(): void;
  choose(seat: number, index: number): void;
  /** Takes the last improvement back, as long as others are still choosing */
  unchoose(seat: number): void;
  /** In the setup: this card is ready, or not any more */
  ready(seat: number, on: boolean): void;
}

/** The colour of a seat: that of the lobby where one of its people sits */
export function colorOf(s: State, seat: number): string {
  const inGame = s.screen === 'play' || s.screen === 'pause';
  const person = inGame ? s.owners[seat] : s.visit?.people[seat]?.id;
  return s.visit?.person(person ?? '')?.color ?? COLORS[seat % COLORS.length]!;
}
/** From so many people of a visit on, colours alone do not tell who is who: everybody has their number as well */
const CROWD = 5;
export const isCrowd = (s: State): boolean => (s.visit?.people.length ?? 0) >= CROWD;
export const colorsOf = (s: State): string[] => COLORS.map((_, i) => colorOf(s, i));
export const isFull = (): boolean => !!document.fullscreenElement;
export type PadOrNone = Pad | undefined;
