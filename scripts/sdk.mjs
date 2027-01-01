// Copies the SDK of Couchgames into sdk/: node scripts/sdk.mjs [path to couchgames]
// It reads origin/main with git, whatever is checked out there, and notes the commit in sdk/COMMIT.
// With --check it only says whether the copy is up to date. The copies are never edited here.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2), check = args.includes('--check'), root = join(import.meta.dirname, '..');
const couch = args.find((a) => !a.startsWith('--')) ?? join(root, '../couchgames'), to = join(root, 'sdk');
const FILES = ['connect.ts', 'contract.ts', 'controllers.ts', 'frame.ts', 'index.ts', 'pads.ts'];
const git = (...what) => execFileSync('git', ['-C', couch, ...what], { encoding: 'utf8' });
const text = (f) => git('show', `origin/main:sdk/${f}`);

if (check) {
  const old = FILES.filter((f) => !existsSync(join(to, f)) || readFileSync(join(to, f), 'utf8') !== text(f));
  if (old.length) { console.error(`out of date: ${old.join(', ')}`); process.exit(1); }
} else {
  mkdirSync(to, { recursive: true });
  for (const f of FILES) writeFileSync(join(to, f), text(f));
  writeFileSync(join(to, 'COMMIT'), git('log', '-1', '--format=%H', 'origin/main', '--', 'sdk'));
}
console.log(`${FILES.length} files ${check ? 'are up to date' : 'copied'}`);
