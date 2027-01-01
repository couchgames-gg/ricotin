/**
 * Turns snapshots that arrive 20 times a second, not quite evenly, into a smooth picture.
 *
 * Fairness with 50 to 100 ms of delay, when one hit destroys a tank. The server alone decides hits and deaths, on where
 * everything is at its own time; it does not turn the clock back for anybody (that would kill people behind cover). So the
 * page shows what the server will test the own tank against: the own tank is predicted, and shells and rockets, whose way
 * is certain, are carried on by the same delay, grenades in the air too. What it looks like it will hit, it hits. Other tanks cannot be guessed,
 * they are shown a moment in the past, smoothly. So a shot at a moving tank has to lead it a little more than on one screen,
 * the same for everybody who plays online. Whether a tank or shell is there at all, and every event, comes from the newest
 * snapshot right away. Simple on purpose.
 */
import { ROCKET, SHELL, TICK } from '../core/content';
import { fly, stopsShell, type Grid } from '../core/map';
import type { AimFrame, Frame, TankFrame } from '../core/frame';
import { angleDiff, piecesOf, rush } from '../core/world';
import type { Fast } from './snapshot';

/** Seconds the others are behind, without jitter: one and a half snapshots */
const BEHIND = 0.075;
/** Nothing is carried further than this */
const AHEAD = 0.35;
/** A tank cannot drive so far between two snapshots: it has been put somewhere else */
const JUMP = 1.5;

export interface View { tanks: TankFrame[]; shells: Frame['shells']; mines: Frame['mines']; rockets: NonNullable<Frame['rockets']>; lobs: NonNullable<Frame['lobs']>; aiming: AimFrame[] }

export class Playback {
  private buffer: Fast[] = [];
  private arrived = 0;
  private late = 0;
  /** Server time that the others are shown at, in seconds */
  private shown = 0;
  private last = 0;
  /** What flew in the last picture, and how far it had been carried */
  private seen: Pick<View, 'shells' | 'rockets' | 'lobs'> = { shells: [], rockets: [], lobs: [] };
  private ahead = 0;
  /** What time it is on the server, in seconds. By a clock of its own: how far the others are in the past changes with the line, where a shell is does not. */
  private there = 0;

  get newest(): Fast | undefined { return this.buffer[this.buffer.length - 1]; }
  get delay(): number { return BEHIND + this.late; }

  clear(): void { this.late = 0; this.restart(); }
  private restart(): void { this.buffer = []; this.seen = { shells: [], rockets: [], lobs: [] }; this.ahead = 0; }

  /** now: seconds */
  push(s: Fast, now: number): void {
    const before = this.newest;
    if (before && (s.epoch !== before.epoch || s.tick < before.tick || s.tick - before.tick > 60)) this.restart();
    // How irregular do they come? The shakier the line, the further in the past.
    else if (before) this.late = Math.max(this.late * 0.98, Math.min(0.2, now - this.arrived - (s.tick - before.tick) * TICK));
    if (!this.buffer.length) { this.shown = s.tick * TICK - this.delay; this.there = s.tick * TICK; this.last = now; }
    this.arrived = now;
    this.buffer.push(s);
    if (this.buffer.length > 30) this.buffer.shift();
  }

