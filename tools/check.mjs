/** npm run look: puts tools/check/adapter.ts together for couchgames-check. --record: makes the plays in tests/plays/ anew instead, or only those whose names come after it. */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { setPriority } from 'node:os';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

// Of the version that is looked at, which `npm run same` puts somewhere else
const root = process.cwd().replaceAll('\\', '/'), outDir = `${root}/dist-check`, PRETENDED = '\0three';
setPriority(10);
const { rulesNow } = await import(pathToFileURL(`${root}/deploy/rules.mjs`).href);
/** The same as `vi.mock` in the test: everything of three.js is the real one, but nobody draws */
const nobodyDraws = {
  name: 'nobody-draws', enforce: 'pre',
  resolveId: (id, from) => (id === 'three' && from?.endsWith('/scene/stage.ts') ? PRETENDED : undefined),
  load: (id) => (id === PRETENDED ? `export * from 'three'; export { WebGLRenderer } from '${root}/tools/check/pretended.ts';` : undefined),
};
await build({
  root, configFile: false, publicDir: false, logLevel: 'error', plugins: [nobodyDraws], define: { __RULES__: JSON.stringify(rulesNow()) },
  build: { ssr: 'tools/check/adapter.ts', outDir, emptyOutDir: true, target: 'node22', rolldownOptions: { output: { entryFileNames: 'adapter.js' } } },
});
if (process.argv.includes('--record')) {
  const { recorded } = await import(pathToFileURL(`${outDir}/adapter.js`).href), { write } = await import('couchgames-sdk/check');
  const version = execFileSync('git', ['rev-parse', '--short', 'HEAD']).toString().trim();
  for (const [name, play] of Object.entries(await recorded(version, process.argv.slice(process.argv.indexOf('--record') + 1)))) writeFileSync(`${root}/tests/plays/${name}.json`, write(play));
}
