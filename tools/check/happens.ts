/** Says what has happened between two frames, and to which things in the picture: whatever is there or gone because of it is no mistake */
import type { Happened } from 'couchgames-sdk/check';
import { MINE } from '../../core/content';
import type { Frame } from '../../core/frame';
import { stopsShell } from '../../core/map';
import { warning } from '../../look/plain';
import { partsOf, stackAt } from './lens';

interface Place { id: string; x: number; y: number; /** Which way it flies */ angle?: number }
/** Tiles between an event and what it is about: a shell hits the edge of a tank, and the event is in its middle */
const NEAR = 0.75;
/** Online a shell is shown where it will be when the server hears of what is pressed now: seconds and tiles ahead of the events */
const EARLY = 0.3, AHEAD = 2.5;

const flying = (f: Frame): Place[] => [
  ...f.shells.map(([id, x, y, angle, dart]) => ({ id: `${dart ? 'rocket' : 'shell'} ${id}`, x, y, angle })),
  ...(f.rockets ?? []).map(([id, x, y, angle]) => ({ id: `missile ${id}`, x, y, angle })),
];
const lying = (f: Frame): Place[] => f.mines.map(([id, x, y]) => ({ id: `mine ${id}`, x, y }));
const only = (one: readonly Place[], other: readonly Place[]): Place[] => one.filter((a) => !other.some((b) => b.id === a.id));
/** Those that are close to a place, or have come from there on a straight way */
const around = (all: readonly Place[], x: number, y: number, far = NEAR): string[] => all.filter((p) => {
  const dx = p.x - x, dy = p.y - y, way = p.angle === undefined ? 0 : Math.max(0, Math.min(AHEAD, dx * Math.cos(p.angle) + dy * Math.sin(p.angle)));
  return Math.hypot(dx - way * Math.cos(p.angle ?? 0), dy - way * Math.sin(p.angle ?? 0)) < far;
}).map((p) => p.id);

/** From a shell to the walls that it can have come off: its radius, and a step on from there */
const WALL = 0.35, WAYS = [[WALL, 0], [-WALL, 0], [0, WALL], [0, -WALL]] as const;
const tiles = (grid: string): number[] => Array.from(grid, Number);
/** So often to and fro within so many seconds is no driving any more */
const OFTEN = 3, SOON = 1 / 3;
/** How a tank has moved between the last two frames, and when that was the other way round than before */
interface Moves { x: number; y: number; hull: number; dx: number; dy: number; turn: number; back: number[]; round: number[] }

export class Happens {
  private before: Frame | null = null;
  private ended: (Place & { at: number })[] = [];
  private blasts: { x: number; y: number; far: number; until: number }[] = [];
  private moves = new Map<number, Moves>();

  /** time: seconds */
  next(f: Frame, time: number): Happened[] {
    const was = this.before, out: Happened[] = [], say = (name: string, of: string[]): void => { if (of.length) out.push({ name, of }); };
    this.before = f;
    if (!was || another(was, f)) { this.ended = []; this.blasts = []; this.moves.clear(); return out; }
    const fired = only(flying(f), flying(was)), laid = only(lying(f), lying(was)), gone = only(lying(was), lying(f));
    this.ended = [...this.ended.filter((e) => time - e.at < EARLY), ...only(flying(was), flying(f)).map((p) => ({ ...p, at: time }))];
    this.blasts = this.blasts.filter((b) => b.until > time);
    for (const [name, x, y, id, size] of f.events) {
      const own = `${id}`;
      switch (name) {
        case 'shot': case 'dart': case 'rocket': say('is fired', around(fired, x, y)); break;
        case 'mine': say('is laid', around(laid, x, y)); break;
        case 'crumble': say('is blown away', [stackAt(x, y)]); break;
        case 'dead': say('is destroyed', partsOf(id)); say('hits', around(this.ended, x, y)); say('shakes', ['picture']); break;
        case 'boom':
          say('hits', around(this.ended, x, y));
          say('goes off', around(gone, x, y));
          say('shakes', ['picture']);
          this.blasts.push({ x, y, far: (size ?? f.kit?.[id - 100]?.blast ?? MINE.blast) + NEAR, until: time + MINE.lasts + EARLY });
          break;
        case 'bounce':
          say('hits', around(this.ended, x, y));
          if (was.armoured?.includes(id) && !f.armoured?.includes(id)) say('loses its armour', [`armour ${own}`]);
          break;
        case 'puff': say('hits', around(this.ended, x, y)); break;
        default:
      }
    }
    // The picture turns it in one step, and only a wall does that
    say('bounces', f.shells.filter(([id, x, y, angle]) => {
      const old = was.shells.find((s) => s[0] === id);
      return old && Math.abs(old[3] - angle) > 0.02 && WAYS.some(([dx, dy]) => stopsShell(tiles(f.grid), x + dx, y + dy));
    }).map(([id, , , , dart]) => `${dart ? 'rocket' : 'shell'} ${id}`));
    for (const b of this.blasts) say('is in a blast', around(this.ended, b.x, b.y, b.far));
    const hidden = (of: Frame): number[] => of.tanks.filter((t) => t[6] === 1).map((t) => t[0]), now = hidden(f), then = hidden(was);
    say('hides', now.filter((id) => !then.includes(id)).flatMap(partsOf));
    say('shows itself', then.filter((id) => !now.includes(id)).flatMap(partsOf));
    const shots = new Map(was.tanks.map((t) => [t[0], t[7]]));
    say('shoots or loads', f.tanks.filter((t) => t[7] !== shots.get(t[0])).flatMap((t) => partsOf(t[0])));
    const players = (of: Frame): number => of.tanks.filter((t) => t[1] < 0).length;
    if (players(f) < 2 && players(was) > 1) say('is alone', f.tanks.flatMap((t) => partsOf(t[0])));
    if ((warning(f) > 0) !== (warning(was) > 0)) say('closes in', ['warning', 'closed']);
    if (f.phase !== 'play' && was.phase === 'play') say('is decided', ['warning', 'closed']);
    this.drives(f, time, say);
    return out;
  }

  /** A tank that goes to and fro or turns left and right in every step */
  private drives(f: Frame, time: number, say: (name: string, of: string[]) => void): void {
    for (const [id, , x, y, hull] of f.tanks) {
      const m = this.moves.get(id);
      if (!m) { this.moves.set(id, { x, y, hull, dx: 0, dy: 0, turn: 0, back: [], round: [] }); continue; }
      const dx = x - m.x, dy = y - m.y, turn = Math.atan2(Math.sin(hull - m.hull), Math.cos(hull - m.hull));
      if (Math.hypot(dx, dy) > 0.01) { if (dx * m.dx + dy * m.dy < 0) m.back.push(time); m.dx = dx; m.dy = dy; }
      if (Math.abs(turn) > 0.02) { if (turn * m.turn < 0) m.round.push(time); m.turn = turn; }
      m.back = m.back.filter((t) => time - t < SOON); m.round = m.round.filter((t) => time - t < SOON);
      if (m.back.length >= OFTEN) say('dithers', partsOf(id));
      if (m.round.length >= OFTEN) say('wavers', partsOf(id));
      Object.assign(m, { x, y, hull });
    }
  }
}
/** Another table, or the same one set up again: nothing is where it was */
export const another = (was: Frame, f: Frame): boolean => f.mission !== was.mission || (f.phase === 'card' && was.phase !== 'card');
