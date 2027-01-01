/** All balancing. Lengths in tiles, times in seconds, angles in radians. */
import type { TankId } from './roster';

export const TICK = 1 / 60;
export const BODY = 0.43, SHELL = 0.1, MUZZLE = 0.66;
export const MINE = { fuse: 9, flash: 2, arm: 1, near: 1.25, hurry: 0.45, blast: 2.1, lasts: 0.45 };
/** lives: at the start; most: more than that nobody can have; boss: lives for beating one. fixed: missions that are the same in every run, last: hardly anybody gets there. */
export const RUN = { lives: 3, alone: 5, most: 5, boss: 1, card: 3, ready: 1.2, end: 2.6, fixed: 40, last: 100 };
/** The box that a supply tank drops. wait: seconds that a cleared mission waits for somebody to fetch it; near: how close one has to come */
export const BOX = { wait: 7, near: 0.85 };
/** Mines of a map: how close a tank sets one off, and how far off the blast a rocket has at most (whatever reaches further is a mine's) */
export const LYING = { near: 0.62, rocket: 1.5 };
/** An enemy at its post. sight: tiles it sees along a free line; hear: tiles to a blast that wakes it; wake: seconds until it can shoot; patience: seconds without anything from any player until all wake up; waits: so long after that whoever does nothing is out, if others wait for the next try */
export const POST = { sight: 8.5, hear: 4, wake: 0.7, patience: 40, waits: 15 };
/**
 * After mission 40: the maps of the later chapters again, mirrored, with other enemies. foes: how many there are at least in mission
 * 41, by players; more: missions for each one on top, most: never more than that. per: how much the mildest kind that comes rises
 * with every mission, by its place in LATE.
 */
export const ENDLESS_RUN = { foes: [9, 11, 13, 15], more: 4, most: 22, per: 0.08 };

/**
 * The end after mission 40, see core/finale.ts. lap: where the tanks drive, in tiles: from left to right along top, around with
 * the radius turn, and back. gap, apart: tiles between two of them on the way and at the end. wait: seconds before they
 * set off, salute: when they fire, show: when the medals come, skip: from when on that can be skipped.
 */
export const FINALE = { lap: { left: 2.5, right: 16.5, top: 3, turn: 4.6 }, gap: 1.9, apart: 2.6, speed: 4.6, wait: 0.9, salute: [9.4, 10, 10.6], show: 12, skip: 0.5 };
/** What a tank can be coated in once it has won the campaign, by how hard that was */
export const COATS = ['silver', 'gold', 'night'] as const;
export type Coat = (typeof COATS)[number];
export const COAT_OF: Record<Difficulty, Coat> = { easy: 'silver', medium: 'gold', hardcore: 'night' };

/** easy: tanks come back for ever. medium: a stock of lives for all. hardcore: whoever is destroyed is out, the run ends with the last one. */
export const DIFFICULTIES = {
  easy: { endless: true, outForGood: false, /** How quick the bosses are with their weapons */ boss: 0.6, /** Seconds before an enemy sees a new shell */ react: 0.35, /** Missions ahead in WITS, or behind */ ahead: -18, /** How much of CROWD counts */ crowd: 0.3, /** One out of so many enemies stays at home, 0 for none */ fewer: 4 },
  medium: { endless: false, outForGood: false, boss: 1, react: 0, ahead: 0, crowd: 1, fewer: 0 },
  hardcore: { endless: false, outForGood: true, boss: 1.25, react: 0, ahead: 14, crowd: 1, fewer: 0 },
} as const;
export type Difficulty = keyof typeof DIFFICULTIES;
/** What a frame says for lives without end */
export const ENDLESS = -1;

/** A choice between improvements. time: seconds until whoever has not chosen gets the first; linger: seconds from the last choice of all until it goes on, in which it can still be taken back */
export const PICK = { offers: 3, time: 20, linger: 1 };
/** In the campaign everybody builds their tank one stage further, out of all that is possible. time: as above, more: seconds on top for every choice that somebody has to catch up with */
export const BUILDING = { time: 30, more: 8 };
/** After missions 3, 6 and 9 of a chapter, and after the boss of the first three */
export const pickAfter = (mission: number): boolean => (mission % 10 === 0 ? mission > 0 && mission <= 30 : mission % 10 % 3 === 0);
/** How many choices somebody has had who has been there from the first mission to the end of this one */
export const choicesBy = (mission: number): number => Array.from({ length: Math.max(0, mission) }, (_, i) => i + 1).filter(pickAfter).length;

interface Gun { speed: number; bounces: number; /** On the desk at once */ most: number; cooldown: number }
interface Body { speed: number; turn: number; mines: number }
export const PLAYER: Gun & Body = { speed: 2.5, turn: 7, mines: 2, bounces: 1, most: 5, cooldown: 0.14 };
export const PLAYER_SHELL = 5;

/** What can differ from tank to tank among those at the seats. One hit destroys a tank; armour swallows the first one of a round that comes from the front. */
export const AT_ONCE = 1000;
export interface Build {
  speed: number; turn: number; /** How fast the turret follows the aim, AT_ONCE and more: with it */ turret: number; shellSpeed: number; bounces: number; magazine: number; cooldown: number;
  mines: number; mineRadius: number; armour: boolean;
  /** What the second button does: mines, a rocket that is steered, one that flies straight, or grenades that are lobbed */
  second: 'mine' | 'rocket' | 'straight' | 'launcher';
  /** How fast a steered rocket comes around, and the wait after one has gone */
  rocketTurn: number; rocketWait: number;
  /** Campaign only: how far the five parts are built, see PARTS. Everything else in here follows from them, see built(). */
  parts?: Parts;
  /** Campaign only. charge: tiles that the blast of a rocket reaches further; loader: share of the wait for a rocket; */
  charge?: number; loader?: number;
  /** Which of the stages in LAUNCHER its launcher has, from 0. Missing: a tank of battles, with BATTLE_LAUNCHER and ROCKET as they are there */
  thrower?: number;
  /** Shells blow the cubes away that they hit */
  breaker?: boolean;
}
/** A rocket that whoever fired it steers, standing still meanwhile. wait: from one to the next, least: no improvement makes it shorter. size: what has to touch; blast: who and which cubes it takes along */
export const ROCKET = { speed: 7, turn: 4.5, wait: 12, least: 7, life: 3, size: 0.12, blast: 0.8 };
/** The same of a tank in the campaign: what moves there is hit less often */
export const GUIDED = { wait: 8, least: 5, blast: 1 };
/** Which of the two a tank has: one that is built up part by part is one of the campaign */
export const guidedOf = (b: Build | undefined): typeof GUIDED => ({ wait: b?.rocketWait ?? ROCKET.wait, ...(b?.parts ? { least: GUIDED.least, blast: GUIDED.blast } : { least: ROCKET.least, blast: ROCKET.blast }) });
/**
 * How bots fly the guided missile, so that it can be seen where it goes. leg: seconds of one arc of the course. turning, changing: what
 * a tight arc and a change of arc cost when a course is chosen. look: steps between two thoughts about a launch. least: seconds of
 * flight to a foe below which it is not fired. blind: the last tiles without any correction. far: tiles a foe has to be away.
 * nodes: how long it searches for a course. blow: distance at which it sets the rocket off while going past.
 */
