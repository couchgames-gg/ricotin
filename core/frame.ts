/** What is needed to draw one moment. The page draws nothing else, whether the game runs in it or on a server. */
import { ARENAS } from './arenas';
import { closed, type Battle } from './battle';
import { AT_ONCE, BATTLE, BUILD, CRACKER, ENDLESS, KIND_IDS, MINE, PLAYER, kindOf, waitOf, LAUNCHER, type Build, type Difficulty, type KindId, type RewardId, type UpgradeId, type ChoiceId, type Parts } from './content';
import { honours, isShown, type Honour } from './finale';
import type { Crew, TeamId } from './roster';
import { difficultyOf, foesLeft, pickTimeOf, type Phase, type Run } from './run';
import { platesFor, type NewWay } from './shield';
import { buildAt, type Picking } from './upgrades';
import { beside, buildOf, flying, laid, landing, reachOfLauncher, rocketOf, sideOf, NOBODY, type Event, type Input, type Mine, type Tank, type World } from './world';

/** Only its way is seen; stands still (at its post, or a twin that is down); an attack is about to come */
export const HIDDEN = 1, WAITING = 2, WARNING = 4;
export type TankFrame = [id: number, /** Index into KIND_IDS, or -1 - seat for a player */ who: number, x: number, y: number, hull: number, horn: number, /** HIDDEN, WAITING and WARNING, added up */ flags: number, /** Players only: shells left in the magazine */ shots?: number, /** Players only: mines left to lay; with a rocket 1 if it is ready, else 0 */ mines?: number];
/** left: seconds of flight. The mouse aims from here while the seat steers. */
export type RocketFrame = [id: number, x: number, y: number, angle: number, /** -1: of an enemy */ seat: number, left: number];
/** dart 1: a fast dart of an enemy, which a shell stops. 2: a rocket that flies straight, of an enemy or of a player, which nothing stops */
export type ShellFrame = [id: number, x: number, y: number, angle: number, dart: number];
/**
 * A grenade in the air. x, y: where it comes down, there is its ring; fx, fy: where it was fired; left, of: seconds until it comes down,
 * and of how many; reach: of its blast, the size of the ring; owner: id of the tank, 100 + seat for a player, -1 for nobody's;
 * above: 1 if it falls from the sky.
 */
export type LobFrame = [id: number, x: number, y: number, fx: number, fy: number, left: number, of: number, reach: number, owner: number, above: number];
/** A tank that holds the button of its launcher. x, y: where the grenade would come down now, reach: of its blast; held: seconds so far */
export type AimFrame = [tank: number, x: number, y: number, reach: number, held: number];
export type MineFrame = [id: number, x: number, y: number, /** 1: about to go off, 2: one of the map, it lies there until something sets it off */ flash: number];
export interface Frame {
  phase: Phase;
  t: number;
  mission: number;
  last: number;
  /** ENDLESS (-1): there is no end of them */
  lives: number;
  foes: number;
  grid: string;
  tanks: TankFrame[];
  shells: ShellFrame[];
  mines: MineFrame[];
  events: Event[];
  /** By seat. In the campaign team is null and nobody is a bot. */
  crew?: Crew[];
  /** By seat: how much the magazine holds, how many mines and how far they reach */
  kit?: Kit[];
  /**
   * By seat: how far the second weapon has loaded, 0 to 1 in hundredths. 1 is ready, a guided missile in flight is 0.
   * null for who has mines or no tank. Left out if that is everybody, and by frames from before there was such a field.
   */
  loaded?: (number | null)[];
  /** Ids of the tanks whose armour has not been used up, and of enemies whose shield holds */
  armoured?: number[];
  /** Campaign only: whose shield holds more than one further hit, its id once for each of them. Left out if there is nobody. */
  spare?: number[];
  /** Another way to have the shield, for everybody at a seat, see shield.ts. Left out if it is as ever. */
  shield?: NewWay;
  /** Only in a battle */
  battle?: BattleFrame;
  rockets?: RocketFrame[];
  /** Left out if there is none */
  lobs?: LobFrame[];
  /** Who aims a grenade right now, left out if nobody does */
  aiming?: AimFrame[];
  /** Ids of the tanks that stand still because they steer a rocket */
  steering?: number[];
  /**
   * By seat: where a person wants a turret that turns slowly to point, so that it can be marked while the turret is on its way.
   * null for everybody else. Left out if nobody has such a turret.
   */
  wanted?: (number | null)[];
  /** Campaign only: what supply tanks have dropped */
  boxes?: BoxFrame[];
  /** Campaign only: the bosses of this mission that are still there */
  bosses?: BossFrame[];
  /** Only while phase is pick */
  pick?: PickFrame;
  /** After the last drawn mission, once the lap is over: what everybody has done */
  honours?: Honour[];
  /** Campaign only */
  difficulty?: Difficulty;
  /** Campaign, hardcore: seats that are out for the rest of the run */
  out?: number[];
}
/** By seat. A seat with left 0 has nothing (more) to choose; taken is what it has chosen this time. time: seconds until the rest is given out */
export interface PickFrame { offers: ChoiceId[][]; left: number[]; taken: ChoiceId[][]; time: number }
export type BoxFrame = [id: number, x: number, y: number];
/** back: seconds until a twin that is down gets up again; open: the plates of the fortress are open */
export interface BossFrame { kind: KindId; hits: number; most: number; back?: number; open?: boolean }
/** mines: 1 with a rocket */
export interface Kit { shots: number; mines: number; blast: number; second?: Build['second']; /** Seconds a rocket takes to load, left out with mines */ wait?: number;
  /** Campaign only: how far the tank is built, and how much further than usual its shield reaches, left out if it does not */
  parts?: Parts; wide?: number }
