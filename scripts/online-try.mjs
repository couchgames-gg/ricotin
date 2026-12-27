/**
 * Playing online on this computer, with a small pretended lobby instead of the real one.
 *   node scripts/online-try.mjs [port] [--lan] [--players 2]
 * Builds page and server, and prints one address per person: open each in a window of its own, or with --lan on a phone in
 * the same network. The page is on the port (5260), the lobby one higher, the server two higher. See docs/publishing.md.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { serveGame, startGameServer } from './online-serve.mjs';

const ROOT = join(import.meta.dirname, '..'), args = process.argv.slice(2), lan = args.includes('--lan');
const asked = args.indexOf('--players'), players = Math.min(4, Math.max(1, Number(asked < 0 ? 2 : args[asked + 1]) || 2));
const port = Number(args.find((a, i) => /^\d+$/.test(a) && args[i - 1] !== '--players')) || 5260;

const vite = (...more) => execFileSync(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn', ...more], { cwd: ROOT, stdio: 'inherit' });
vite();
vite('--config', 'vite.server.config.ts');

const near = lan ? Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address) : [];
const names = ['localhost', '127.0.0.1', ...near], hosts = lan ? ['0.0.0.0'] : ['127.0.0.1', '::1'];

// One visit for everybody, a key for each person. A new start of this script is a new visit.
const random = () => randomBytes(12).toString('hex'), visit = random();
const people = Array.from({ length: players }, (_, i) => ({ id: `p${i + 1}`, key: random(), name: `Player ${i + 1}`, color: ['#2463d6', '#d62f45', '#16834a', '#8a3fd1'][i] }));
const group = { revision: 1, host: 'p1', people: people.map(({ id, name, color }) => ({ id, name, color, figure: 'cat', picture: 'data:image/svg+xml,%3Csvg/%3E', here: true })) };

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Pretended lobby</title><link rel="icon" href="data:,">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>html, body, #stage, iframe { margin: 0; width: 100%; height: 100%; border: 0; display: block; overflow: hidden; background: #222; }
p { position: fixed; inset: 0; color: #eee; font: 18px sans-serif; text-align: center; padding-top: 30vh; }</style></head>
<body><div id="stage"></div><script src="/lobby.js"></script><script src="/start.js"></script></body></html>`;
const startScript = (game) => `(() => {
  const who = Math.max(0, ${people.length} > 0 ? (Number(new URLSearchParams(location.search).get('who')) || 1) - 1 : 0);
  const people = ${JSON.stringify(people)}, group = ${JSON.stringify(group)}, me = people[who] || people[0];
  const asked = new URLSearchParams(location.search).get('input');
  const input = asked || (matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard');
  const seat = { person: me.id, key: me.key, input, ...(input === 'controller' && { pad: 0 }) };
  lobby.open(${JSON.stringify(game)}, { visit: ${JSON.stringify(visit)}, mode: 'own', role: 'own', group, seats: [seat], language: navigator.language.slice(0, 2), shared: navigator.language.slice(0, 2) });
  lobby.onSaid((message) => {
    if (message?.t !== 'leave') return;
    lobby.close();
    const note = document.createElement('p');
    note.textContent = 'Back in the lobby. Tap to open the game again.';
    note.onclick = () => location.reload();
    document.body.append(note);
  });
})();`;

const lobbyScript = await readFile(join(ROOT, 'tests/e2e/lobby.js'));
const answer = (req, res) => {
  const { pathname } = new URL(req.url, 'http://x'), { hostname } = new URL(`http://${req.headers.host}`);
  const files = { '/': ['text/html; charset=utf-8', PAGE], '/lobby.js': ['text/javascript', lobbyScript], '/start.js': ['text/javascript', startScript(`http://${hostname}:${port}/`)] };
  // The keys are in start.js: nobody else than the addresses of this computer gets it, whatever name points here
  const found = names.includes(hostname) && files[pathname];
  if (!found) return void res.writeHead(404).end();
  res.writeHead(200, { 'content-type': found[0], 'cache-control': 'no-store' }).end(found[1]);
};

const server = await startGameServer(join(ROOT, 'dist-server/server.mjs'), port + 2, names.map((n) => `http://${n}:${port}`));
process.on('exit', () => server.kill());
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
await serveGame({ web: join(ROOT, 'dist'), port, hosts, upstream: port + 2, lobby: (hostname) => `http://${hostname}:${port + 1}` });
await Promise.all(hosts.map((host) => new Promise((done, failed) => createServer(answer).once('error', failed).listen(port + 1, host, done))));

console.log(`\nOpen one address for each person, each in a window of its own (add &input=controller for a controller):`);
for (const name of lan ? near : ['localhost']) for (let i = 1; i <= players; i++) console.log(`  Player ${i}: http://${name}:${port + 1}/?who=${i}`);
if (lan) console.log('Everybody in this network can reach them until this stops (Ctrl+C).');
else console.log('Only on this computer. With --lan also phones in the same network.');