export const ROCKET_PILOT = { leg: 0.25, turning: 0.25, changing: 0.7, look: 20, least: 0.8, blind: 2, far: 3, nodes: 260, blow: 0.9 };
/**
 * By level. lead: how much it aims ahead of a moving foe. every: seconds between corrections. gentle: the most a correction changes
 * the turning rate (rad/s). turn: share of the rocket's turning rate it uses. room: distance it likes to keep from walls.
 * will: chance to take an opportunity, at each look.
 */
export const PILOTS = {
  easy: { lead: 0, every: 0.6, gentle: 1, turn: 0.55, room: 0.45, will: 0.05 },
  normal: { lead: 0.5, every: 0.55, gentle: 1.2, turn: 0.65, room: 0.38, will: 0.13 },
  hard: { lead: 0.85, every: 0.45, gentle: 1.4, turn: 0.7, room: 0.34, will: 0.25 },
  person: { lead: 0.5, every: 0.55, gentle: 1.2, turn: 0.65, room: 0.38, will: 0.13 },
} as const;
/**
 * The rocket that flies straight on while its tank drives and shoots, faster than any shell of a player. Shells do not stop it.
 * wait: from one to the next, least: no improvement makes it shorter. hold: the gun is quiet this long after a launch, without that the rocket wins clearly more duels than the guided one.
 */
export const STRAIGHT = { speed: 9, wait: 8, least: 5, size: 0.12, blast: 0.8, hold: 0.8 };
/**
 * A grenade that is lobbed over the walls, by lob() in core/world.ts. reach: of its blast. time, far: seconds it is in the air, and
 * more of them for every tile of the way. longest: no flight takes more seconds than that.
 * The launcher of a player: full: seconds until the button has been held for all of its range, whatever stage it is in, least: tiles a tap
 * throws, rate: how much faster the ring gets on its way, see throwOf().
 */
export const GRENADE = { reach: 0.75, time: 0.65, far: 0.06, longest: 6, least: 1.6, early: 0.2, full: 1.4, rate: 2.634 };
interface Launcher { most: number; reach: number; wait: number; /** It throws three at once, side by side, so many tiles apart */ apart?: number }
/** The stages of the launcher in the campaign. most: tiles it throws, reach: of its blast, wait: seconds from one to the next. */
export const LAUNCHER: readonly Launcher[] = [
  { most: 10, reach: 0.95, wait: 13 }, { most: 15, reach: 1.15, wait: 10 }, { most: 22, reach: 1, wait: 8, apart: 1.4 },
];
/** And the one of battles, which stays as it is */
export const BATTLE_LAUNCHER: Launcher = { most: 11, reach: 0.9, wait: 12 };
export const launcherOf = (b: Build): Launcher => (b.thrower === undefined ? BATTLE_LAUNCHER : LAUNCHER[b.thrower]!);
const SWELL = Math.exp(GRENADE.rate * (GRENADE.full - GRENADE.early)) - 1;
/** How far a grenade goes after the button was held for so many seconds: slowly first, then faster and faster, and after GRENADE.full no further */
export const throwOf = (held: number, most: number): number =>
  GRENADE.least + ((most - GRENADE.least) * (Math.exp(GRENADE.rate * (Math.max(GRENADE.early, Math.min(GRENADE.full, held)) - GRENADE.early)) - 1)) / SWELL;
/** The other way round: how long to hold it for that distance */
export const holdFor = (tiles: number, most: number): number =>
  GRENADE.early + Math.log(1 + (SWELL * (Math.max(GRENADE.least, Math.min(most, tiles)) - GRENADE.least)) / (most - GRENADE.least)) / GRENADE.rate;
/**
 * How bots use the launcher. look: steps between two thoughts about it, will: the chance that it does then. least: tiles to the
 * place at least; clear: so far beyond the blast the own side has to be. ahead: seconds that it thinks ahead at most. late: seconds that a hand is
 * early or late in any case, hand, skew: how much more by the error of its aim, and how far off its direction is. near: how close the gun
 * has to be before it presses, patience: seconds until it gives up on that.
 */
export const THROWER = { look: 20, will: 0.25, least: 3, clear: 0.9, ahead: 1.2, late: 0.02, hand: 0.8, skew: 1.5, near: 0.12, patience: 0.8 };
/** Armour holds against one hit a round, and only from within this angle of the front of the hull */
export const ARMOUR_FRONT = 0.8;
/**
 * The shield as the hull is built up, from none on. hits: how many it holds in a mission; wide: how much further it reaches to either side.
 * With one of the other ways of core/shield.ts everybody begins with the one after none, and comes one further than without.
 */
export const PLATES: readonly { hits: number; wide: number }[] = [{ hits: 0, wide: 1 }, { hits: 1, wide: 1 }, { hits: 1, wide: 1.5 }, { hits: 2, wide: 1.5 }, { hits: 3, wide: 1.5 }];
/**
 * The trial of core/shield.ts. both: as ARMOUR_FRONT, for each of the two plates at the front and at the back. Steered like a tank:
 * turn is the share of a build's turning rate, turnMost radians in a second at most; dead: share of a lever that does nothing; gentle: how slowly turning begins.
 */
export const SHIELD = { both: 0.5, turn: 0.45, turnMost: 4.6, dead: 0.2, gentle: 1.5 };
export const BUILD: Build = {
  speed: PLAYER.speed, turn: PLAYER.turn, turret: AT_ONCE, shellSpeed: PLAYER_SHELL, bounces: PLAYER.bounces, magazine: PLAYER.most,
  cooldown: PLAYER.cooldown, mines: PLAYER.mines, mineRadius: MINE.blast, armour: false,
  second: 'mine', rocketTurn: ROCKET.turn, rocketWait: ROCKET.wait,
};

const tankOf = (change: Partial<Build>): Build => ({ ...BUILD, ...change });
/**
 * The tanks at the seats. Each has at most two strengths and one or two weaknesses over the sherman, which is PLAYER itself.
 * Balanced with bots, see tests/tanks.test.ts. Improvements add to these, up to the same limits for all.
 */
export const TANKS: Record<TankId, Build> = {
  sherman: BUILD,
  t34: tankOf({ speed: 2.9, shellSpeed: 5.4, magazine: 3 }),
  tiger: tankOf({ speed: 2, shellSpeed: 5.5, turret: 5 }),
  panzer3: tankOf({ turn: 11, shellSpeed: 6.15, magazine: 3, cooldown: 0.2 }),
  panzer4: tankOf({ shellSpeed: 5.45, speed: 2.2 }),
  panther: tankOf({ speed: 2.8, shellSpeed: 6.8, cooldown: 0.22 }),
  churchill: tankOf({ speed: 2, bounces: 2, mines: 3 }),
  cromwell: tankOf({ speed: 3.2, turn: 9, shellSpeed: 5.7, magazine: 2 }),
  kv1: tankOf({ speed: 2, magazine: 8, shellSpeed: 5.35, turret: 6 }),
};

