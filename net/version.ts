/** Page and server only play together when they were built from the same rules. vite.config.ts puts the hash in, see deploy/rules.mjs. */
declare const __RULES__: string;
export const VERSION: string = typeof __RULES__ === 'string' ? __RULES__ : 'dev';
