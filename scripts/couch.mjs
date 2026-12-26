// Copies the core into Couchgames, where Ricotin is one of the games: node scripts/couch.mjs [path to couchgames]
// With --check it only says whether the copy is up to date.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2), check = args.includes('--check'), root = join(import.meta.dirname, '..');
const couch = args.find((a) => !a.startsWith('--')) ?? join(root, '../couchgames'), to = join(couch, 'games/ricotin/core'), from = join(root, 'core');
if (!existsSync(join(couch, 'frame/game.ts'))) { console.error(`${couch} is not Couchgames`); process.exit(1); }
const HEAD = '// Copied from the repository of Ricotin by its scripts/couch.mjs. Change it there, not here.\n';
const files = readdirSync(from).filter((f) => f.endsWith('.ts')), text = (f) => HEAD + readFileSync(join(from, f), 'utf8');
if (check) {
  const old = files.filter((f) => !existsSync(join(to, f)) || readFileSync(join(to, f), 'utf8') !== text(f));
  if (old.length) { console.error(`out of date: ${old.join(', ')}`); process.exit(1); }
} else {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  for (const f of files) writeFileSync(join(to, f), text(f));
}
console.log(`${files.length} files ${check ? 'are up to date' : 'copied'}`);