// ---- the campaign: a tank that is built up part by part

export const PARTS = ['tracks', 'gun', 'loader', 'second', 'hull'] as const;
export type PartId = (typeof PARTS)[number];
export const LAST_STAGE = 3;
/** The stages of the five parts, 0 to LAST_STAGE. way: where the second weapon goes, from its first stage on. */
export interface Parts extends Record<PartId, number> { way?: 'rockets' | 'grenades' }
/** What can go up next. The second weapon has two ways, and whoever has taken one of them stays on it. */
export const STEPS = ['tracks', 'gun', 'loader', 'rockets', 'grenades', 'hull'] as const;
export type StepId = (typeof STEPS)[number];
export const isStep = (id: string): id is StepId => (STEPS as readonly string[]).includes(id);
export const partOf = (id: StepId): PartId => (id === 'rockets' || id === 'grenades' ? 'second' : id);
/** The third stage of anything needs a boss that has been beaten */
export const MASTER = 10;
/** taste: how much a stand-in likes it among those that are equally far */
export const TASTE: Record<StepId, number> = { loader: 1.2, gun: 1.1, hull: 1.1, rockets: 1, grenades: 0.9, tracks: 0.8 };

/** Two shells at once, this long a wait between two shots, and nothing but mines: the rest is earned. In a battle everybody has all of it from the start. */
const COOLDOWN: Record<TankId, number> = { sherman: 0.4, t34: 0.35, tiger: 0.45, panzer3: 0.3, panzer4: 0.38, panther: 0.5, churchill: 0.45, cromwell: 0.28, kv1: 0.69 };
/** What some tanks have already when a campaign begins */
const AHEAD: Partial<Record<TankId, Partial<Parts>>> = { kv1: { loader: 1 } };
export const firstParts = (tank: TankId): Parts => ({ tracks: 0, gun: 0, loader: 0, second: 0, hull: 0, ...AHEAD[tank] });

/** What every stage of a part changes about a tank. The launcher has its numbers in LAUNCHER, the hull in PLATES. */
type Change = (b: Build) => Partial<Build>;
const STAGES: Record<Exclude<StepId, 'hull'>, readonly [Change, Change, Change]> = {
  tracks: [(b) => ({ speed: b.speed + 0.35 }), (b) => ({ turn: b.turn + 2.5 }), (b) => ({ speed: b.speed + 0.5, turn: b.turn + 3 })],
  gun: [(b) => ({ shellSpeed: b.shellSpeed + 1.4 }), (b) => ({ bounces: b.bounces + 1 }), () => ({ breaker: true })],
  loader: [loads, loads, loads],
  rockets: [() => ({ second: 'straight', loader: 1.5 }), () => ({ second: 'rocket', loader: 1 }), (b) => ({ rocketTurn: b.rocketTurn + 1.5, rocketWait: 5.5, charge: 0.3 })],
  grenades: [() => ({ second: 'launcher', thrower: 0 }), () => ({ thrower: 1 }), () => ({ thrower: 2 })],
};
function loads(b: Build): Partial<Build> { return { magazine: b.magazine + 1, cooldown: Math.round(b.cooldown * 720) / 1000 }; }
/** A tank of the campaign with its parts built so far */
export function built(tank: TankId, parts: Parts): Build {
  let b: Build = { ...TANKS[tank], magazine: 2, cooldown: COOLDOWN[tank], rocketWait: GUIDED.wait, parts: { ...parts }, armour: parts.hull > 0 };
  for (const id of STEPS) {
    if (id === 'hull' || (partOf(id) === 'second' && parts.way !== id)) continue;
    for (const change of STAGES[id].slice(0, parts[partOf(id)])) b = { ...b, ...change(b) };
  }
  return b;
}
export const startOf = (tank: TankId): Build => built(tank, firstParts(tank));
/** With one part a stage further */
export const further = (parts: Parts, id: StepId): Parts => ({ ...parts, [partOf(id)]: parts[partOf(id)] + 1, ...(partOf(id) === 'second' && { way: id as Parts['way'] }) });
/** Why a part does not go up: the other way of the second weapon has been taken, it is complete, or it waits for a boss. null: it does. */
export function shutBy(parts: Parts, id: StepId, mission: number): 'other' | 'full' | 'boss' | null {
  const at = parts[partOf(id)];
  if (partOf(id) === 'second' && at && parts.way !== id) return 'other';
  if (at >= LAST_STAGE) return 'full';
  return at === LAST_STAGE - 1 && mission < MASTER ? 'boss' : null;
}
/** How many stages it is away from how it began */
export const stagesOf = (parts: Parts, tank: TankId): number => { const first = firstParts(tank); return PARTS.reduce((n, id) => n + parts[id] - first[id], 0); };
/** Runs saved before there were parts: the nearest ones to what had been improved about a tank */
export function partsFrom(b: Build, tank: TankId): Parts {
  const t = TANKS[tank], most = (n: number): number => Math.max(0, Math.min(LAST_STAGE, Math.round(n)));
  const fast = b.speed > t.speed + 0.1, quick = b.turn > t.turn + 0.5, second = { mine: 0, straight: 1, rocket: 2, launcher: 1 + Math.min(2, b.thrower ?? 0) }[b.second];
  return {
    tracks: b.speed - t.speed >= 0.65 && quick ? 3 : fast && quick ? 2 : Number(fast || quick),
    gun: b.breaker ? 3 : b.bounces > t.bounces ? 2 : Number(b.shellSpeed > t.shellSpeed + 0.1),
    loader: Math.max(firstParts(tank).loader, most((b.magazine - 2 + Math.log(b.cooldown / (tank === 'kv1' ? 0.5 : COOLDOWN[tank])) / Math.log(0.72)) / 2)),
    second: second && most(second + Number(b.second !== 'launcher' && (b.loader ?? 1) < 0.6)),
    hull: Number(b.armour),
    ...(second && { way: b.second === 'launcher' ? 'grenades' as const : 'rockets' as const }),
  };
}

/** What a menu shows of a build: 1 to 5, the sherman is 3 wherever it is average */
export const RATINGS = ['drive', 'agility', 'shell', 'fire', 'tricks'] as const;
export type Rating = (typeof RATINGS)[number];
export function ratingsOf(b: Build): Record<Rating, number> {
  const stars = (v: number): number => Math.round(Math.max(1, Math.min(5, 3 + v)));
  return {
    drive: stars((b.speed - PLAYER.speed) * (b.speed < PLAYER.speed ? 4 : 3)),
    // Hull and turret
    agility: stars((b.turn - PLAYER.turn) / 2 + (b.turret < AT_ONCE ? -2 : 0)),
    shell: stars((b.shellSpeed - PLAYER_SHELL) * 1.3),
    fire: stars((b.magazine - PLAYER.most) / 1.5 - (b.cooldown - PLAYER.cooldown) * 6),
    // What can be done around corners
    tricks: stars((b.bounces - PLAYER.bounces) * 2 + (b.mines - PLAYER.mines) * 0.8),
  };
}