/**
 * A battle uses the phases of the campaign: card (the new map), ready, play, clear (the round has a winner),
 * down (nobody has won it), won (the match is over). mission is the round, last the wins needed, lives 0,
 * foes the teams still standing.
 */
export interface BattleFrame {
  teams: { team: TeamId; wins: number; /** Tanks still on the field */ up: number }[];
  round: number;
  need: number;
  friendly: boolean;
  /** Name of the map */
  map: string;
  reward: RewardId;
  /** What a team has on top for this round only */
  loan: { team: TeamId; id: UpgradeId } | null;
  /** Who has won this round, null while it runs and after a draw */
  taker: TeamId | null;
  /** Who has won the match */
  winner: TeamId | null;
  /** Seconds until the field starts to close, 0 once it does */
  left: number;
  /** Tiles the field has closed in from every side: a tank outside of what is left is destroyed */
  close: number;
}

/** How close a cracker is to going off, 0 to 1: the closer somebody of the people is, the faster it glows and ticks. 1: its fuse burns. */
export function burning(f: Frame, t: TankFrame): number {
  if (t[6] & WARNING) return 1;
  if (t[6] & WAITING) return 0;
  let near = Infinity;
  for (const o of f.tanks) if (o[1] < 0) near = Math.min(near, Math.hypot(o[2] - t[2], o[3] - t[3]));
  return Math.max(0, Math.min(0.95, 1 - (near - CRACKER.near) / (CRACKER.hear - CRACKER.near)));
}
/** Seconds from one tick of a cracker to the next */
export const tickOf = (burns: number): number => 0.75 * (1 - burns) ** 1.3 + 0.07;

export const kitOf = (f: Frame, seat: number): Kit => f.kit?.[seat] ?? { shots: PLAYER.most, mines: PLAYER.mines, blast: MINE.blast, second: 'mine' };

/** All rings that are aimed: whoever throws three has one for each. nth: which of them, the one in the middle is 0. */
export const aimed = (f: Frame): [...AimFrame, nth: number][] => (f.aiming ?? []).flatMap((a): [...AimFrame, nth: number][] => {
  const { parts } = kitOf(f, a[0] - 100), tank = f.tanks.find((t) => t[0] === a[0]), apart = parts?.way === 'grenades' ? LAUNCHER[parts.second - 1]?.apart : undefined;
  if (!apart || !tank) return [[...a, 0]];
  return [[...a, 0], ...beside({ x: tank[2], y: tank[3] }, { x: a[1], y: a[2] }, apart).map((o, i): [...AimFrame, nth: number] => [a[0], o.x, o.y, a[3], a[4], i + 1])];
});

/** Seconds a place in the magazine takes to flash when it is used or filled */
export const MAGAZINE_FADE = 0.15;
/** A frame that does not say shows everything full. With a build of its own the size is in kitOf(frame, -1 - who). */
export const shotsLeft = (t: TankFrame): number => t[7] ?? PLAYER.most;
export const minesLeft = (t: TankFrame): number => t[8] ?? PLAYER.mines;

/** How far the rocket of a seat has loaded, null with mines or without a tank. A frame that does not say knows ready or not. */
export function loadedOf(f: Frame, seat: number): number | null {
  if ((kitOf(f, seat).second ?? 'mine') === 'mine') return null;
  const tank = f.tanks.find((t) => t[1] === -1 - seat);
  return tank ? f.loaded?.[seat] ?? minesLeft(tank) : null;
}

