/** What is needed to draw one moment. The page draws nothing else, whether the game runs in it or on a server. */
import { MINE, KIND_IDS } from './content';
import { foesLeft, type Phase, type Run } from './run';
import type { Event } from './world';

export type TankFrame = [id: number, /** Index into KIND_IDS, or -1 - seat for a player */ who: number, x: number, y: number, hull: number, horn: number, /** 1 hidden */ flags: number];
export type ShellFrame = [id: number, x: number, y: number, angle: number, dart: number];
export type MineFrame = [id: number, x: number, y: number, /** 1: about to go off */ flash: number];
export interface Frame {
  phase: Phase;
  t: number;
  mission: number;
  last: number;
  lives: number;
  foes: number;
  grid: string;
  tanks: TankFrame[];
  shells: ShellFrame[];
  mines: MineFrame[];
  events: Event[];
}

const r2 = (v: number): number => Math.round(v * 100) / 100;
/** Takes the events with it: every one of them is in exactly one frame */
export function takeFrame(r: Run): Frame {
  const events = r.events.map(([n, x, y, id]): Event => [n, r2(x), r2(y), id]);
  r.events = [];
  return {
    phase: r.phase, t: r2(r.t), mission: r.mission, last: r.last, lives: r.lives, foes: foesLeft(r), grid: r.world.grid.join(''), events,
    tanks: r.world.tanks.filter((t) => t.alive).map((t) => [t.id, t.kind ? KIND_IDS.indexOf(t.kind) : -1 - t.seat, r2(t.x), r2(t.y), r2(t.hull), r2(t.horn), t.kind === 'moth' && !t.shown ? 1 : 0]),
    shells: r.world.shells.map((s) => [s.id, r2(s.x), r2(s.y), r2(Math.atan2(s.vy, s.vx)), s.dart ? 1 : 0]),
    mines: r.world.mines.map((m) => [m.id, r2(m.x), r2(m.y), m.t < MINE.flash ? 1 : 0]),
  };
}