/** One step up of a number, null once it is at its limit */
const step = (b: Build, key: 'speed' | 'turn' | 'shellSpeed' | 'bounces' | 'magazine' | 'mines' | 'mineRadius', by: number, most: number): Build | null =>
  // Less than half a step would not be felt
  (b[key] > most - by / 2 ? null : { ...b, [key]: Math.min(most, b[key] + by) });
const mined = (b: Build, raised: Build | null): Build | null => (b.second === 'mine' ? raised : null);

/**
 * The improvements of a battle. null: cannot be raised. taste: how much a bot wants it.
 * Those that bots can make use of are stepped to win 55 to 62 of 100 duels against a tank without. What is about moving, mines and
 * spare shells they cannot value: those steps wait for people.
 */
export const UPGRADES = {
  shell: { taste: 1.2, up: (b: Build) => step(b, 'shellSpeed', 1.4, 8.2) },
  magazine: { taste: 0.7, up: (b: Build) => step(b, 'magazine', 1, 8) },
  reload: { taste: 1.3, up: (b: Build): Build | null => (b.cooldown <= 0.08 ? null : { ...b, cooldown: Math.max(0.07, b.cooldown * 0.72) }) },
  bounce: { taste: 0.8, up: (b: Build) => step(b, 'bounces', 1, 3) },
  drive: { taste: 0.8, up: (b: Build) => step(b, 'speed', 0.3, 3.4) },
  turn: { taste: 0.6, up: (b: Build) => step(b, 'turn', 2, 11) },
  mine: { taste: 0.6, up: (b: Build) => mined(b, step(b, 'mines', 1, 4)) },
  blast: { taste: 0.6, up: (b: Build) => mined(b, step(b, 'mineRadius', 0.35, 2.8)) },
  // The second weapon goes up one way or the other: mines, rocket, guided missile, or mines, launcher
  rocket: { taste: 1.3, up: (b: Build): Build | null => (b.second !== 'straight' ? null : { ...b, second: 'rocket' }) },
  homing: { taste: 1, up: (b: Build): Build | null => (b.second !== 'rocket' || b.rocketWait <= ROCKET.least ? null : { ...b, rocketTurn: b.rocketTurn + 1, rocketWait: Math.max(ROCKET.least, b.rocketWait - 2.5) }) },
  straight: { taste: 1.2, up: (b: Build): Build | null => (b.second !== 'mine' ? null : { ...b, second: 'straight' }) },
  launcher: { taste: 1, up: (b: Build): Build | null => (b.second !== 'mine' ? null : { ...b, second: 'launcher' }) },
  armour: { taste: 1.5, up: (b: Build): Build | null => (b.armour ? null : { ...b, armour: true }) },
} satisfies Record<string, { taste: number; up: (b: Build) => Build | null }>;
export type UpgradeId = keyof typeof UPGRADES;
export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];
/** Everything that can be chosen: in a battle an improvement, in the campaign the next stage of a part */
export type ChoiceId = UpgradeId | StepId;
/** Those that put another weapon in the place of what the second button did before */
export const WEAPONS: readonly UpgradeId[] = ['rocket', 'straight', 'launcher'];
const WAITS: Record<Exclude<Build['second'], 'mine'>, (b: Build) => readonly [wait: number, least: number]> = {
  rocket: (b) => [guidedOf(b).wait, guidedOf(b).least], straight: () => [STRAIGHT.wait, STRAIGHT.least], launcher: (b) => [launcherOf(b).wait, launcherOf(b).wait],
};
/** Seconds from one use of the second weapon to the next, 0 for mines */
export function waitOf(b: Build): number {
  if (b.second === 'mine') return 0;
  const [wait, least] = WAITS[b.second](b);
  return Math.max(Math.min(wait, least), wait * (b.loader ?? 1));
}

/**
 * Who chooses how much after a round of a battle. win, lose: choices for each seat of the team that has or has not won it;
 * a drawn round gives everybody draw. more: offers on top for losers. best: one choice more for whoever has destroyed the most.
 * loan: the winners get one improvement on top for the next round only.
 */
export interface Reward { win: number; lose: number; draw: number; more?: number; best?: boolean; loan?: boolean }
export const REWARDS = {
  none: { win: 0, lose: 0, draw: 0 },
  even: { win: 1, lose: 1, draw: 1 },
  winners: { win: 2, lose: 1, draw: 1 },
  choice: { win: 1, lose: 1, draw: 1, more: 2 },
  losers: { win: 1, lose: 2, draw: 1 },
  best: { win: 1, lose: 1, draw: 1, best: true },
  loan: { win: 1, lose: 1, draw: 1, loan: true },
} satisfies Record<string, Reward>;
export type RewardId = keyof typeof REWARDS;

/** hits: how many it takes from one player; crew: more of them for everybody else. guard: seconds after a hit in which nothing gets through. */
export interface Boss { hits: number; crew: number; guard: number }
export interface Kind extends Body {
  name: string;
  color: string;
  /** How large it is against a tank of a player, 1 if missing */
  size?: number;
  /** A paint of its own, for those that share the model of another one */
  paint?: string;
  /** Armour that always holds, within this angle of the front of the hull. Only a mine gets through. */
  shield?: number;
  /** Seconds that a shot is announced */
  wind?: number;
  boss?: Boss;
  gun: Gun & { /** Shells in one go and the time between them */ burst: number; gap: number; dart: boolean };
  /** How quickly the horn turns, how often it looks for a new aim, how far off it is, how much it aims ahead */
  aim: { turn: number; every: number; off: number; lead: number; /** Shots off walls: 0 never, 1 off one wall, 2 off two walls. Bosses keep their own rules. */ walls: 0 | 1 | 2; /** Shots over one wall are always found. For more walls: directions of the sweep tried each time */ bank: number };
  mind: {
    /** Preferred way to the closest player in tiles, and how much it wants that */
    range: number; push: number;
    /** 0 does not see shells coming, 1 always gets out of the way if it can */
    dodge: number;
    mineEvery: number;
    /** Walks into the mines of the other side */
    blind?: boolean;
    /** How much it minds mines, 1 if missing */
    wary?: number;
    /** Seconds between choices of way, if not the usual */
    steer?: number;
    hides?: boolean;
  };
}

