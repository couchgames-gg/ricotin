// Copies the core and the 3D picture into Couchgames, where Ricotin is one of the games: node scripts/couch.mjs [path to couchgames]
// With --check it only says whether the copy is up to date.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2), check = args.includes('--check'), root = join(import.meta.dirname, '..');
const couch = args.find((a) => !a.startsWith('--')) ?? join(root, '../couchgames'), game = join(couch, 'games/ricotin');
if (!existsSync(join(couch, 'frame/game.ts'))) { console.error(`${couch} is not Couchgames`); process.exit(1); }
const HEAD = '// Copied from the repository of Ricotin by its scripts/couch.mjs. Change it there, not here.\n';
/** The folders that are copied, side by side as here, so their imports of each other stay valid. lab.ts is only for trying out. */
const folders = [['core', () => true], ['scene', (f) => f !== 'lab.ts']].map(([name, wanted]) => {
  const from = join(root, name), files = readdirSync(from).filter((f) => f.endsWith('.ts') && wanted(f));
  return { name, to: join(game, name), files, text: (f) => HEAD + readFileSync(join(from, f), 'utf8') };
});
if (check) {
  const old = folders.flatMap(({ name, to, files, text }) => {
    const changed = files.filter((f) => !existsSync(join(to, f)) || readFileSync(join(to, f), 'utf8') !== text(f));
    const extra = existsSync(to) ? readdirSync(to).filter((f) => !files.includes(f)) : [];
    return [...changed, ...extra].map((f) => `${name}/${f}`);
  });
  if (old.length) { console.error(`out of date: ${old.join(', ')}`); process.exit(1); }
} else {
  for (const { to, files, text } of folders) {
    rmSync(to, { recursive: true, force: true });
    mkdirSync(to, { recursive: true });
    for (const f of files) writeFileSync(join(to, f), text(f));
  }
}
console.log(`${folders.reduce((n, f) => n + f.files.length, 0)} files ${check ? 'are up to date' : 'copied'}`);
