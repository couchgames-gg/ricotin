/**
 * What this device has earned: whoever wins the campaign can have that tank in silver, gold or night from then on, by how hard it
 * was. A person of a lobby is somebody new every evening, so it stays with the device and not with them.
 */
import { COATS, COAT_OF, type Coat } from '../core/content';
import type { Frame } from '../core/frame';
import { TANK_IDS, type TankId } from '../core/roster';
import { coatOf, tankOf, type Setup } from './setup-model';
import { store } from './store';

const KEY = 'coats', WORN = 'coats.worn';
type Owned = Partial<Record<TankId, Coat[]>>;
/** Nothing in it that the game does not know */
function read(): Owned {
  const kept = store.get<Record<string, unknown>>(KEY), out: Owned = {};
  if (!kept || typeof kept !== 'object') return out;
  for (const id of TANK_IDS) { const list = kept[id]; if (Array.isArray(list)) out[id] = COATS.filter((c) => list.includes(c)); }
  return out;
}
export const coatsOf = (tank: TankId): Coat[] => read()[tank] ?? [];
export const hasCoats = (): boolean => TANK_IDS.some((id) => coatsOf(id).length);
/** What a tank wears if nothing else is said: what was chosen for it last, the newest at first */
const wornBy = (tank: TankId): Coat | null => coatsOf(tank).find((c) => c === store.get<Partial<Record<TankId, string>>>(WORN)?.[tank]) ?? null;
const wear = (tank: TankId, coat: Coat | null): void => store.set(WORN, { ...store.get<object>(WORN), [tank]: coat });
const put = (s: Setup, seat: number, coat: Coat | null): void => { s.coats = Array.from({ length: Math.max(seat + 1, s.coats?.length ?? 0) }, (_, i) => (i === seat ? coat : coatOf(s, i))); };
/** Chosen on the page of the tanks */
export function choose(s: Setup, seat: number, tank: TankId, coat: Coat | null): void { wear(tank, coat); put(s, seat, coat); }
/** The tanks of these seats wear what they have: nothing that only another tank has earned. true: something has changed */
export function dressUp(s: Setup, mode: 'campaign' | 'battle', seats: readonly number[]): boolean {
  let news = false;
  for (const seat of seats) {
    const tank = tankOf(s, mode, seat), now = coatOf(s, seat), to = now && coatsOf(tank).includes(now) ? now : wornBy(tank);
    if (now === to) continue;
    put(s, seat, to);
    news = true;
  }
  return news;
}

/** The campaign is won: the tanks of these seats have it from now on */
export function award(f: Frame, seats: readonly number[]): void {
  const owned = read(), coat = COAT_OF[f.difficulty ?? 'medium'];
  let news = false;
  for (const seat of seats) {
    const tank = f.crew?.[seat]?.tank;
    // Whoever has come at the very end was not there
    if (!tank || !f.honours?.some((h) => h.seat === seat) || owned[tank]?.includes(coat)) continue;
    owned[tank] = COATS.filter((c) => c === coat || owned[tank]?.includes(c));
    wear(tank, coat);
    news = true;
  }
  if (news) store.set(KEY, owned);
}
