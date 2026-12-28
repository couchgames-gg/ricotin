/** The network around the rooms: couchgames-sdk/net/server keeps rooms, codes, limits, and decides who computes. */
import { randomInt } from 'node:crypto';
import { rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { maxPayload, serve, type IceServer, type RoomNumbers, type Rooms } from 'couchgames-sdk/net/server';
import { WebSocketServer } from 'ws';
import { rules, type Room } from '../net/room';

export const LIMITS = {
  rooms: 30, devices: 200, perAddress: 40,
};

export interface ServerOptions {
  /** A Unix socket, or a port of this computer. 0: any that is free. */
  at: string | number;
  build: string;
  version: string;
  /** Pages that may connect. null: only the one with the same address. */
  origins: readonly string[] | null;
  /** Optional ICE servers (e.g. self-hosted STUN) advertised to joining clients */
  iceServers?: readonly IceServer[];
  /** Disable process watchdog in tests */
  watchdog?: boolean;
  /** Faster clock for tests (multiplier over real time) */
  pace?: number;
  numbers?: Partial<RoomNumbers>;
}
export interface Running {
  port: number;
  rooms: Rooms;
  /** Find a Ricotin Room instance by visit name (only when server currently computes it) */
  room(visit: string): Room | undefined;
  close(): Promise<void>;
}

export async function startServer({ at, build, version, origins, iceServers, watchdog = true, pace = 1, numbers }: ServerOptions): Promise<Running> {
  const baseRules = rules({ seed: () => randomInt(1, 2 ** 31) });
  const scaled = pace > 1 ? { ...baseRules, step: baseRules.step / pace } : baseRules;
  const serving = serve(scaled, {
    build: version, rooms: LIMITS.rooms, connections: LIMITS.devices, perAddress: LIMITS.perAddress,
    watchdog, iceServers, numbers: { keep: 120_000, empty: 10 * 60_000, ...numbers },
  });
  const http = createServer((req, res) => {
    if (req.url !== '/healthz') { res.writeHead(404).end(); return; }
    const health = serving.health();
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ ok: true, build, ...health }));
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload, perMessageDeflate: false });
  // An error that nobody listens to ends everything
  http.on('clientError', (_, socket) => refuse(socket, '400 Bad Request'));
  http.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const { origin, host } = req.headers;
    const same = (): boolean => { try { return new URL(origin ?? '').host === host; } catch { return false; } };
    const fine = origins ? !!origin && origins.includes(origin) : same();
    if (req.url?.split('?')[0] !== '/ws' || !fine) { refuse(socket, '403 Forbidden'); return; }
    sockets.handleUpgrade(req, socket, head, (ws) => serving.connect(ws, seen(req)));
  });

  if (typeof at === 'string') rmSync(at, { force: true }); // left over from the last run
  await listen(http, at);
  const address = http.address();
  return {
    port: typeof address === 'object' && address ? address.port : 0,
    rooms: serving.rooms,
    room: (visit: string) => {
      const sdkRoom = serving.rooms.find(`name ${visit}`) as unknown as { runner?: { game: Room } | null } | undefined;
      return sdkRoom?.runner?.game;
    },
    async close() {
      serving.stop();
      for (const ws of sockets.clients) ws.terminate();
      await new Promise<void>((done) => { http.close(() => done()); http.closeAllConnections(); });
    },
  };
}

/** The web server in front writes the address it sees as the last one. Whatever stands before that anybody can have made up. */
function seen(req: IncomingMessage): IncomingMessage {
  const { headers } = req, from = headers['x-forwarded-for'];
  if (from) headers['x-forwarded-for'] = String(from).split(',').pop()!.trim();
  return req;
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
