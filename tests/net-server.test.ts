/** A real server and real sockets on this computer. The game's clock runs faster than the wall's, so that rounds end soon. */
import { afterEach, describe, expect, it } from 'vitest';
import { request } from 'node:http';
import { Session, type Net as SdkNet, type Wire, type WireEvents } from 'couchgames-sdk/net';
import { WebSocket } from 'ws';
import { demo } from '../core/demo';
import type { Frame } from '../core/frame';
import { COLS, flow } from '../core/map';
import type { Run } from '../core/run';
import type { Input } from '../core/world';
import { fresh } from '../app/setup-model';
import { GameClient, type Connect } from '../net/client';
import { startServer, type Running } from '../server/server';
import type { Result } from '../sdk/contract';
import { VISIT, OTHER, claim, groupOfAll } from './net-harness';

const PACE = 4;
let server: Running | null = null;
const open: { close(): void }[] = [];
afterEach(async () => {
  open.splice(0).forEach((o) => o.close());
  await server?.close();
  server = null;
});

async function start(port: number): Promise<string> {
  server = await startServer({ at: port, build: 'b1', version: 'test', origins: null, watchdog: false, pace: PACE });
  return `ws://localhost:${port}/ws`;
}
const origin = (address: string): string => address.replace('ws:', 'http:').replace('/ws', '');

function connect(address: string): Connect {
  return (into, hello, events, { build }) => {
    const session = new Session({
      now: () => performance.now(),
      server: (we: WireEvents): Wire => {
        const ws = new WebSocket(address, { origin: origin(address) });
        ws.on('open', () => we.open());
        ws.on('message', (data: Buffer, binary) => we.message(binary ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : String(data)));
        ws.on('close', () => we.closed());
        ws.on('error', () => {});
        return { send: (d) => { if (ws.readyState === ws.OPEN) ws.send(d); }, close: () => ws.close(), get backlog() { return ws.bufferedAmount; } };
      },
      direct: null,
    }, { build, into, hello, score: 0, direct: false }, events);
    const beat = setInterval(() => session.turn(), 4);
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
      send: (d, how) => session.send(d, how === 'quick'),
      allowDirect: (on) => session.allowDirect(on),
      leave: () => { clearInterval(beat); session.leave(); },
    };
    return net;
  };
}

interface Player { client: GameClient; frame: Frame | null; results: Result[] }
function player(address: string, person: string, people: string[], visit = VISIT): Player {
  const client = new GameClient({ connect: connect(address), visit, seats: claim(person), group: groupOfAll(people), version: 'test', direct: false });
  const p: Player = { client, frame: null, results: [] };
  client.onResult = (r) => p.results.push(r);
  open.push(client);
  return p;
}

/** A picture every 16 ms, until it is done */
async function play(players: Player[], done: () => boolean, seconds: number, each: (p: Player, i: number) => void = () => {}): Promise<boolean> {
  const until = performance.now() + seconds * 1000;
  while (performance.now() < until) {
    players.forEach((p, i) => { each(p, i); p.frame = p.client.frame(); });
    if (done()) return true;
    await new Promise((r) => setTimeout(r, 16));
  }
  return false;
}

const health = (port: number): Promise<{ ok: boolean; build: string; playing: number; rooms: number; hosted: number }> => new Promise((done, failed) => {
  request({ port, host: 'localhost', path: '/healthz' }, async (res) => done(JSON.parse(Buffer.concat(await res.toArray()).toString()))).on('error', failed).end();
});