/** Our own bugs, in the order in which they turn up. They are told apart by outline as well, see draw.ts. */
export const KINDS = {
  tack: {
    name: 'Tack', color: '#b9793f', speed: 0, turn: 0, mines: 0,
    gun: { speed: 4.4, bounces: 1, most: 1, cooldown: 3.2, burst: 1, gap: 0, dart: false },
    aim: { turn: 0.6, every: 0.7, off: 0.2, lead: 0, walls: 0, bank: 0 }, mind: { range: 0, push: 0, dodge: 0, mineEvery: 0 },
  },
  crank: {
    name: 'Crank', color: '#7f93a8', speed: 1.3, turn: 3, mines: 0,
    gun: { speed: 4.6, bounces: 1, most: 2, cooldown: 2, burst: 1, gap: 0, dart: false },
    aim: { turn: 1.8, every: 0.5, off: 0.12, lead: 0.3, walls: 0, bank: 0 }, mind: { range: 7, push: 0.6, dodge: 0.4, mineEvery: 0 },
  },
  crumb: {
    name: 'Crumb', color: '#e07b2e', speed: 2.1, turn: 6, mines: 3,
    gun: { speed: 4.6, bounces: 1, most: 2, cooldown: 2.4, burst: 1, gap: 0, dart: false },
    aim: { turn: 1.6, every: 0.6, off: 0.16, lead: 0, walls: 0, bank: 0 }, mind: { range: 5, push: 0.3, dodge: 0.3, mineEvery: 3.2 },
  },
  needle: {
    name: 'Needle', color: '#9fc131', speed: 1.5, turn: 3.5, mines: 0,
    gun: { speed: 8.4, bounces: 0, most: 1, cooldown: 2.6, burst: 1, gap: 0, dart: true },
    aim: { turn: 1.8, every: 0.3, off: 0.05, lead: 0.5, walls: 0, bank: 0 }, mind: { range: 8, push: 0.5, dodge: 0.4, mineEvery: 0 },
  },
  trio: {
    name: 'Trio', color: '#a8324a', speed: 1.6, turn: 4, mines: 0,
    gun: { speed: 4.6, bounces: 1, most: 3, cooldown: 2.6, burst: 3, gap: 0.22, dart: false },
    aim: { turn: 2.2, every: 0.3, off: 0.14, lead: 0.2, walls: 1, bank: 0 }, mind: { range: 4, push: 1, dodge: 0.4, mineEvery: 0 },
  },
  prism: {
    name: 'Prism', color: '#2fb3a5', speed: 1.3, turn: 4, mines: 0,
    gun: { speed: 6.5, bounces: 2, most: 2, cooldown: 2.8, burst: 1, gap: 0, dart: true },
    aim: { turn: 1.6, every: 0.25, off: 0.12, lead: 0.3, walls: 2, bank: 30 }, mind: { range: 6, push: 0.7, dodge: 0.3, mineEvery: 0 },
  },
  hornet: {
    name: 'Hornet', color: '#d9b310', speed: 2.4, turn: 7, mines: 2,
    gun: { speed: 4, bounces: 1, most: 5, cooldown: 2, burst: 2, gap: 0.2, dart: false },
    aim: { turn: 2.4, every: 0.2, off: 0.17, lead: 0.56, walls: 1, bank: 0 }, mind: { range: 8, push: 1, dodge: 1, mineEvery: 7 },
  },
  moth: {
    name: 'Moth', color: '#cfc6dd', speed: 1.6, turn: 5, mines: 1,
    gun: { speed: 4.4, bounces: 1, most: 3, cooldown: 1.9, burst: 1, gap: 0, dart: false },
    aim: { turn: 2, every: 0.38, off: 0.14, lead: 0.35, walls: 1, bank: 0 }, mind: { range: 6, push: 0.8, dodge: 0.7, mineEvery: 9, hides: true },
  },
  stag: {
    name: 'Stag', color: '#4a3b57', speed: 2.2, turn: 7, mines: 2,
    gun: { speed: 7.5, bounces: 0, most: 2, cooldown: 1.8, burst: 1, gap: 0, dart: true },
    aim: { turn: 2.6, every: 0.19, off: 0.12, lead: 0.58, walls: 0, bank: 0 }, mind: { range: 3, push: 1.2, dodge: 1, mineEvery: 6, blind: true },
  },
  // New in the campaign of forty maps. What makes them special is in foes.ts and bosses.ts.
  shield: {
    name: 'Shield', color: '#5f7f8f', paint: '#5d7f96', speed: 1.1, turn: 0.5, mines: 0, shield: 0.75,
    gun: { speed: 4, bounces: 1, most: 2, cooldown: 2.8, burst: 1, gap: 0, dart: false },
    aim: { turn: 1.2, every: 0.6, off: 0.2, lead: 0.1, walls: 0, bank: 0 }, mind: { range: 4, push: 0.9, dodge: 0, mineEvery: 0 },
  },
  rocketeer: {
    name: 'Rocketeer', color: '#b5553b', paint: '#b06a3c', speed: 1.2, turn: 2, mines: 0, wind: 1.4,
    gun: { speed: 5.5, bounces: 0, most: 1, cooldown: 4.5, burst: 1, gap: 0, dart: true },
    aim: { turn: 1.4, every: 0.38, off: 0.13, lead: 0.25, walls: 0, bank: 0 }, mind: { range: 9, push: 0.4, dodge: 0.3, mineEvery: 0 },
  },
  supply: {
    name: 'Supply', color: '#d8c27a', paint: '#d9bd5a', speed: 2, turn: 6, mines: 0,
    gun: { speed: 4.6, bounces: 0, most: 0, cooldown: 9, burst: 1, gap: 0, dart: false },
    aim: { turn: 2, every: 0.5, off: 0.1, lead: 0, walls: 0, bank: 0 }, mind: { range: 40, push: 1, dodge: 0.6, mineEvery: 0 },
  },
  // At the end of the list: the place in it is what a saved run and the wire know a kind by
  giant: {
    name: 'Giant', color: '#7a2f2b', paint: '#8c3a30', speed: 0.6, turn: 0.35, mines: 0, size: 1.7, shield: 0.85, wind: 0.8, boss: { hits: 3, crew: 2, guard: 1.2 },
    gun: { speed: 4.2, bounces: 1, most: 12, cooldown: 2.8, burst: 1, gap: 0.24, dart: false },
    aim: { turn: 1.2, every: 0.3, off: 0.12, lead: 0.3, walls: 0, bank: 0 }, mind: { range: 2, push: 1, dodge: 0, mineEvery: 0 },
  },
  twin: {
    name: 'Twin', color: '#5a3f86', paint: '#6a4aa0', speed: 1.6, turn: 4, mines: 1, size: 1.25, wind: 0.55, boss: { hits: 3, crew: 1, guard: 1 },
    gun: { speed: 4.4, bounces: 1, most: 4, cooldown: 1.9, burst: 2, gap: 0.2, dart: false },
    aim: { turn: 2.1, every: 0.25, off: 0.14, lead: 0.5, walls: 0, bank: 0 }, mind: { range: 6, push: 0.8, dodge: 0.6, mineEvery: 8 },
  },
  fort: {
    name: 'Fort', color: '#4a5a4a', paint: '#56694f', speed: 0, turn: 0.35, mines: 0, size: 2, shield: Math.PI, wind: 0.9, boss: { hits: 5, crew: 2, guard: 1.2 },
    gun: { speed: 4.8, bounces: 1, most: 20, cooldown: 1.7, burst: 3, gap: 0.2, dart: false },
    aim: { turn: 1.6, every: 0.25, off: 0.05, lead: 0.4, walls: 0, bank: 0 }, mind: { range: 0, push: 0, dodge: 0, mineEvery: 0 },
  },
  general: {
    name: 'General', color: '#2f2f38', paint: '#3b3b48', speed: 1.3, turn: 1.7, mines: 0, size: 1.5, shield: Math.PI, wind: 1.2, boss: { hits: 5, crew: 2, guard: 2.2 },
    gun: { speed: 3.5, bounces: 1, most: 12, cooldown: 3.2, burst: 2, gap: 0.18, dart: false },
    aim: { turn: 0.22, every: 0.4, off: 1.2, lead: 0, walls: 0, bank: 0 }, mind: { range: 6, push: 0.8, dodge: 0.4, mineEvery: 0 },
  },
  flea: {
    name: 'Flea', color: '#e85d9a', paint: '#e0528f', speed: 3.1, turn: 9, mines: 0, size: 0.82,
    gun: { speed: 4.4, bounces: 0, most: 1, cooldown: 1.7, burst: 1, gap: 0, dart: false },
    aim: { turn: 3, every: 0.25, off: 0.2, lead: 0.2, walls: 0, bank: 0 }, mind: { range: 3, push: 1.3, dodge: 0.5, mineEvery: 0, steer: 0.2 },
  },
  kite: {
    name: 'Kite', color: '#f2f0e6', paint: '#e9e6d8', speed: 1.2, turn: 3, mines: 0, wind: 1.1,
    gun: { speed: 4.6, bounces: 1, most: 1, cooldown: 2.8, burst: 1, gap: 0, dart: false },
    aim: { turn: 1.8, every: 0.3, off: 0.14, lead: 0.3, walls: 0, bank: 0 }, mind: { range: 9, push: 0.6, dodge: 0.5, mineEvery: 0 },
  },
  toad: {
    name: 'Toad', color: '#6b7a3a', paint: '#5f7034', speed: 1.1, turn: 3, mines: 0, wind: 0.8,
    gun: { speed: 4.6, bounces: 0, most: 0, cooldown: 4.4, burst: 1, gap: 0, dart: false },
    aim: { turn: 1.8, every: 0.4, off: 0.1, lead: 0, walls: 0, bank: 0 }, mind: { range: 9, push: 0.5, dodge: 0.4, mineEvery: 0 },
  },
  mole: {
    name: 'Mole', color: '#f08a24', paint: '#d9701a', speed: 2.5, turn: 7, mines: 3,
    gun: { speed: 4.6, bounces: 0, most: 0, cooldown: 9, burst: 1, gap: 0, dart: false },
    aim: { turn: 2, every: 0.5, off: 0.1, lead: 0, walls: 0, bank: 0 }, mind: { range: 0, push: 1.4, dodge: 1, mineEvery: 2.4, steer: 0.12 },
  },
  cracker: {
    name: 'Cracker', color: '#d8261c', paint: '#c2221a', speed: 3, turn: 8, mines: 0, size: 0.86,
    gun: { speed: 4.6, bounces: 0, most: 0, cooldown: 9, burst: 1, gap: 0, dart: false },
    aim: { turn: 3, every: 0.5, off: 0.1, lead: 0, walls: 0, bank: 0 }, mind: { range: 0, push: 1.5, dodge: 1, mineEvery: 0, steer: 0.12 },
  },
} satisfies Record<string, Kind>;
export type KindId = keyof typeof KINDS;
export const KIND_IDS = Object.keys(KINDS) as KindId[];
/** The nine of the first campaign, from mild to nasty, which mixed missions choose from */
export const MIXED = KIND_IDS.slice(0, KIND_IDS.indexOf('stag') + 1);
/** Those that come after the last drawn mission, from mild to nasty */
export const LATE: readonly KindId[] = ['trio', 'rocketeer', 'mole', 'shield', 'prism', 'cracker', 'flea', 'toad', 'moth', 'kite', 'hornet', 'stag'];
/**
 * The guided missile of a kite, flown as bots do (rocket-bot.ts). recall: seconds for which it knows where it has seen somebody;
 * least: seconds of flight below which it is not fired, so that it can be seen, heard and shot down; wait: until the next one, shorter
 * the further the campaign is; look: steps between two thoughts about a launch.
 */
