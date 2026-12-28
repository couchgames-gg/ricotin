/**
 * The moving picture, t in seconds. Two offers that are seen from behind, then the tank turns for the one in front, which is taken.
 * lit: what lit.mjs has to draw for this moment.
 */
export const LONG = 5, RATE = 15;
const ease = (from, to, t) => { const k = Math.min(1, Math.max(0, (t - from) / (to - from))); return k * k * (3 - 2 * k); };
export function moment(t) {
  const at = t < 0.9 ? 0 : t < 2.1 ? 1 : 2, since = t - [-1, 0.9, 2.1][at], up = ['magazine', 'drive', 'armour'][at], turning = ease(2.1, 2.75, t), taken = t >= 3.7;
  const rise = at === 2 ? ease(0.5, 0.8, since) : ease(0.05, 0.35, since);
  return {
    lit: { tank: 'tiger', team: 'germany', seat: '#1f7ae0', up, way: 'best', hull: +(-0.72 + turning * 1.44).toFixed(3), rise: +rise.toFixed(2), w: 930, h: 717 },
    page: { at, taken, quiet: rise < 1, thread: ease(3.75, 4.3, t), gone: ease(3.7, 3.95, t), down: t > 3.55 && t < 3.7 },
  };
}
export const nameOf = (lit) => `film-${lit.up}-${lit.hull}-${lit.rise}`;
