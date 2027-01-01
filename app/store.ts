/** What the browser keeps: the game of each mode, the last setup and small settings. */
import type { Battle } from '../core/battle';
import type { TeamId } from '../core/roster';
import { isOver as runOver, renew, type Run } from '../core/run';
import type { Game, Mode } from './game';

export const store = {
  raw: (key: string): string | null => { try { return localStorage.getItem(`ricotin.${key}`); } catch { return null; } },
  get: <T>(key: string): T | null => { try { return JSON.parse(store.raw(key) ?? 'null') as T | null; } catch { return null; } },
  set: (key: string, value: unknown): void => { try { localStorage.setItem(`ricotin.${key}`, JSON.stringify(value)); } catch { /* private window */ } },
  remove: (key: string): void => { try { localStorage.removeItem(`ricotin.${key}`); } catch { /* private window */ } },
};

/** Raise it when a saved game no longer fits */
export const VERSION = 1;
/**
 * run or battle, by the mode. open: it was on the screen when it was saved. owners: the device of every seat, in a visit the
 * person, '' where a battle has a bot of its own. kinds, page: see sorting.ts.
 * The rest only matters in a visit: the id of the result, whether the lobby has
 * been told it, and everybody who has had a seat, with their team in a battle.
 */
export interface Saved { version: number; run?: Run; battle?: Battle; open?: boolean; owners?: string[]; kinds?: string[]; page?: string; match?: string; told?: boolean; played?: string[]; sides?: Record<string, TeamId> }

export const gameOf = (s: Saved): Game => (s.battle ? { mode: 'battle', battle: s.battle } : { mode: 'campaign', run: s.run! });
const over = (s: Saved): boolean => (s.battle ? s.battle.phase === 'won' : runOver(s.run!));

/** Where the two modes are kept; base: '' alone, the visit otherwise. The keys of the campaign are those it has always had. */
export const keyOf = (base: string, mode: Mode): string => (base ? (mode === 'campaign' ? base : `${base}.battle`) : mode === 'campaign' ? 'run' : 'battle');

/** finished: also a game that is over comes back, as in a visit */
export function readSaved(key: string, mode: Mode, finished: boolean): Saved | null {
  const s = store.get<Saved>(key), there = s?.version === VERSION && !!(mode === 'campaign' ? s.run?.world : s.battle?.world);
  if (there) {
    if (s!.run) renew(s!.run);
    return finished || !over(s!) ? s : null;
  }
  // What cannot be read is put aside, a new game must not write over it
  const raw = store.raw(key);
  if (raw && raw !== 'null') store.set(`${key}.backup`, raw);
  return null;
}
