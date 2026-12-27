/** All balancing. Lengths in tiles, times in seconds, angles in radians. */
export const TICK = 1 / 60;
export const BODY = 0.43, SHELL = 0.1, MUZZLE = 0.66;
export const MINE = { fuse: 9, flash: 2, arm: 1, near: 1.25, hurry: 0.45, blast: 2.1, lasts: 0.45 };
export const RUN = { lives: 3, lifeEvery: 5, card: 3, ready: 1.2, end: 2.6, fixed: 20, last: 100 };

interface Gun { speed: number; bounces: number; /** On the desk at once */ most: number; cooldown: number }
interface Body { speed: number; turn: number; mines: number }
export const PLAYER: Gun & Body = { speed: 2.5, turn: 7, mines: 2, bounces: 1, most: 5, cooldown: 0.14 };
export const PLAYER_SHELL = 5;

export interface Kind extends Body {
  name: string;
  color: string;
  gun: Gun & { /** Shells in one go and the time between them */ burst: number; gap: number; dart: boolean };
  /** How quickly the horn turns, how often it looks for a new aim, how far off it is, how much it aims ahead */
  aim: { turn: number; every: number; off: number; lead: number; /** Shots over one wall are always found. For more walls: directions of the sweep tried each time */ bank: number };
  mind: {
    /** Preferred way to the closest player in tiles, and how much it wants that */
    range: number; push: number;
    /** 0 does not see shells coming, 1 always gets out of the way if it can */
    dodge: number;
    mineEvery: number;
    /** Walks into the mines of players */
    blind?: boolean;
    hides?: boolean;
  };
}

/** Our own bugs, in the order in which they turn up. They are told apart by outline as well, see draw.ts. */
export const KINDS = {
  tack: {
    name: 'Tack', color: '#b9793f', speed: 0, turn: 0, mines: 0,
    gun: { speed: 4.6, bounces: 1, most: 1, cooldown: 2.6, burst: 1, gap: 0, dart: false },
    aim: { turn: 0.6, every: 0.7, off: 0.12, lead: 0, bank: 0 }, mind: { range: 0, push: 0, dodge: 0, mineEvery: 0 },
  },
  crank: {
    name: 'Crank', color: '#7f93a8', speed: 1.3, turn: 3, mines: 0,
    gun: { speed: 4.6, bounces: 1, most: 1, cooldown: 1.9, burst: 1, gap: 0, dart: false },
    aim: { turn: 1.8, every: 0.5, off: 0.09, lead: 0.3, bank: 0 }, mind: { range: 7, push: 0.6, dodge: 0.4, mineEvery: 0 },
  },
  crumb: {
    name: 'Crumb', color: '#e07b2e', speed: 2.1, turn: 6, mines: 3,
    gun: { speed: 4.6, bounces: 1, most: 1, cooldown: 3.2, burst: 1, gap: 0, dart: false },
    aim: { turn: 1.6, every: 0.6, off: 0.14, lead: 0, bank: 0 }, mind: { range: 5, push: 0.3, dodge: 0.3, mineEvery: 3.2 },
  },
  needle: {
    name: 'Needle', color: '#9fc131', speed: 1.1, turn: 3, mines: 0,
    gun: { speed: 9.5, bounces: 0, most: 1, cooldown: 2.4, burst: 1, gap: 0, dart: true },
    aim: { turn: 2, every: 0.3, off: 0.03, lead: 0.7, bank: 0 }, mind: { range: 8, push: 0.5, dodge: 0.4, mineEvery: 0 },
  },
  trio: {
    name: 'Trio', color: '#a8324a', speed: 1.4, turn: 3.5, mines: 0,
    gun: { speed: 4.8, bounces: 1, most: 3, cooldown: 2, burst: 3, gap: 0.22, dart: false },
    aim: { turn: 2.4, every: 0.3, off: 0.08, lead: 0.4, bank: 0 }, mind: { range: 4, push: 1, dodge: 0.4, mineEvery: 0 },
  },
  prism: {
    name: 'Prism', color: '#2fb3a5', speed: 0, turn: 0, mines: 0,
    gun: { speed: 9, bounces: 2, most: 2, cooldown: 2.2, burst: 1, gap: 0, dart: true },
    aim: { turn: 2.2, every: 0.2, off: 0.015, lead: 0.4, bank: 40 }, mind: { range: 0, push: 0, dodge: 0, mineEvery: 0 },
  },
  hornet: {
    name: 'Hornet', color: '#d9b310', speed: 2.4, turn: 7, mines: 2,
    gun: { speed: 5, bounces: 1, most: 5, cooldown: 1.1, burst: 2, gap: 0.16, dart: false },
    aim: { turn: 3.4, every: 0.2, off: 0.05, lead: 0.8, bank: 0 }, mind: { range: 8, push: 1, dodge: 1, mineEvery: 7 },
  },
  moth: {
    name: 'Moth', color: '#cfc6dd', speed: 1.7, turn: 5, mines: 1,
    gun: { speed: 4.8, bounces: 1, most: 3, cooldown: 1.7, burst: 1, gap: 0, dart: false },
    aim: { turn: 2.6, every: 0.3, off: 0.06, lead: 0.5, bank: 0 }, mind: { range: 6, push: 0.8, dodge: 0.7, mineEvery: 9, hides: true },
  },
  stag: {
    name: 'Stag', color: '#4a3b57', speed: 2.8, turn: 8, mines: 2,
    gun: { speed: 8.5, bounces: 0, most: 2, cooldown: 1.6, burst: 1, gap: 0, dart: true },
    aim: { turn: 3.6, every: 0.15, off: 0.05, lead: 0.8, bank: 0 }, mind: { range: 3, push: 1.2, dodge: 1, mineEvery: 6, blind: true },
  },
} satisfies Record<string, Kind>;
export type KindId = keyof typeof KINDS;
export const KIND_IDS = Object.keys(KINDS) as KindId[];
export const kindOf = (id: KindId): Kind => KINDS[id];

/** Best mission that was cleared, for the title */
export const SEALS = [{ id: 'tin', at: 4 }, { id: 'copper', at: 8 }, { id: 'brass', at: 14 }, { id: 'steel', at: 20 }] as const;
export type SealId = (typeof SEALS)[number]['id'];
export const sealFor = (best: number): SealId | null => SEALS.filter((s) => best >= s.at).pop()?.id ?? null;
