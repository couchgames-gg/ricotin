// Serves the pretended lobby, on an origin of its own.
//   node tests/e2e/lobby-serve.mjs               to try by hand: lobby on 5250, the game with Vite on 5251
//   node tests/e2e/lobby-serve.mjs --only 5340   only the lobby, for the browser tests
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';

const args = process.argv.slice(2), only = args[0] === '--only';
const port = Number(only ? args[1] : args[0]) || 5250;
const FILES = { '/': ['lobby.html', 'text/html; charset=utf-8'], '/lobby.js': ['lobby.js', 'text/javascript'], '/lobby-panel.js': ['lobby-panel.js', 'text/javascript'] };

const answer = async (req, res) => {
  const found = FILES[new URL(req.url, 'http://x').pathname];
  if (!found) return void res.writeHead(404).end();
  res.writeHead(200, { 'content-type': found[1], 'cache-control': 'no-store' }).end(await readFile(join(import.meta.dirname, found[0])));
};
// 127.0.0.2 is not a lobby that a game may listen to: from there the tests get a foreign frame
for (const host of only ? ['127.0.0.1', '::1', '127.0.0.2'] : ['127.0.0.1', '::1']) createServer(answer).listen(port, host);

if (!only) {
  const root = join(import.meta.dirname, '../..');
  const vite = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), '--port', String(port + 1), '--strictPort'], { cwd: root, stdio: 'inherit' });
  vite.on('exit', (code) => process.exit(code ?? 0));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => vite.kill(signal));
  console.log(`Pretended lobby: http://localhost:${port}/?game=http://localhost:${port + 1}/`);
}