describe('the server', () => {
  it('plays a battle round over two sockets until somebody has won it', { timeout: 90_000 }, async () => {
    const address = await start(5431), people = ['p1', 'p2'], players = people.map((id) => player(address, id, people));
    const [a] = players as [Player, Player];
    expect(await play(players, () => players.every((p) => p.client.state === 'playing'), 5)).toBe(true);
    a.client.settings('battle', { ...fresh(), teams: ['germany', 'usa'], map: 0, bots: [{ tank: 'sherman', team: 'germany', level: 'hard' }, { tank: 'sherman', team: 'usa', level: 'hard' }] });
    a.client.start();
    const shoot = (p: Player): void => {
      const seat = p.client.seats[0]?.seat, f = p.frame, me = f?.tanks.find((t) => t[0] === 100 + (seat ?? -9));
      if (seat === undefined || !f || !me) return;
      const foe = f.tanks.find((t) => f.crew![-1 - t[1]]!.team !== f.crew![seat]!.team);
      if (foe) p.client.input(seat, { mx: Math.sign(foe[2] - me[2]), my: Math.sign(foe[3] - me[3]) / 2, aim: Math.atan2(foe[3] - me[3], foe[2] - me[2]), fire: Math.random() < 0.05, mine: false });
    };
    expect(await play(players, () => players.every((p) => !!p.frame?.battle?.taker), 80, shoot)).toBe(true);
    expect((await health(5431)).playing).toBe(1);
    const taken = players.map((p) => p.frame!.battle!);
    expect(taken[0]!.taker).toBe(taken[1]!.taker);
    expect(taken[0]!.teams.reduce((n, t) => n + t.wins, 0)).toBe(1);
  });

  it('plays a campaign over several missions with a choice of upgrades and a lost try', { timeout: 150_000 }, async () => {
    const address = await start(5432), people = ['p1', 'p2'], players = people.map((id) => player(address, id, people));
    const [a] = players as [Player, Player];
    await play(players, () => players.every((p) => p.client.state === 'playing'), 5);
    a.client.start();
    const run = (): Run => (server!.room(VISIT)!.game as { run: Run }).run;
    await play(players, () => !!a.frame, 5);
    const lives = run().lives;
    // The test sees the server's desk and lets the decent player of core/demo.ts decide. What it decides goes over the sockets.
    const charge = (p: Player, i: number): void => {
      const w = run().world, me = w.tanks.find((t) => t.seat === i && t.alive), foe = w.tanks.find((t) => t.seat < 0 && t.alive);
      if (!me || !foe) return;
      const way = flow(w.grid, [foe]), c = Math.floor(me.x), r = Math.floor(me.y);
      const next = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => [c + x!, r + y!] as const)
        .filter(([x, y]) => (way[y * COLS + x] ?? -1) >= 0).sort((a, b) => way[a[1] * COLS + a[0]]! - way[b[1] * COLS + b[0]]!)[0];
      if (next) p.client.input(i, { mx: next[0] + 0.5 - me.x, my: next[1] + 0.5 - me.y, aim: null, fire: false, mine: false });
    };
    const steer = (p: Player, i: number): void => {
      if (!p.client.seats[0]) return;
      const copy = structuredClone(run());
      demo(copy, i);
      const input: Input = copy.seats[i]!.input;
      p.client.input(i, input);
    };
    expect(await play(players, () => players.every((p) => p.frame?.phase === 'down'), 60, charge)).toBe(true);
    expect(a.frame!.lives).toBe(lives - 1);
    const choices = [0, 0];
    const choose = (p: Player, i: number): void => {
      steer(p, i);
      if (p.frame?.phase !== 'pick' || !p.frame.pick!.left[i] || choices[i]) return;
      p.client.pick(i, i);
      choices[i] = 1;
    };
    expect(await play(players, () => run().phase === 'pick', 120, choose)).toBe(true);
    expect(run().mission).toBe(3);
    expect(await play(players, () => players.every((p) => p.frame?.mission === 4 && p.frame.phase === 'play'), 30, choose)).toBe(true);
    expect(choices).toEqual([1, 1]);
    expect(run().builds!.filter(Boolean)).toHaveLength(2);
    expect(run().cleared).toBe(3);
  });

  it('is not moved by strangers and nonsense, and other rooms go on', { timeout: 30_000 }, async () => {
    const address = await start(5433), good = player(address, 'p1', ['p1'], OTHER);
    await play([good], () => good.client.state === 'playing', 5);
    good.client.start();
    await play([good], () => !!good.frame, 5);

    const stranger = (from: string) => new Promise<string>((done) => {
      const ws = new WebSocket(address, { origin: from });
      ws.on('error', (e) => done(e.message));
      ws.on('open', () => { ws.close(); done('open'); });
    });
    expect(await stranger('https://example.com')).toContain('403');

    const enter = JSON.stringify({ t: 'enter', build: 'test', into: { name: VISIT }, hello: { seats: claim('p1'), group: groupOfAll(['p1']) }, about: { score: 0, hidden: false, direct: false }, by: { page: 'x', line: 1 } });
    /** The close code after these messages */
    const hostile = (messages: (string | Uint8Array)[]) => new Promise<number>((done) => {
      const ws = new WebSocket(address, { origin: origin(address) });
      ws.on('open', () => messages.forEach((m) => ws.send(m, () => {})));
      ws.on('close', (code) => done(code));
      ws.on('error', () => {});
    });
    for (const junk of [['{'], ['x'.repeat(100_000)], Array<string>(2000).fill(enter)])
      expect([1000, 1006, 1008, 1009]).toContain(await hostile(junk));

    const before = good.frame!.t + good.frame!.mission * 1000;
    await play([good], () => false, 1);
    expect(good.client.state).toBe('playing');
    expect(good.frame!.t + good.frame!.mission * 1000).not.toBe(before);
    expect(await health(5433)).toMatchObject({ ok: true, build: 'b1', playing: 1 });
  });
});
