/**
 * The server for playing online: one process, everything in memory, no database. See docs/publishing.md.
 * SOCKET: the Unix socket to listen on. Without it: PORT (5430) of this computer.
 * ORIGINS: pages that may connect, with commas between them. Without it on a port: a page with the same address as the server.
 * STUN: optional comma-separated self-hosted STUN URLs (e.g. stun:host:3478) advertised to clients for cross-subnet WebRTC.
 */
import { VERSION } from '../net/version';
import { startServer } from './server';

const BUILD = '__BUILD__'; // deploy/release.mjs puts it in
const { SOCKET, PORT, ORIGINS, STUN } = process.env;
const stun = (STUN ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const { port } = await startServer({
  at: SOCKET ?? Number(PORT ?? 5430), build: BUILD, version: VERSION,
  origins: ORIGINS ? ORIGINS.split(',').map((o) => o.trim()) : SOCKET ? [] : null,
  iceServers: stun.length ? [{ urls: stun }] : undefined,
});
console.log(`Ricotin server ${BUILD}, ${VERSION}, ${SOCKET ?? `http://localhost:${port}`}`);
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => process.exit(0));