export const KITE = { recall: 5, least: 1.1, wait: 7, look: 18 } as const;
/**
 * The grenades of a toad, lob() in world.ts. It throws at a place where it, or one of its own, has seen somebody not longer than recall
 * seconds ago, at least `least` and at most `most` tiles away. time, far: seconds in the air, longer than those of a player, so that
 * whoever goes on driving is out of the ring. row: with `more` of WITS there are up to so many, each `apart` tiles further the way they drive.
 */
export const TOAD = { recall: 2.5, least: 3, most: 14, time: 1.15, far: 0.05, reach: 1.25, row: 3, apart: 1.9 } as const;
/**
 * The mines of a mole. ahead: tiles of the way that it leaves between a mine and the people, sooner: share of their way to a place in which it has to be there; lasts: seconds that such a
 * mine lies there. rush: tiles within which it drives right up to somebody it sees instead; drop: how close it comes; fuse: seconds
 * that one has to get away from that one, which ticks from the start; away: seconds for which it makes off after that.
 */
export const MOLE = { ahead: 3, sooner: 0.7, lasts: 14, rush: 6.5, drop: 2, fuse: 1.5, away: 1.8 } as const;
/**
 * A cracker. near: tiles to somebody at which it stops and lights its fuse, fuse: seconds from then on, enough to drive out of reach, the
 * radius of its blast. Whoever shoots it sets it off at once. hear: tiles at which its ticking begins to get faster.
 */
export const CRACKER = { near: 1.3, fuse: 0.75, reach: 1.5, hear: 9 } as const;
/**
 * How enemies work together, all of it times `team` of WITS. share: tiles that somebody counts as further away for each one who is after
 * them already; busy: seconds after which one that has lost sight does not keep anybody busy any more; round: share of those that go
 * around while somebody is kept busy; hold: seconds that one waits at a corner for the others, again: until it may do that again;
 * close: tiles within which others are worth waiting for; empty: seconds of loading that are worth going back for, cover: so many tiles at most,
 * back: how much it wants to.
 */
