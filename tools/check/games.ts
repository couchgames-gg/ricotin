/** The two ways in which this game is played, without a page around it: on this device, and online as one device of several */
import { freshGame, type Setup } from './setups';
import { demo } from '../../core/demo';
import type { Frame } from '../../core/frame';
import { TICK } from '../../core/content';
import { botPick } from '../../core/upgrades';
import { still } from '../../core/world';
import { fresh } from '../../app/setup-model';
import { frameOf, inputOf, step, type Game } from '../../app/game';
import type { GameClient } from '../../net/client';
import { groupOfAll, Net, VISIT } from '../../tests/net-harness';

/** What somebody holds from now on, and presses now: the seat, the way, the aim (null: as it was), the gun and the second weapon (1: pressed, 2: still down) */
export type Said = readonly [seat: number, mx: number, my: number, aim: number | null, fire: 0 | 1, second: 0 | 1 | 2];
export interface Way {
  input(said: Said): void;
  step(): void;
  /** Everything that comes to the picture in so many seconds, and how many seconds before the end of them */
  frames(seconds: number): [frame: Frame, ago: number][];
  readonly game: Game;
}

/** As tick() and loop() in app/main.ts do it */
export class Here implements Way {
  readonly game: Game;
  private behind = 0;
  constructor(seed: number, private readonly setup: Setup) { this.game = freshGame(seed, setup); }
  input([seat, mx, my, aim, fire, second]: Said): void {
    const to = inputOf(this.game, seat)!;
    Object.assign(to, { mx, my, aim, fire: to.fire || !!fire, mine: to.mine || second === 1, held: second > 0 });
  }
  step(): void { this.frame(); }
  frames(seconds: number): [Frame, number][] {
    const out: [Frame, number][] = [];
    // A step that is due is due, also with the last digit of the sum missing
    for (this.behind += seconds; this.behind >= TICK - 1e-9; this.behind -= TICK) out.push([this.frame(), this.behind - TICK]);
    return out;
  }
  private frame(): Frame {
    const { game } = this;
    if (game.mode === 'campaign') {
      // Nobody waits for the choices: that is a page of its own
      if (game.run.phase === 'pick') game.run.seats.forEach((_, seat) => botPick(game.run, seat, false));
      for (let seat = 0; seat < this.setup.people; seat++) demo(game.run, seat);
    }
    step(game);
    return frameOf(game);
  }
}

/** The way there and the way back in ms, and how much longer some of it takes */
const DELAY = 40, JITTER = 20;
/** The first of several devices in a room, over a line that is not quite even. What the others and the server do is real, only the line is not. */
export class Online implements Way {
  private readonly net = new Net(DELAY, JITTER);
  private readonly devices: GameClient[];
  /** Milliseconds of the real clock. That of the line only knows whole ones. */
  private time: number;
  constructor(seed: number, setup: Setup) {
    const { net } = this, ids = Array.from({ length: setup.people }, (_, i) => `p${i + 1}`), group = groupOfAll(ids);
    this.devices = ids.map((id) => net.join([id], group, VISIT, undefined, undefined, { direct: false }).client);
    net.run(500);
    this.devices[0]!.settings('battle', { ...fresh(), teams: ['germany', 'usa'] });
    this.devices[0]!.start();
    if (!net.until(() => !!this.devices[0]!.frame(), 5000)) throw new Error('No game has begun online');
    // The same room and the same people, only the battle is one of this play
    Object.assign(this.room, { game: freshGame(seed, setup) });
    // Asked for its picture when there is one, and not by the line
    net.lines.shift();
    this.time = net.now;
  }
  private get room() { return this.net.rooms.room(VISIT)!; }
  get game(): Game { return this.room.game!; }
  input([seat, mx, my, aim, fire, second]: Said): void { this.devices[seat]!.input(seat, { ...still(), mx, my, aim, fire: !!fire, mine: second === 1, held: second > 0 }); }
  step(): void { this.frames(TICK); }
  /** Online there is a frame for every picture, see show() in app/online.ts */
  frames(seconds: number): [Frame, number][] {
    const { net } = this;
    this.time += seconds * 1000;
    net.run(Math.floor(this.time + 1e-6) - net.now);
    const whole = net.now;
    net.now = this.time;
    const frame = this.devices[0]!.frame();
    net.now = whole;
    return frame ? [[frame, 0]] : [];
  }
}
