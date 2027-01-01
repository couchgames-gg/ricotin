/** Says what has happened between two frames, and to which things in the picture: whatever is there or gone because of it is no mistake */
import type { Happened } from 'couchgames-sdk/check';
import { MINE } from '../../core/content';
import { WAITING, WARNING, aimed, type Frame } from '../../core/frame';
import { stopsShell } from '../../core/map';
import { warning } from '../../look/plain';
import { foePart, partsOf, sightOf, stackAt } from './lens';

interface Place { id: string; x: number; y: number; /** Which way it flies */ angle?: number }
/** Tiles between an event and what it is about: a shell hits the edge of a tank, and the event is in its middle */
const NEAR = 0.75;
/** A boss is larger than the others */
const WIDE = 1.3;
/** Online a shell is shown where it will be when the server hears of what is pressed now: seconds and tiles ahead of the events */
const EARLY = 0.3, AHEAD = 2.5;

const flying = (f: Frame): Place[] => [
  ...f.shells.map(([id, x, y, angle, dart]) => ({ id: `${dart ? 'rocket' : 'shell'} ${id}`, x, y, angle })),
  ...(f.rockets ?? []).map(([id, x, y, angle]) => ({ id: `missile ${id}`, x, y, angle })),
];
const lobbed = (f: Frame): string[] => (f.lobs ?? []).map((o) => `${o[0]}`);
const both = (id: string): string[] => [`grenade ${id}`, `ring ${id}`, `riser ${id}`];
const lying = (f: Frame): Place[] => f.mines.map(([id, x, y]) => ({ id: `mine ${id}`, x, y }));
const only = (one: readonly Place[], other: readonly Place[]): Place[] => one.filter((a) => !other.some((b) => b.id === a.id));
/** Plates that a tank has behind the first one */
const spares = (f: Frame, id: number): number => f.spare?.filter((of) => of === id).length ?? 0;
/** Those that are close to a place, or have come from there on a straight way */
const around = (all: readonly Place[], x: number, y: number, far = NEAR): string[] => all.filter((p) => {
  const dx = p.x - x, dy = p.y - y, way = p.angle === undefined ? 0 : Math.max(0, Math.min(AHEAD, dx * Math.cos(p.angle) + dy * Math.sin(p.angle)));
  return Math.hypot(dx - way * Math.cos(p.angle ?? 0), dy - way * Math.sin(p.angle ?? 0)) < far;
}).map((p) => p.id);

/** From a shell to the walls that it can have come off: its radius, and a step on from there. SEAM: as much along the wall, past its end in the same step */
const WALL = 0.35, SEAM = 0.1, WAYS = [[WALL, 0], [-WALL, 0], [0, WALL], [0, -WALL]].flatMap(([x, y]) => [-SEAM, 0, SEAM].map((s) => [x! || s, y! || s] as const));
const tiles = (grid: string): number[] => Array.from(grid, Number);

export class Happens {
  private before: Frame | null = null;
  private ended: (Place & { at: number })[] = [];
  private blasts: { x: number; y: number; far: number; until: number }[] = [];

