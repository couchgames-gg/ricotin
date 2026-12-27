/** The network around the rooms: the socket for playing and the question whether somebody plays */
import { randomInt } from 'node:crypto';
import { rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { LONGEST, decodeInput, toServer } from '../net/protocol';
import { addressOf } from './address';
import { Rooms, type Visitor } from './rooms';

export const LIMITS = {
  rooms: 30, devices: 200, perAddress: 40,
  /** Messages: so many in a burst, and so many a second after that. A device sends 60 inputs a second. */
  burst: 300, rate: 150,
  /** Of these the wishes and choices */
  textBurst: 40, textRate: 10,
  /** Milliseconds for the hello */
  hello: 5000,
  /** Milliseconds between pings: whoever does not answer is let go */
  alive: 10_000,
};

export interface ServerOptions {
  /** A Unix socket, or a port of this computer. 0: any that is free. */
  at: string | number;
  build: string;
  version: string;
  /** Pages that may connect. null: only the one with the same address. */
  origins: readonly string[] | null;
  /** Milliseconds of the game's clock, faster in tests */
  now?: () => number;
}
export interface Running { port: number; rooms: Rooms; close(): Promise<void> }

/** So much can be done in a while */
function allowance(burst: number, rate: number): () => boolean {
  let left = burst, at = performance.now();
  return () => {
    const now = performance.now();
    left = Math.min(burst, left + ((now - at) / 1000) * rate);
    at = now;
    return --left >= 0;
  };
}

export async function startServer({ at, build, version, origins, now = () => performance.now() }: ServerOptions): Promise<Running> {
  const rooms = new Rooms({ version, most: LIMITS.rooms, now, seed: () => randomInt(1, 2 ** 31) });
  const from = new Map<string, number>();
  const http = createServer((req, res) => {
    if (req.url !== '/healthz') { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ ok: true, build, playing: rooms.playing }));
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: LONGEST, perMessageDeflate: false });
  // An error that nobody listens to ends everything
  http.on('clientError', (_, socket) => refuse(socket, '400 Bad Request'));
  http.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const { origin, host } = req.headers, address = addressOf(req), many = address === null ? 0 : from.get(address) ?? 0;
    const same = (): boolean => { try { return new URL(origin ?? '').host === host; } catch { return false; } };
    const fine = origins ? !!origin && origins.includes(origin) : same();
    if (req.url?.split('?')[0] !== '/ws' || !fine || sockets.clients.size >= LIMITS.devices || many >= LIMITS.perAddress) { refuse(socket, '403 Forbidden'); return; }
    sockets.handleUpgrade(req, socket, head, (ws) => {
      if (address !== null) {
        from.set(address, (from.get(address) ?? 0) + 1);
        ws.on('close', () => { const left = from.get(address)! - 1; if (left) from.set(address, left); else from.delete(address); });
      }
      talk(ws, address);
    });
  });

  let timer: NodeJS.Timeout | null = null;
  const go = (): void => {
    const wait = rooms.pass();
    timer = wait === null ? null : setTimeout(go, wait);
  };

  function talk(ws: WebSocket, address: string | null): void {
    let answered = true;
    const any = allowance(LIMITS.burst, LIMITS.rate), texts = allowance(LIMITS.textBurst, LIMITS.textRate);
    const link: Visitor = {
      address,
      get backlog() { return ws.bufferedAmount; },
      send(data) { if (ws.readyState === ws.OPEN) ws.send(data); },
      // Lets what is on its way go out first
      close() { ws.close(1000); },
    };
    const hello = setTimeout(() => { if (!rooms.has(link)) ws.terminate(); }, LIMITS.hello);
    const alive = setInterval(() => {
      if (!answered) { ws.terminate(); return; }
      answered = false;
      ws.ping();
    }, LIMITS.alive);
    ws.on('pong', () => { answered = true; });
    ws.on('message', (data, binary) => {
      if (ws.readyState !== ws.OPEN) return;
      if (!any()) { ws.close(1008); return; }
      if (binary) {
        const input = decodeInput(data as Buffer);
        if (!input) { ws.close(1008); return; }
        rooms.input(link, input);
        return;
      }
      const message = texts() ? toServer(String(data)) : null;
      if (!message || !rooms.receive(link, message)) { ws.close(1008); return; }
      if (!timer) go();
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => { clearTimeout(hello); clearInterval(alive); rooms.close(link); });
  }

  if (typeof at === 'string') rmSync(at, { force: true }); // left over from the last run
  await listen(http, at);
  const address = http.address();
  return {
    port: typeof address === 'object' && address ? address.port : 0, rooms,
    async close() {
      if (timer) clearTimeout(timer);
      timer = null;
      for (const ws of sockets.clients) ws.terminate();
      await new Promise<void>((done) => { http.close(() => done()); http.closeAllConnections(); });
    },
  };
}

function refuse(socket: Duplex, why: string): void {
  socket.on('error', () => socket.destroy());
  if (!socket.writable) { socket.destroy(); return; }
  socket.end(`HTTP/1.1 ${why}\r\nConnection: close\r\n\r\n`);
  // The other side may never hang up
  setTimeout(() => socket.destroy(), 1000).unref();
}
const listen = (http: Server, at: string | number): Promise<void> => new Promise((done, failed) => {
  http.once('error', failed);
  http.on('error', (e) => console.error('The server', e));
  if (typeof at === 'string') http.listen(at, done); else http.listen(at, 'localhost', done);
});
