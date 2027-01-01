/**
 * Whose controller is whose after the page was loaded again. The browser counts controllers by the order in which they are pressed or
 * plugged in, so their numbers are only good as long as the page is there. Kept with them is their kind: the only one of its kind is
 * recognised, and of several that are alike nobody can tell, so their people are asked one after the other. Whoever is the only one with
 * a controller just presses. No DOM in here. In a visit the lobby does all of this.
 */

/** Another one every time the page is loaded: numbers that were kept by another one count for nothing */
export const PAGE = Math.random().toString(36).slice(2);

/** Who has a seat whose controller is not known yet, or who was asked for and not there: no device is ever called that */
const lostAt = (seat: number): string => `lost${seat}`;
export const goneAt = (seat: number): string => `gone${seat}`;
const isLost = (owner: string | undefined): boolean => !!owner && /^lost\d+$/.test(owner);
const isPad = (owner: string | undefined): boolean => !!owner && /^(pad|lost|gone)\d+$/.test(owner);

/** By seat. kinds: what the browser calls the controller, '' for everything else or where nobody knows. */
export interface Places { owners: string[]; kinds: string[] }

/** Seats that somebody has to be asked about: of every kind that is there more than once, and all if the kind of one is not known */
export function toAsk({ owners, kinds }: Places): number[] {
  const lost = owners.flatMap((owner, i) => (isLost(owner) ? [i] : []));
  if (lost.length < 2) return [];
  const unknown = lost.some((i) => !kinds[i]);
  return lost.filter((i) => unknown || lost.some((k) => k !== i && kinds[k] === kinds[i]));
}

/** The seats of a game that is opened. page: that of who has kept it. */
export function reopened(owners: readonly string[], kinds: readonly string[] = [], page?: string): Places {
  return { owners: owners.map((owner, i) => (page !== PAGE && isPad(owner) ? lostAt(i) : owner)), kinds: owners.map((_, i) => kinds[i] ?? '') };
}

/** Everybody with a controller is asked anew */
export function mixed({ owners, kinds }: Places): Places & { asks: number[] } {
  return { owners: owners.map((owner, i) => (isPad(owner) ? lostAt(i) : owner)), kinds, asks: owners.flatMap((owner, i) => (isPad(owner) ? [i] : [])) };
}

/**
 * The seat of a device that wants one, -1 if it has to wait. kind: '' for the keyboard and for fingers. asks: who is still to be asked,
 * the first one is asked now. answers: the press was made while the screen asked.
 */
export function seatFor(id: string, kind: string, { owners, kinds }: Places, free: (seat: number) => boolean, asks: readonly number[], answers: boolean): number {
  const seats = owners.map((_, i) => i).filter((i) => free(i) && !asks.includes(i));
  const own = seats.find((i) => owners[i] === id && (!kind || !kinds[i] || kinds[i] === kind));
  if (own !== undefined) return own;
  const alike = kind ? seats.filter((i) => isLost(owners[i]) && kinds[i] === kind) : [];
  if (alike.length === 1) return alike[0]!;
  if (asks.length) return kind && answers ? asks[0]! : -1;
  return seats[0] ?? -1;
}