export const TEAM = { share: 3, busy: 0.6, round: [0.3, 0.75], hold: 2.2, again: 7, close: 9, empty: 0.6, cover: 3, back: 1.5 } as const;
/** What the bosses do, see bosses.ts. Times in seconds. */
export const BOSSES = {
  /** With every hit so much faster, quicker around and quicker with the gun. fan: from so many hits on shells side by side as well, spread over so many radians. broad: shells from each of its flanks, over so many radians. */
  giant: { faster: 0.12, around: 0.1, hurry: 0.3, fan: 1, shells: 4, spread: 1.2, broad: 2, wide: 0.6 },
  /** One that is down is back after this time if the other one still stands, with so many hits left. rage: how much quicker the other one is meanwhile */
  twin: { back: 7, hits: 1, rage: 1.4 },
  /** It lays a mine next to itself every so often, at most so many. A blast there opens its plates for a while. star: shells to all sides; salvos: so many of those by phase, each turned a little further */
  fort: { every: 3.2, most: 3, away: 2, open: 4, star: 9, salvos: [2, 3, 4] as readonly number[], turn: 0.22 },
  /** Calls so many escorts after the listed hits, one after the other from its list. open: seconds its shield is down after each attack; wait: seconds before its first attack. */
  general: { escorts: ['needle', 'hornet'] as readonly KindId[], calls: 1, after: [2, 4] as readonly number[], arrive: 1.5, mineEvery: 8, mines: 2, open: 2.8, wait: 5 },
};
/**
 * What a boss does beside its gun, by phase: the first, after a third and after two thirds of its hits. null: nothing yet.
 * What falls from above: every so many seconds (sky.every) a rocket for each of the people, and `more` beside them, or a row of them
 * that creeps from the boss to somebody (creep: how many); the rings are there `time` seconds before.
 * side: so many side guns fire at others whenever the main gun does. chase: seconds between guided missiles. throws: seconds between mines that it throws.
 */
export interface Phase { every: number; more?: number; creep?: number; side?: number; chase?: number; throws?: number }
export const SKY = { time: 1.7, apart: 0.16, reach: 1.15, stray: 2.6, step: 1.7, row: 0.2, first: 3.5, near: 1.6, mine: 1.5 } as const;
export const PHASES: Partial<Record<KindId, readonly [Phase | null, Phase | null, Phase | null]>> = {
  giant: [{ every: 7, side: 1 }, { every: 5, side: 2 }, { every: 3.6, more: 1, side: 3 }],
  twin: [{ every: 6 }, { every: 5, side: 1 }, { every: 4, more: 1, side: 1 }],
  fort: [{ every: 5, side: 1 }, { every: 4, more: 1, side: 2 }, { every: 3, creep: 5, side: 3 }],
  general: [{ every: 8, throws: 9 }, { every: 6, side: 1, throws: 7 }, { every: 4.5, more: 1, side: 2, chase: 7, throws: 6 }],
};
export const kindOf = (id: KindId): Kind => KINDS[id];

/**
 * What campaign enemies know and can do, by mission. sight: only sees shells and players along a free line;
 * react: seconds from a shell entering sight until it is noticed (null: never); dodge: share of shells it tries
 * to dodge, multiplied with the kind's own; speed and turret: shares of the kind's numbers; fire: how much quicker it is ready to
 * shoot again; more: shells on top that it may have on the table at once; search: seconds without seeing anybody until it goes looking;
 * weave: how much it drives across the line to whoever it sees; around: share of those that take another way than the shortest;
 * call: tiles within which others at their posts wake up as well when one sees somebody; out: seconds after which the last one has
 * left its post on its own, from PUSH.out down; first: about how many seconds the first shot at somebody new takes.
 * team: how well they work together, see TEAM, 0 to 1.
 * The rows are anchors: everything rises evenly from mission to mission between them, there is no level stretch. Those before mission
 * 1 are for easy, see DIFFICULTIES. Whatever came later is missing in runs saved before, they go on as they were.
 */
export interface Wits {
  from: number;
  sight: boolean;
  react: number | null;
  dodge: number;
  speed: number;
  turret: number;
  fire?: number; more?: number; search?: number; weave?: number; around?: number; call?: number; out?: number; first?: number; team?: number;
  /** How quick the bosses are, by difficulty. Missing in runs saved before: as on medium */
  boss?: number;
}
/** Seconds without seeing any player until an enemy goes looking, if WITS does not say so */
export const SEARCH = 12;
/** From here on (`out` of WITS, or less) enemies leave their posts on their own, look for the people and push. near: tiles within which others go along; heard, seen: seconds for which a shot and a sight are worth going to; stuck: so long in one place until it goes somewhere else, for roam seconds; front: tiles ahead on its way that the gun points to; quiet: for so long at the beginning nobody shoots */
export const PUSH = { out: 12, near: 4, heard: 6, seen: 4, stuck: 1, roam: 1.6, front: 4, quiet: 2 } as const;
export const WITS: readonly Wits[] = [
  { from: -18, sight: true, react: 1.4, dodge: 0, speed: 0.45, turret: 0.5, fire: 0.6, more: 0, search: 20, weave: 0, around: 0, call: 0, out: 60, first: 1.7, team: 0 },
  { from: 1, sight: true, react: 0.8, dodge: 0.1, speed: 0.62, turret: 0.7, fire: 0.85, more: 0, search: 12, weave: 0.1, around: 0, call: 0, out: 40, first: 1.2, team: 0 },
  { from: 6, sight: true, react: 0.6, dodge: 0.3, speed: 0.8, turret: 0.82, fire: 1, more: 0.2, search: 10, weave: 0.3, around: 0.1, call: 2, out: 12, first: 0.95, team: 0.15 },
  { from: 9, sight: true, react: 0.48, dodge: 0.45, speed: 0.92, turret: 0.92, fire: 1.15, more: 0.6, search: 7.5, weave: 0.5, around: 0.25, call: 3.5, out: 6, first: 0.85, team: 0.5 },
  { from: 14, sight: true, react: 0.35, dodge: 0.68, speed: 1.04, turret: 1.08, fire: 1.5, more: 1.4, search: 4.6, weave: 0.85, around: 0.42, call: 6, out: 1, first: 0.55, team: 0.85 },
  { from: 19, sight: true, react: 0.29, dodge: 0.8, speed: 1.1, turret: 1.14, fire: 1.8, more: 2.2, search: 3.2, weave: 1, around: 0.5, call: 7, out: 0.6, first: 0.4, team: 1 },
  { from: 26, sight: true, react: 0.22, dodge: 0.92, speed: 1.16, turret: 1.24, fire: 2.1, more: 3, search: 2.2, weave: 1.15, around: 0.55, call: 8.5, out: 0.5, first: 0.3, team: 1 },
  { from: 40, sight: true, react: 0.16, dodge: 1, speed: 1.3, turret: 1.5, fire: 2.8, more: 4.5, search: 1, weave: 1.4, around: 0.6, call: 14, out: 0.3, first: 0.2, team: 1 },
  { from: 64, sight: true, react: 0.15, dodge: 1, speed: 1.35, turret: 1.7, fire: 4.4, more: 8, search: 0.8, weave: 1.5, around: 0.65, call: 18, out: 0.3, first: 0.2, team: 1 },
  { from: 90, sight: true, react: 0.14, dodge: 1, speed: 1.37, turret: 1.8, fire: 6.4, more: 12, search: 0.7, weave: 1.5, around: 0.65, call: 18, out: 0.3, first: 0.2, team: 1 },
];
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const RISING = ['dodge', 'speed', 'turret', 'fire', 'more', 'search', 'weave', 'around', 'call', 'out', 'first', 'team'] as const;
/**
 * Several players are better than one: the enemies are so many missions ahead, by how many they are, all of that from mission `whole` on.
 * With tanks that are built up they cover each other better still: `late` on top, beginning after mission `from`, all of it at `by`.
 */
