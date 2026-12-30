/** A short hash of everything that page and server have to agree on: the game, the parts of app/ that the server runs, and the wire. */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
export function rulesNow() {
  const files = ['core', 'net'].flatMap((folder) => readdirSync(join(ROOT, folder), { recursive: true }).map((f) => `${folder}/${f.replaceAll('\\', '/')}`).filter((f) => f.endsWith('.ts')));
  files.push('app/game.ts', 'app/visit.ts', 'app/setup-model.ts');
  const hash = createHash('sha256');
  // Line ends differ between computers, the rules do not
  for (const f of files.sort()) hash.update(`${f}\n${readFileSync(join(ROOT, f), 'utf8').replaceAll('\r', '')}`);
  return `rules-${hash.digest('hex').slice(0, 16)}`;
}