const r2 = (v: number): number => Math.round(v * 100) / 100;
/** As fine as it travels, see Writer.fine in net/wire.ts */
const fine = (v: number): number => Math.round(v * 2000) / 2000;
/** Seconds of a flight: rounded to hundredths a grenade would tremble on its way */
const r4 = (v: number): number => Math.round(v * 10000) / 10000;
/** See Frame.loaded */
function loaded(w: World, seats: number): { loaded?: (number | null)[] } {
  const list = Array.from({ length: seats }, (_, i) => {
    const t = w.tanks.find((x) => x.seat === i && x.alive);
    if (!t || buildOf(t).second === 'mine') return null;
    if (rocketOf(w, t.id)) return 0;
    if (!t.rocketIn) return 1;
    // Rounded down: it is only 1 once it is ready
    return Math.max(0, Math.min(0.99, Math.floor((1 - t.rocketIn / waitOf(buildOf(t))) * 100) / 100));
  });
  return list.some((x) => x !== null) ? { loaded: list } : {};
}
function tankFrame(w: World, t: Tank): TankFrame {
  const out: TankFrame = [t.id, t.kind ? KIND_IDS.indexOf(t.kind) : -1 - t.seat, r2(t.x), r2(t.y), r2(t.hull), r2(t.horn), (t.kind === 'moth' && !t.shown ? HIDDEN : 0) | (t.post || t.arrives || t.down ? WAITING : 0) | (t.wind ? WARNING : 0)];
  if (t.kind) return out;
  const b = buildOf(t), second = b.second === 'mine' ? Math.max(0, b.mines - laid(w, t.id)) : Number(!t.rocketIn && !rocketOf(w, t.id));
  out.push(Math.max(0, b.magazine - flying(w, t.id)), second);
  return out;
}

const kit = (b: Build = BUILD, way?: NewWay): Kit => ({ shots: b.magazine, mines: b.second === 'mine' ? b.mines : 1, blast: b.mineRadius, second: b.second, ...(b.second !== 'mine' && { wait: waitOf(b) }), ...(b.parts && { parts: { ...b.parts } }), ...(platesFor(b, way).wide > 1 && { wide: platesFor(b, way).wide }) });
const picking = (p: Picking, time: number): PickFrame => ({ offers: p.offers.map((o) => o.slice()), left: p.left.slice(), taken: p.taken.map((o) => o.slice()), time: r2(Math.max(0, time)) });

/** See Frame.wanted */
function wanted(w: World, seats: readonly { input: Input }[], bot: (seat: number) => boolean): { wanted?: (number | null)[] } {
  const list = seats.map((s, i) => {
    const t = w.tanks.find((x) => x.seat === i && x.alive);
    // Whoever steers a rocket aims that, not the turret
    if (!t || bot(i) || buildOf(t).turret >= AT_ONCE || rocketOf(w, t.id)) return undefined;
    return s.input.aim === null ? null : r2(s.input.aim);
  });
  return list.some((a) => a !== undefined) ? { wanted: list.map((a) => a ?? null) } : {};
}

const shielded = (t: Tank): boolean => !!t.kind && !!kindOf(t.kind).shield && !t.open;
const mineLook = (m: Mine): number => {
  if (m.t < MINE.flash) return 1;
  return m.owner === NOBODY ? 2 : 0;
};
function bossesOf(r: Run): { bosses?: BossFrame[] } {
  const players = r.world.tanks.filter((t) => t.seat >= 0).length;
  const all = r.world.tanks.flatMap((t): BossFrame[] => {
    const boss = t.alive && t.kind ? kindOf(t.kind).boss : undefined;
    if (!boss) return [];
    const most = Math.max(t.hits ?? 0, boss.hits + boss.crew * Math.max(0, players - 1));
    return [{ kind: t.kind!, hits: t.hits ?? 0, most, ...(t.down && { back: Math.ceil(t.down) }), ...(t.open && { open: true }) }];
  });
  return all.length ? { bosses: all } : {};
}

const aiming = (up: readonly Tank[]): { aiming?: AimFrame[] } => {
  const all = up.filter((t) => t.hold !== undefined).map((t): AimFrame => { const { x, y } = landing(t); return [t.id, r2(x), r2(y), r2(reachOfLauncher(t)), r4(t.hold!)]; });
  return all.length ? { aiming: all } : {};
};

