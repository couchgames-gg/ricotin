// The samples as a page: this folder, with assets/ and woff/ of the data folder.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
export async function serve(data) {
  const server = createServer(async (ask, answer) => {
    const path = normalize(new URL(ask.url, 'http://x').pathname), file = path.startsWith('/assets/') ? join(data, path) : path.startsWith('/fonts/') ? join(data, 'woff', path.slice(7)) : join(here, path);
    try { const body = await readFile(file); answer.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain' }).end(body); } catch { answer.writeHead(404).end(); }
  }).listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  return { at: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
