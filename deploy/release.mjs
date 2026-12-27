/** node deploy/release.mjs <commit> <build> [dist]: makes release/web out of dist/, in the form in which the home server takes it. */
import { cpSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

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
console.log(`release/: ${files().length} files, ${size.toFixed(1)} MB`);
