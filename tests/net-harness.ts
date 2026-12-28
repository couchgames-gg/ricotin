/** A pretended line between real GameClients and real couchgames-sdk/net Rooms, with a clock of its own, delay, jitter, and optional simulated direct lines. */
import { Session, type DirectEvents, type DirectWire, type Net as SdkNet, type Wire, type WireEvents, type World } from 'couchgames-sdk/net';
import { Rooms, type Line as SdkLine } from 'couchgames-sdk/net/server';
import type { Claim, Group } from '../net/protocol';
import { GameClient, type Connect } from '../net/client';
import { rules, type Room } from '../net/room';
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

interface DirectPeer { id: number; inside: boolean; got(data: string | Uint8Array): void; open(): void; closed(): void }

export class Net {
  now = 0;
  readonly sdkRooms: Rooms;
  readonly rooms: { room(visit: string): Room | undefined };
  readonly lines: Line[] = [];
  private readonly sessions = new Set<Session>();
  private queue: { at: number; order: number; run: () => void }[] = [];
  private order = 0;
  private nextFrame = 0;
  private seed = 7;
  private chance = 1;
  private calls = new Map<number, { from: DirectPeer; link(other: DirectPeer): void }>();
  private peerIds = 0;
  /** Extra milliseconds for what is sent from now on */
  stall = 0;

  constructor(readonly delay = 0, readonly jitter = 0, most = 30) {
    this.sdkRooms = new Rooms(rules({ seed: () => this.seed++ }), {
      build: 'test', most, random: () => this.random(), numbers: { keep: 120_000, empty: 10 * 60_000 },
    });
    const find = (visit: string): Room | undefined => {
      const r = this.sdkRooms.find(`name ${visit}`) as unknown as { runner?: { game: Room } | null } | undefined;
      if (r?.runner) return r.runner.game;
      for (const s of this.sessions) {
        const runner = (s as unknown as { runner?: { game: Room } | null }).runner;
        if (runner && s.status !== 'ended') return runner.game;
      }
      return undefined;
    };
    this.rooms = { room: find };
  }

  private random(): number { return (this.chance = (this.chance * 48271) % 0x7fffffff) / 0x7fffffff; }
  private at(ms: number, run: () => void): void { this.queue.push({ at: ms, order: this.order++, run }); }

  join(people: string[], group: Group, visit = VISIT, seats: Claim[] = claim(...people), version = 'test', options: { score?: number; direct?: boolean; inside?: boolean } = {}): Line {
    let drop: (() => void) | null = null, down = false, full = false;
    const line = { bytes: 0, events: [] as string[], results: [] as Result[] } as Line;
    const inside = options.inside ?? false, score = options.score ?? 0;
    const connect: Connect = (into, hello, events, { build, direct }) => {
      const world: World = {
        now: () => this.now,
        server: (we: WireEvents): Wire => {
          let open = true, there = 0, back = 0;
          const up = (run: () => void) => { there = Math.max(there, this.now + this.delay + this.stall + this.random() * this.jitter); this.at(there, () => { if (open) run(); }); };
          const dn = (run: () => void) => { back = Math.max(back, this.now + this.delay + this.stall + this.random() * this.jitter); this.at(back, () => { if (open) run(); }); };
          const sdkLine: SdkLine = {
            get backlog() { return full ? 100_000 : 0; },
            send: (data) => dn(() => { line.bytes += data.length; we.message(data); }),
            close: () => dn(() => end()),
          };
          const conn = this.sdkRooms.connect(sdkLine, '', this.now);
          const end = () => { if (!open) return; open = false; conn.closed(this.now); we.closed(); };
          drop = end;
          up(() => (down ? end() : we.open()));
          return {
            send: (data) => up(() => { if (!conn.message(data, this.now)) end(); }),
            close: () => end(),
            get backlog() { return 0; },
          };
        },
        direct: inside ? (de: DirectEvents, calls: boolean): DirectWire => {
          const id = ++this.peerIds;
          let other: DirectPeer | null = null, open = false, over = false;
          const me: DirectPeer = {
            id, inside,
            got: (data) => { if (open && !over) de.message(data); },
            open: () => { if (!over) { open = true; de.open(); } },
            closed: () => { if (!over) { over = true; de.closed(); } },
          };
          if (calls) this.at(this.now + 1, () => {
            this.calls.set(id, { from: me, link: (o) => { other = o; } });
            de.signal({ type: 'offer', id });
          });
          return {
            signal: (data) => {
              const callId = (data as { id?: number } | null)?.id, entry = callId ? this.calls.get(callId) : undefined;
              if (!entry || calls) return;
              this.calls.delete(callId!);
              if (!entry.from.inside || !inside) return;
              other = entry.from;
              entry.link(me);
              this.at(this.now + 5, () => { me.open(); entry.from.open(); });
              de.signal({ type: 'answer' });
            },
            send: (data) => {
              if (over || !other) return;
              const to = other;
              this.at(this.now + 2, () => { if (!over) to.got(data); });
            },
            close: () => { if (over) return; over = true; const to = other; if (to) this.at(this.now + 1, () => to.closed()); },
            get backlog() { return 0; },
          };
        } : null,
      };
      const session = new Session(world, { build, into, hello, rules: rules({ seed: () => this.seed++ }), score, direct }, events);
      this.sessions.add(session);
      const net: SdkNet = {
        get status() { return session.status; },
        get computes() { return session.computes; },
        get relayed() { return session.relayed; },
        get way() { return session.way; },
        get code() { return session.code; },
        get token() { return session.token; },
        get place() { return session.place; },
        get reachable() { return session.reachable; },
        get directAllowed() { return session.directAllowed; },
        send: (data, how) => session.send(data, how === 'quick'),
        allowDirect: (on) => session.allowDirect(on),
        leave: () => { session.leave(); this.sessions.delete(session); },
      };
      return net;
    };
    line.client = new GameClient({ connect, visit, seats, group, version, direct: options.direct ?? true, score, now: () => this.now, later: (fn, ms) => this.at(this.now + ms, fn) });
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
      for (const s of Array.from(this.sessions)) s.turn();
      this.sdkRooms.turn(this.now);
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
