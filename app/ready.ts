/**
 * Who is ready on the page before a game, and whom it waits for. The rule for all games: the lower button takes what is on
 * the own card, the left one takes that back, and when all are ready anybody holds the lower one to begin. No DOM in here.
 */
import { problem } from './setup-model';
import type { State } from './state';
import { t } from './texts';

/** Somebody on a card: the person in a visit, otherwise the device */
export const whoAt = (s: State, seat: number): string => s.visit?.people[seat]?.id ?? s.seats[seat]?.id ?? '';
export const isReady = (s: State, seat: number): boolean => s.ready.has(whoAt(s, seat));
/** The cards it still waits for. Nobody waits for somebody whose controller or phone is gone. */
export function waiting(s: State): number[] {
  const here = s.online ? s.online.here() : s.visit?.here();
  return s.seats.map((_, i) => i).filter((i) => !isReady(s, i) && (!here || here.has(whoAt(s, i))));
}
export const allReady = (s: State): boolean => s.seats.length > 0 && !waiting(s).length;

/** The button would really begin: nothing is missing, and no kept game has to be asked about first */
export const wouldBegin = (s: State): boolean => !!s.seats.length && !s.old[s.mode] && !(s.mode === 'battle' && problem(s.setup, s.seats.length));

/** By name, as long as those are few */
export const waitsFor = (names: readonly string[]): string => t.waitsFor(names.length > 2 ? String(names.length) : names.join(t.and));
