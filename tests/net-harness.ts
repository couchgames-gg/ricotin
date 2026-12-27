/** A pretended line between real clients and real rooms, with a clock of its own, delay and jitter */
import type { Claim, Group, ToServer } from '../net/protocol';
import { decodeInput, toServer } from '../net/protocol';
import { GameClient, type Connect, type SocketHandlers } from '../net/client';
import { Rooms, type Visitor } from '../server/rooms';
import type { Result } from '../sdk/contract';

export const FRAME = 1000 / 60;
export const VISIT = 'visit-abcdefghijklmnop', OTHER = 'visit-zyxwvutsrqponmlk';
export const keyFor = (person: string): string => `key-${person}-0123456789abcdef`;
export const claim = (...people: string[]): Claim[] => people.map((person) => ({ person, key: keyFor(person) }));
export const groupOfAll = (ids: string[], revision = 1, host = ids[0]!): Group => ({ revision, host, people: ids.map((id) => ({ id, here: true })) });

export interface Line {
  client: GameClient;
  /** The connection breaks; with down it stays broken */
  cut(down?: boolean): void;
  mend(): void;
  /** Its way from the server is full: the server waits with what it sends */
  clog(on: boolean): void;
  bytes: number;
  events: string[];
  results: Result[];
}

export class Net {
  now = 0;
  readonly rooms: Rooms;
  readonly lines: Line[] = [];
  private queue: { at: number; order: number; run: () => void }[] = [];
  private order = 0;
  private nextFrame = 0;
  private seed = 7;
  private chance = 1;
  /** Extra milliseconds for what is sent from now on */
  stall = 0;

  constructor(readonly delay = 0, readonly jitter = 0, most = 30) {
    this.rooms = new Rooms({ version: 'test', most, now: () => this.now, seed: () => this.seed++ });
  }

  private random(): number { return (this.chance = (this.chance * 48271) % 0x7fffffff) / 0x7fffffff; }

  private at(ms: number, run: () => void): void { this.queue.push({ at: ms, order: this.order++, run }); }

  join(people: string[], group: Group, visit = VISIT, seats: Claim[] = claim(...people), version = 'test'): Line {
    let drop: (() => void) | null = null, down = false, full = false;
    const line = { bytes: 0, events: [] as string[], results: [] as Result[] } as Line;
    const connect: Connect = (h: SocketHandlers) => {
      let open = true, there = 0, back = 0;
      // In order, as over TCP
      const up = (run: () => void) => { there = Math.max(there, this.now + this.delay + this.stall + this.random() * this.jitter); this.at(there, () => { if (open) run(); }); };
      const dn = (run: () => void) => { back = Math.max(back, this.now + this.delay + this.stall + this.random() * this.jitter); this.at(back, () => { if (open) run(); }); };
      const link: Visitor = {
        address: null,
        get backlog() { return full ? 100_000 : 0; },
        send: (data) => dn(() => { line.bytes += data.length; h.message(typeof data === 'string' ? data : data.slice().buffer); }),
        close: () => dn(() => end()),
      };
      const end = () => { if (!open) return; open = false; this.rooms.close(link); h.close(); };
      drop = end;
      up(() => (down ? end() : h.open()));
      return {
        send: (data) => up(() => {
          if (typeof data !== 'string') { const input = decodeInput(data); if (input) this.rooms.input(link, input); return; }
          const message: ToServer | null = toServer(data);
          if (message) this.rooms.receive(link, message);
        }),
        close: () => end(),
      };
    };
    line.client = new GameClient({ connect, visit, seats, group, version, now: () => this.now, later: (fn, ms) => this.at(this.now + ms, fn) });
    line.client.onResult = (r) => line.results.push(r);
    line.cut = (stay = false) => { down = stay; drop?.(); };
    line.mend = () => { down = false; };
    line.clog = (on) => { full = on; };
    this.lines.push(line);
    return line;
  }

  /** Lets the time pass. each: before every picture. */
  run(ms: number, each?: () => void): void {
    const until = this.now + ms;
    while (this.now < until) {
      this.now += 1;
      for (;;) {
        this.queue.sort((a, b) => a.at - b.at || a.order - b.order);
        const next = this.queue[0];
        if (!next || next.at > this.now) break;
        this.queue.shift()!.run();
      }
      this.rooms.pass();
      if (this.now < this.nextFrame) continue;
      this.nextFrame += FRAME;
      each?.();
      for (const line of this.lines) line.events.push(...(line.client.frame()?.events.map((e) => e.join()) ?? []));
    }
  }

  until(done: () => boolean, most = 120_000, each?: () => void): boolean {
    for (let t = 0; t < most; t += 50) {
      if (done()) return true;
      this.run(50, each);
    }
    return done();
  }
}
