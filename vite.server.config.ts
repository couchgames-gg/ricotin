import { builtinModules } from 'node:module';
import { defineConfig } from 'vite';
import { rulesNow } from './deploy/rules.mjs';

// One file without node_modules: dist-server/server.mjs
export default defineConfig({
  define: { __RULES__: JSON.stringify(rulesNow()) },
  publicDir: false,
  ssr: { noExternal: true, external: [...builtinModules, 'bufferutil', 'utf-8-validate'] },
  build: { ssr: 'server/main.ts', target: 'node22', outDir: 'dist-server', emptyOutDir: true, rolldownOptions: { output: { entryFileNames: 'server.mjs', codeSplitting: false } } },
});