export const CROWD = { ahead: [0, 16, 32, 40], whole: 14, late: [0, 14, 28, 26], from: 19, by: 25 } as const;
/** How quick the boss of a mission is with its weapons, for one person, two, three and four of them: each of them gains something else from having company */
export const CREWED: Record<number, readonly [number, number, number, number]> = { 10: [0.2, 0.9, 1.3, 1.4], 20: [0.9, 0.9, 0.85, 0.85], 30: [1.3, 1.85, 1.4, 2.1], 40: [0.95, 0.85, 0.7, 2.4] };
export const witsFor = (mission: number, difficulty: Difficulty = 'medium', players = 1): Wits => {
  const many = Math.min(4, Math.max(1, players)) - 1;
  const at = mission + DIFFICULTIES[difficulty].ahead + DIFFICULTIES[difficulty].crowd * (CROWD.ahead[many]! * Math.min(1, (mission - 1) / (CROWD.whole - 1)) + CROWD.late[many]! * Math.min(1, Math.max(0, (mission - CROWD.from) / (CROWD.by - CROWD.from))));
  const i = WITS.reduce((last, row, k) => (at >= row.from ? k : last), 0), row = WITS[i]!, next = WITS[i + 1];
  const boss = DIFFICULTIES[difficulty].boss * (CREWED[mission]?.[Math.min(4, Math.max(1, players)) - 1] ?? 1);
  if (!next) return { ...row, boss };
  const t = Math.min(1, Math.max(0, (at - row.from) / (next.from - row.from)));
  const out = { ...row, boss, react: row.react === null || next.react === null ? null : lerp(row.react, next.react, t) };
  for (const key of RISING) out[key] = lerp(row[key]!, next[key]!, t);
  return out;
};

/** A battle of teams. After limit seconds the field closes in from every side by shrink tiles a second, so that every round ends. */
export const BATTLE = { wins: 3, card: 2, ready: 1.2, end: 2.6, limit: 60, shrink: 0.25 };

/**
 * Bots at the seats, held to what somebody at the screen can do. These numbers are the place to tune from real games.
 * react, spread: seconds until something new is noticed, plus or minus that share; also how late it sees the target turn.
 * busy: extra seconds for each thing that keeps the hands busy. clumsy: how far off the first move out of the way is (rad).
 * miss: share whose way it misjudges. aside, bounced: extra seconds for one from behind the aim, and after a bounce. skew: error in
 * judging where one goes (rad). parry: share of the shells coming at it that it tries to shoot down.
 * hand: how fast the turret is turned (rad/s). error: of a shot (rad), grown by moving and by hurry (times it).
 * every, lead: how often it takes aim, how much ahead. guess: seconds it gives the target to react, when it weighs a shot.
 * sure: share of the ways out a shot has to close. reserve: shells kept back for defence. bank: seconds without a shot before it
 * looks for one off a wall, 9 and more: never. rest: pause between shots on top of the reload.
 * steer: seconds between choices while dodging. plan: seconds it stays with a place it wants to be at. cover: how much it minds
 * being seen. team: how much it minds its own side. whim: chance in the choice of places. range, push: preferred way to the
 * target in tiles, and how much it wants that.
 */
export interface Profile {
  react: number; spread: number; miss: number; aside: number; bounced: number; skew: number; parry: number;
  hand: number; error: number; moving: number; hurry: number; every: number; lead: number; guess: number; sure: number; reserve: number; bank: number;
  busy: number; clumsy: number; rest: number; steer: number; plan: number; cover: number; team: number; whim: number; range: number; push: number; mineEvery: number;
  /** 1: stands still while it takes aim */
  halt: number;
  /** Only the yardstick of the tests has these */
  track?: number; sweep?: number; lapse?: number; wary?: number;
}
export const BOTS = {
  easy: { react: 0.45, spread: 0.3, miss: 0.6, aside: 0.25, bounced: 0.2, skew: 0.16, parry: 0.05, busy: 0.12, clumsy: 0.5, hand: 3.6, error: 0.085, moving: 0.8, hurry: 1, every: 0.4, lead: 0.3, guess: 0.6, sure: 0.2, reserve: 0, bank: 9, rest: 0.75, steer: 0.3, plan: 1.5, cover: 0.2, team: 0.3, whim: 1.5, range: 6, push: 0.7, mineEvery: 12, halt: 1 },
  normal: { react: 0.28, spread: 0.25, miss: 0.55, aside: 0.17, bounced: 0.13, skew: 0.09, parry: 0.25, busy: 0.4, clumsy: 0.4, hand: 5.8, error: 0.045, moving: 0.5, hurry: 0.7, every: 0.17, lead: 0.7, guess: 0.4, sure: 0.22, reserve: 1, bank: 0.5, rest: 0.02, steer: 0.18, plan: 1.6, cover: 0.4, team: 0.7, whim: 0.2, range: 5, push: 0.3, mineEvery: 9, halt: 0 },
  hard: { react: 0.23, spread: 0.2, miss: 0.45, aside: 0.12, bounced: 0.1, skew: 0.05, parry: 0.5, busy: 0.2, clumsy: 0.5, hand: 7, error: 0.018, moving: 0.35, hurry: 0.4, every: 0.08, lead: 0.8, guess: 0.3, sure: 0.18, reserve: 1, bank: 0, rest: 0, steer: 0.1, plan: 0.6, cover: 0.6, team: 1, whim: 0.4, range: 4.5, push: 0.3, mineEvery: 7, halt: 1 },
} satisfies Record<string, Profile>;
export type BotLevel = keyof typeof BOTS | 'person';
export const BOT_LEVELS = ['easy', 'normal', 'hard'] as const;
/**
 * A stand-in for somebody of average skill, a guess until real people have played. The tests drive it with the bot of old
 * (tests/old-bot.ts) as a yardstick, so its old numbers stay as they were.
 */
export const PERSON: Profile = { react: 0.3, spread: 0.3, track: 2, miss: 0.12, aside: 0.2, bounced: 0.15, skew: 0.1, busy: 0.1, clumsy: 0.4, hand: 6, error: 0.06, moving: 0.6, hurry: 0.8, every: 0.25, lead: 0.45, bank: 1.5, sweep: 0, rest: 0.4, steer: 0.2, lapse: 0.08, range: 6, push: 0.8, mineEvery: 10, wary: 1, halt: 0, parry: 0.5, guess: 0.4, sure: 0.3, reserve: 1, plan: 1.1, cover: 0.7, team: 0.7, whim: 0.8 };
export const profileOf = (level: BotLevel): Profile => (level === 'person' ? PERSON : BOTS[level]);

/** Best mission that was cleared, for the title */
export const SEALS = [{ id: 'tin', at: 4 }, { id: 'copper', at: 8 }, { id: 'brass', at: 14 }, { id: 'steel', at: 20 }] as const;
export type SealId = (typeof SEALS)[number]['id'];
export const sealFor = (best: number): SealId | null => SEALS.filter((s) => best >= s.at).pop()?.id ?? null;