const spare = (up: readonly Tank[]): { spare?: number[] } => {
  const all = up.flatMap((t) => (t.armoured && t.spare ? new Array<number>(t.spare).fill(t.id) : []));
  return all.length ? { spare: all } : {};
};

/** What a run and a battle have alike. Takes the events with it: every one of them is in exactly one frame. */
function field(game: { world: World; events: Event[] }) {
  const w = game.world, events = game.events.map(([n, x, y, id, size]): Event => (size ? [n, r2(x), r2(y), id, size] : [n, r2(x), r2(y), id]));
  game.events = [];
  const up = w.tanks.filter((t) => t.alive);
  return {
    grid: w.grid.join(''), events,
    tanks: up.map((t) => tankFrame(w, t)),
    armoured: up.filter((t) => t.armoured || shielded(t)).map((t) => t.id), ...spare(up), ...(w.shield && { shield: w.shield }),
    // Finer than the rest: online they are carried on from here, and a hundredth decides which side of a corner they hit
    shells: w.shells.map((s): ShellFrame => [s.id, fine(s.x), fine(s.y), r4(Math.atan2(s.vy, s.vx)), s.rocket ? 2 : s.dart ? 1 : 0]),
    mines: w.mines.map((m): MineFrame => [m.id, r2(m.x), r2(m.y), mineLook(m)]),
    rockets: (w.rockets ?? []).map((o): RocketFrame => [o.id, r2(o.x), r2(o.y), r2(o.angle), w.tanks.find((t) => t.id === o.owner)!.seat, r2(o.t)]),
    steering: (w.rockets ?? []).map((o) => o.owner),
    ...(w.lobs?.length && { lobs: w.lobs.map((o): LobFrame => [o.id, r2(o.x), r2(o.y), r2(o.fx), r2(o.fy), r4(o.t), r4(o.of), r2(o.reach), o.owner, o.above ? 1 : 0]) }),
    ...aiming(up),
  };
}

export function takeFrame(r: Run): Frame {
  const { boxes } = r.world;
  return {
    ...(boxes?.length && { boxes: boxes.map((b): BoxFrame => [b.id, r2(b.x), r2(b.y)]) }), ...bossesOf(r),
    phase: r.phase, t: r2(r.t), mission: r.mission, last: r.last, lives: difficultyOf(r).endless ? ENDLESS : r.lives, foes: foesLeft(r), ...field(r),
    ...wanted(r.world, r.seats, () => false), ...loaded(r.world, r.seats.length),
    difficulty: r.difficulty ?? 'medium', out: r.seats.flatMap((s, i) => (s.out ? [i] : [])),
    ...(r.phase === 'pick' && r.pick && { pick: picking(r.pick, pickTimeOf(r) - r.t) }),
    crew: r.seats.map((_, i): Crew => ({ tank: r.tanks?.[i] ?? 'sherman', team: null, bot: false, ...(r.coats?.[i] && { coat: r.coats[i]! }) })),
    ...(r.phase === 'finale' && isShown(r.t) && { honours: honours(r) }),
    // The tank on the table counts: a run saved before may have another one than it would begin with today. While choosing, what has just been chosen.
    kit: r.seats.map((_, i) => kit((r.phase === 'pick' ? undefined : r.world.tanks.find((t) => t.seat === i)?.build) ?? buildAt(r, i), r.shield)),
  };
}

export function takeBattleFrame(b: Battle): Frame {
  const up = (side: number): number => b.world.tanks.filter((t) => t.alive && sideOf(t) === side).length;
  const close = closed(b);
  return {
    phase: b.phase, t: r2(b.t), mission: b.round, last: b.need, lives: 0, foes: b.teams.filter((_, i) => up(i)).length, ...field(b),
    crew: b.seats.map((s) => ({ ...s.crew })),
    ...wanted(b.world, b.seats, (i) => b.seats[i]!.crew.bot), ...loaded(b.world, b.seats.length),
    // While choosing, what has just been chosen counts
    kit: b.seats.map((s, i) => kit(b.phase === 'pick' ? s.build : buildOf(b.world.tanks[i]!))),
    ...(b.phase === 'pick' && b.pick && { pick: picking(b.pick, b.pickTime - b.t) }),
    battle: {
      teams: b.teams.map((team, i) => ({ team, wins: b.wins[i]!, up: up(i) })),
      round: b.round, need: b.need, friendly: b.friendly, map: ARENAS[b.map]!.name, reward: b.reward, loan: b.loan ? { ...b.loan } : null, taker: b.taker, winner: b.winner,
      left: r2(Math.max(0, -close / BATTLE.shrink)), close: r2(Math.max(0, close)),
    },
  };
}
