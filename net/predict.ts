/**
 * The own tank at once: the state of the server, and on it the inputs that the server has not seen yet, run through the very
 * same stepWorld() of core. The world of the prediction has the walls, the own tank (and its guided missile) and the other
 * tanks as things to bump into. It has no shells, and nobody fires in it: shells, hits and deaths are the server's alone.
 */
import { KINDS, KIND_IDS, TICK, type Build, type Kind } from '../core/content';
import { stepWorld, tank, type Input, type World } from '../core/world';
import type { NewWay } from '../core/shield';
import type { Fast } from './snapshot';

export interface Predicted {
  x: number; y: number; hull: number; horn: number;
  rocket: { id: number; x: number; y: number; angle: number; left: number } | null;
}

/** The world as the last snapshot says it, seen by one seat. null: it has no tank. */
export function predictionOf(f: Fast, grid: string, seat: number, build: Build, shield?: NewWay): World | null {
  const own = f.tanks.find((t) => t[0] === 100 + seat);
  if (!own) return null;
  const others = f.tanks.filter((t) => t !== own).map((t) => {
    // A boss is larger, and the own tank stops there
    const { size }: Kind = KINDS[KIND_IDS[t[1]] ?? 'tack'];
    return { ...tank(t[0], -1, null, t[2], t[3], t[4]), ...(t[1] >= 0 && size && { size }) };
  });
  const me = { ...tank(100 + seat, seat, null, own[2], own[3], own[4]), horn: own[5], build };
  const rocket = f.rockets.find((r) => r[4] === seat);
  return {
    rng: 0, time: 0, nextId: 1, grid: Array.from(grid, Number), tanks: [me, ...others], shells: [], mines: [], blasts: [],
    // Not empty: the ways of the enemies are of no use here
    flow: [0], kills: [], events: [], ...(shield && { shield }),
    ...(rocket && { rockets: [{ id: rocket[0], owner: 100 + seat, x: rocket[1], y: rocket[2], angle: rocket[3], t: rocket[5] }] }),
  };
}

export function predictStep(w: World, seat: number, input: Input): void {
  const inputs: Input[] = [];
  // Buttons stay up: a shot, a mine or a launch is only real when the server says so
  inputs[seat] = { ...input, fire: false, mine: false };
  // The others stay where the server has them
  const rest = w.tanks.slice(1).map((t) => [t.x, t.y] as const);
  stepWorld(w, inputs);
  rest.forEach(([x, y], i) => { const t = w.tanks[i + 1]; if (t) { t.x = x; t.y = y; } });
  w.events = [];
  w.time = Math.min(w.time, TICK);
}

export function predicted(w: World): Predicted {
  const t = w.tanks[0]!, r = w.rockets?.[0];
  return { x: t.x, y: t.y, hull: t.hull, horn: t.horn, rocket: r ? { id: r.id, x: r.x, y: r.y, angle: r.angle, left: r.t } : null };
}