  /** time: seconds */
  next(f: Frame, time: number): Happened[] {
    const was = this.before, out: Happened[] = [], say = (name: string, of: string[]): void => { if (of.length) out.push({ name, of }); };
    this.before = f;
    if (!was || another(was, f)) { this.ended = []; this.blasts = []; return out; }
    const fired = only(flying(f), flying(was)), laid = only(lying(f), lying(was)), gone = only(lying(was), lying(f));
    this.ended = [...this.ended.filter((e) => time - e.at < EARLY), ...only(flying(was), flying(f)).map((p) => ({ ...p, at: time }))];
    this.blasts = this.blasts.filter((b) => b.until > time);
    for (const [name, x, y, id, size] of f.events) {
      const own = `${id}`;
      switch (name) {
        case 'shot': case 'dart': case 'rocket': say('is fired', around(fired, x, y)); say('recoils', [`barrel ${own}`]); break;
        case 'mine': say('is laid', around(laid, x, y)); break;
        case 'crumble': say('is blown away', [stackAt(x, y)]); break;
        case 'dead': say('is destroyed', partsOf(id)); say('hits', around(this.ended, x, y, WIDE)); say('shakes', ['picture']); break;
        case 'boom':
          say('hits', around(this.ended, x, y));
          say('goes off', around(gone, x, y));
          say('shakes', ['picture']);
          this.blasts.push({ x, y, far: (size ?? f.kit?.[id - 100]?.blast ?? MINE.blast) + NEAR, until: time + MINE.lasts + EARLY });
          break;
        case 'bounce':
          say('hits', around(this.ended, x, y));
          if (was.armoured?.includes(id) && !f.armoured?.includes(id)) say('loses its armour', [`armour ${own}`]);
          // The plates behind the first one go from the back
          for (let n = spares(f, id); n < spares(was, id); n++) say('loses its armour', [`armour ${own} plate ${n + 2}`]);
          break;
        case 'hurt': say('hits', around(this.ended, x, y, WIDE)); say('shakes', ['picture']); break;
        case 'puff': say('hits', around(this.ended, x, y)); break;
        default:
      }
    }
    // Paper falls with the salute at the end of the campaign, one piece after the other, from far above the table
    if (f.phase === 'finale' && f.events.some(([name]) => name === 'shot')) say('salutes', Array.from({ length: 240 }, (_, i) => `paper ${i}`));
    // The picture turns it in one step, and only a wall does that
    say('bounces', f.shells.filter(([id, x, y, angle]) => {
      const old = was.shells.find((s) => s[0] === id);
      return old && Math.abs(old[3] - angle) > 0.02 && WAYS.some(([dx, dy]) => stopsShell(tiles(f.grid), x + dx, y + dy));
    }).map(([id, , , , dart]) => `${dart ? 'rocket' : 'shell'} ${id}`));
    say('is lobbed', lobbed(f).filter((id) => !lobbed(was).includes(id)).flatMap(both));
    say('comes down', lobbed(was).filter((id) => !lobbed(f).includes(id)).flatMap(both));
    const aims = (of: Frame): string[] => aimed(of).map(([id,,,,, nth]) => sightOf(id, nth));
    say('aims a grenade', aims(f).filter((id) => !aims(was).includes(id)));
    say('lets go', aims(was).filter((id) => !aims(f).includes(id)));
    for (const b of this.blasts) say('is in a blast', around(this.ended, b.x, b.y, b.far));
    const hidden = (of: Frame): number[] => of.tanks.filter((t) => (t[6] & 1) === 1).map((t) => t[0]), now = hidden(f), then = hidden(was);
    say('hides', now.filter((id) => !then.includes(id)).flatMap(partsOf));
    say('shows itself', then.filter((id) => !now.includes(id)).flatMap(partsOf));
    const flag = (of: Frame, bit: number): number[] => of.tanks.filter((t) => t[6] & bit).map((t) => t[0]), differ = (a: number[], b: number[]): number[] => [...a.filter((id) => !b.includes(id)), ...b.filter((id) => !a.includes(id))];
    say('announces', differ(flag(f, WARNING), flag(was, WARNING)).flatMap((id) => [foePart('sign', id), foePart('line', id)]));
    say('waits or wakes up', differ(flag(f, WAITING), flag(was, WAITING)).map((id) => foePart('post', id)));
    say('has something in the air', differ(f.steering ?? [], was.steering ?? []).map((id) => foePart('top', id)));
    say('opens or closes', differ(f.armoured ?? [], was.armoured ?? []).map((id) => foePart('shield', id)));
    const boxes = (of: Frame): number[] => (of.boxes ?? []).map((b) => b[0]);
    say('drops or is fetched', differ(boxes(f), boxes(was)).map((id) => `box ${id}`));
    say('arrives', f.tanks.filter((t) => t[1] >= 0 && !was.tanks.some((o) => o[0] === t[0])).flatMap((t) => partsOf(t[0])));
    const shots = new Map(was.tanks.map((t) => [t[0], t[7]]));
    say('shoots or loads', f.tanks.filter((t) => t[7] !== shots.get(t[0])).flatMap((t) => partsOf(t[0])));
    const players = (of: Frame): number => of.tanks.filter((t) => t[1] < 0).length;
    if (players(f) < 2 && players(was) > 1) say('is alone', f.tanks.flatMap((t) => partsOf(t[0])));
    if ((warning(f) > 0) !== (warning(was) > 0)) say('closes in', ['warning', 'closed']);
    return out;
  }
}
/** Another table, or the same one set up again: nothing is where it was */
export const another = (was: Frame, f: Frame): boolean => f.mission !== was.mission || (f.phase === 'card' && was.phase !== 'card') || (f.phase === 'finale' && was.phase !== 'finale');
