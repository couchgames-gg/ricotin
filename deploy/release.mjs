/**
 * node deploy/release.mjs <commit> <build> [dist]: makes release/ out of dist/ and dist-server/, in the form in which the home
 * server takes it: release/web and release/server.mjs. Without npm run build:server there is only the page.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { rulesNow } from './rules.mjs';

const [, , commit, build, dist] = process.argv;
if (!commit || !build) throw new Error('node deploy/release.mjs <commit> <build> [dist]');
const ROOT = join(import.meta.dirname, '..'), WEB = join(ROOT, 'release/web');
rmSync(join(ROOT, 'release'), { recursive: true, force: true });
mkdirSync(WEB, { recursive: true });
cpSync(resolve(dist ?? join(ROOT, 'dist')), WEB, { recursive: true });

const files = () => readdirSync(WEB, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => statSync(join(WEB, f)).isFile());

// The home server refuses everything else. Better to hear of it here.
const TYPES = new Set(['.html', '.js', '.css', '.svg', '.png', '.jpg', '.webp', '.json', '.wasm', '.woff2', '.txt', '.mp3', '.ogg', '.glb']);
const wrong = files().filter((f) => !TYPES.has(extname(f)) || !f.split('/').every((part) => /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(part)));
if (wrong.length) throw new Error(`The home server does not take these files (ending or name): ${wrong.join(', ')}`);
const deep = files().filter((f) => /^assets\/.*\//.test(f));
if (deep.length) throw new Error(`assets/ has to be flat: ${deep.join(', ')}`);

writeFileSync(join(WEB, 'version.json'), `${JSON.stringify({ build, commit })}\n`);
const size = files().reduce((sum, f) => sum + statSync(join(WEB, f)).size, 0) / 1e6;
if (size > 75) throw new Error(`${size.toFixed(0)} MB are too much, the home server takes 80 (30 as a zip)`);
const SERVER = join(ROOT, 'dist-server/server.mjs');
if (!existsSync(SERVER)) console.log('::notice::No server in dist-server/, only the page is released. Playing online needs npm run build:server.');
else {
  const server = readFileSync(SERVER, 'utf8'), parts = server.split('__BUILD__');
  if (parts.length !== 2) throw new Error(`__BUILD__ has to be in the server once, it is there ${parts.length - 1} times`);
  // Page and server can only play together with the same rules
  const rules = rulesNow(), has = (f) => readFileSync(join(WEB, f), 'utf8').includes(rules);
  if (!server.includes(rules)) throw new Error(`dist-server/ was built with other rules than ${rules}`);
  // TODO once the page plays online: make this an error
  if (!files().some((f) => /^assets\/.*\.js$/.test(f) && has(f))) console.log(`::notice::The page does not carry ${rules}: it does not play online yet, or dist/ is old`);
  writeFileSync(join(ROOT, 'release/server.mjs'), parts.join(build));
}
console.log(`release/: ${files().length} files, ${size.toFixed(1)} MB`);