  /** lead: seconds until what is pressed now counts on the server, below 0 if nothing moves (pause, or the round is decided). instant: this page computes. */
  view(now: number, lead: number, grid: Grid, instant = false): View | null {
    const newest = this.newest;
    if (!newest) return null;
    if (instant) {
      this.shown = this.there = newest.tick * TICK;
      this.last = now;
      const tanks = newest.tanks.map((t) => t.slice() as TankFrame);
      this.seen = { shells: newest.shells, rockets: newest.rockets, lobs: newest.lobs };
      return { tanks, mines: newest.mines, shells: newest.shells, rockets: newest.rockets, lobs: newest.lobs, aiming: newest.aiming };
    }
    // Follows the server's clock gently, jumps only when far off
    const clock = newest.tick * TICK + (now - this.arrived), dt = Math.max(0, now - this.last);
    const follow = (time: number, target: number): number => { const off = target - time - dt; return time + dt + (Math.abs(off) > 0.3 ? off : off * Math.min(1, dt * 4)); };
    this.last = now;
    this.shown = follow(this.shown, clock - this.delay);
    this.there = follow(this.there, clock);
    const at = Math.min(this.shown, newest.tick * TICK);
    while (this.buffer.length > 2 && this.buffer[1]!.tick * TICK <= at) this.buffer.shift();
    const a = this.buffer[0]!, b = this.buffer[1] ?? a, span = (b.tick - a.tick) * TICK;
    const f = span ? Math.min(1, Math.max(0, (at - a.tick * TICK) / span)) : 0;
    const tanks = newest.tanks.map((t): TankFrame => {
      const from = a.tanks.find((x) => x[0] === t[0]), to = b.tanks.find((x) => x[0] === t[0]);
      if (!from || !to || Math.hypot(to[2] - from[2], to[3] - from[3]) > JUMP) return t.slice() as TankFrame;
      const out = t.slice() as TankFrame;
      out[2] = from[2] + (to[2] - from[2]) * f;
      out[3] = from[3] + (to[3] - from[3]) * f;
      out[4] = from[4] + angleDiff(to[4], from[4]) * f;
      out[5] = from[5] + angleDiff(to[5], from[5]) * f;
      return out;
    });
    if (lead >= 0) this.ahead = Math.min(AHEAD, Math.max(0, this.there + lead - newest.tick * TICK));
    let shells = carried(newest, this.ahead, grid), rockets = flown(newest, this.ahead, grid), lobs = fallen(newest, this.ahead);
    // They stay where they were seen last. The server has them a little further back, and would pull them there.
    if (lead < 0) {
      shells = shells.map((s) => this.seen.shells.find((x) => x[0] === s[0]) ?? s);
      rockets = rockets.map((r) => this.seen.rockets.find((x) => x[0] === r[0]) ?? r);
      lobs = lobs.map((o) => this.seen.lobs.find((x) => x[0] === o[0]) ?? o);
    }
    this.seen = { shells, rockets, lobs };
    // The rings of others run with their tanks
    const aiming = newest.aiming.map((o): AimFrame => {
      const from = a.aiming.find((x) => x[0] === o[0]), to = b.aiming.find((x) => x[0] === o[0]) ?? o;
      return from && from[4] <= to[4] ? [o[0], from[1] + (to[1] - from[1]) * f, from[2] + (to[2] - from[2]) * f, o[3], from[4] + (to[4] - from[4]) * f] : to;
    });
    return { tanks, mines: newest.mines, shells, rockets, lobs, aiming };
  }
}

/**
 * Shells a moment further on, with their bounces, by the same function as on the server and in the same whole steps: what a shell hits
 * first at a corner depends on where its steps end. Between two of them it is on the straight way from one to the other.
 * At its end it waits for the server to say that it is gone: then the sparks take its place.
 */
export function carried(f: Fast, ahead: number, grid: Grid): Frame['shells'] {
  const steps = Math.floor(ahead / TICK + 1e-6), part = Math.max(0, ahead / TICK - steps);
  return f.shells.map(([id, x, y, angle, dart], i): Frame['shells'][number] => {
    const { speed, left } = f.flights[i]!, s = { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
    let bounces = left;
    // false: it has come to its end
    const step = (): boolean => {
      if (dart !== 2) return !fly(grid, s, TICK, SHELL) || --bounces >= 0;
      for (let n = piecesOf(s), dt = TICK / n; n > 0; n--) if (!rush(grid, s, dt)) return false;
      return true;
    };
    for (let n = 0; ; n++) {
      const was = { ...s }, goes = step(), share = n < steps ? 1 : part;
      if (goes && n < steps) continue;
      return [id, was.x + (s.x - was.x) * share, was.y + (s.y - was.y) * share, Math.atan2(was.vy, was.vx), dart];
    }
  });
}

/** On the ground it waits for the server to say that it has gone off */
const fallen = (f: Fast, ahead: number): View['lobs'] => f.lobs.map((o) => { const out = o.slice() as typeof o; out[5] = Math.max(0, o[5] - ahead); return out; });

function flown(f: Fast, ahead: number, grid: Grid): View['rockets'] {
  return f.rockets.map(([id, x, y, angle, seat, left]) => {
    const go = ROCKET.speed * ahead, nx = x + Math.cos(angle) * go, ny = y + Math.sin(angle) * go;
    // At a wall it waits for the server to say that it has gone off
    return stopsShell(grid, nx, ny) ? [id, x, y, angle, seat, left] : [id, nx, ny, angle, seat, Math.max(0, left - ahead)];
  });
}
