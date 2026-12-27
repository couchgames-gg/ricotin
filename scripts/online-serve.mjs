/**
 * The built page and the built server behind one address, as the web server of the home server puts them together: files with
 * the headers of deploy/headers.mjs, and /ws passed on to the server. For scripts/online-try.mjs and tests/e2e/online.spec.ts.
 */
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { HEADERS } from '../deploy/headers.mjs';

export const LOBBY = 'https://couchgames.maxkroner.de';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

/** The built server, as a process of its own. It listens on this computer only. */
export async function startGameServer(file, port, origins) {
  const child = spawn(process.execPath, [file], { env: { PORT: String(port), ORIGINS: origins.join(',') }, stdio: ['ignore', 'ignore', 'inherit'] });
  const healthy = () => fetch(`http://localhost:${port}/healthz`).then((r) => r.ok, () => false);
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`The server did not start, is port ${port} taken?`);
    await new Promise((done) => { setTimeout(done, 50); });
    if (await healthy() && child.exitCode === null) return child;
  }
  child.kill();
  throw new Error('The server does not answer');
}

/**
 * The page on hosts:port. lobby(hostname) says the origin of the pretended lobby that may frame it and be listened to,
 * upstream the port of the server. cut() breaks every line and lets none through until mend().
 */
export async function serveGame({ web, port, hosts, upstream, lobby }) {
  const lines = new Set();
  let open = true;
  const answer = async (req, res) => {
    const url = new URL(req.url, 'http://x'), hostname = new URL(`http://${req.headers.host}`).hostname;
    const path = normalize(decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    let body = await readFile(join(web, path)).catch(() => null);
    if (body === null) return void res.writeHead(404).end();
    const type = TYPES[extname(path)] ?? 'application/octet-stream', origin = lobby(hostname);
    // A published page listens to the real lobby only: here the pretended one takes its place
    if (type === 'text/javascript') body = String(body).replaceAll(LOBBY, origin);
    const policy = HEADERS['content-security-policy'].replace(LOBBY, origin);
    res.writeHead(200, { ...HEADERS, 'content-security-policy': policy, 'content-type': type, 'cache-control': 'no-store' }).end(body);
  };
  const upgrade = (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    if (!open) return void socket.destroy();
    const server = connect(upstream, 'localhost', () => {
      const headers = [];
      for (let i = 0; i < req.rawHeaders.length; i += 2) headers.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      server.write(`GET ${req.url} HTTP/1.1\r\n${headers.join('\r\n')}\r\n\r\n`);
      server.write(head);
      socket.pipe(server).pipe(socket);
    });
    const end = () => { server.destroy(); socket.destroy(); lines.delete(end); };
    lines.add(end);
    server.on('error', end);
    server.on('close', end);
    socket.on('close', end);
  };
  const servers = await Promise.all(hosts.map((host) => new Promise((done, failed) => {
    const http = createServer(answer).on('upgrade', upgrade);
    http.once('error', failed);
    http.listen(port, host, () => done(http));
  })));
  return {
    cut() { open = false; for (const end of [...lines]) end(); },
    mend() { open = true; },
    async close() {
      for (const end of [...lines]) end();
      await Promise.all(servers.map((s) => new Promise((done) => { s.close(done); s.closeAllConnections(); })));
    },
  };
}
