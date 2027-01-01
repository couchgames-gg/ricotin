/**
 * npm run campaign: the stand-in players play it many times. For every mission how often one try is won, how long it takes, what
 * destroys the players, and where whole runs end.
 *   -- --players 2 --runs 60      so many whole runs from mission 1, and as many single tries at every mission
 *   -- --only 7                   one mission (or 4,7,10), only tries
 *   -- --to 10                    up to this mission, 40 without it
 *   -- --only 10,20,30,40 --grown       single tries with the improvements that one has by then
 *   -- --grown --build spread     how they build: sensible if missing, or one of BUILDS in tools/campaign/play.ts, such as everything into the gun first
 *   -- --difficulty easy
 *   -- --hands pair               two who play to win, what medium is measured with; crew if missing, or average, stick
 *   -- --workers 3                so many at once, half of the machine if missing
 *   -- --runs-only                 only whole runs, no single tries
 *   -- --duels                     one kind alone on an open field, 200 tries each
 */
import { availableParallelism, getPriority, setPriority } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

const outDir = fileURLToPath(new URL(`../dist-check/campaign${process.env.CAMPAIGN_DIR ?? ''}`, import.meta.url)), built = pathToFileURL(`${outDir}/play.js`).href;
if (isMainThread) await main();
else {
  const { play, duel } = await import(built), { jobs, players, to, difficulty, hands, duels, grown, style } = workerData;
  if (duels) for (const [seed, kind] of jobs) parentPort.postMessage({ duel: kind, ...duel(kind, seed, hands) });
  else for (const [seed, first, only] of jobs) parentPort.postMessage({ only, ...play(seed, players, first, to, only, difficulty, hands, grown && only, style) });
}

async function main() {
  const given = (name, other) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? other : process.argv[i + 1]; };
  const only = given('only', ''), players = Number(given('players', 2)), runs = Number(given('runs', process.argv.includes('--duels') ? 200 : 40)), to = Number(given('to', 40)), difficulty = given('difficulty', 'medium'), hands = given('hands', 'crew'), duels = process.argv.includes('--duels'), grown = process.argv.includes('--grown'), style = given('build', 'sensible');
  const workers = Number(given('workers', Math.floor(availableParallelism() / 2))), whole = process.argv.includes('--runs-only');
  // Whoever has made it nicer already must not take that back
  if (getPriority() < 10) setPriority(10);
  const { build } = await import('vite');
  await build({ root: fileURLToPath(new URL('..', import.meta.url)), configFile: false, publicDir: false, logLevel: 'error', build: { ssr: 'tools/campaign/play.ts', outDir, emptyOutDir: true, target: 'node22', rolldownOptions: { output: { entryFileNames: 'play.js' } } } });
  if (duels) {
    const { DUELS } = await import(built), jobs = DUELS.flatMap(({ kind }) => Array.from({ length: runs }, (_, i) => [i + 1, kind]));
    const count = Math.max(1, Math.min(jobs.length, workers)), tries = new Map(DUELS.map(({ kind }) => [kind, []]));
    await Promise.all(Array.from({ length: count }, (_, i) => new Promise((done, failed) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { jobs: jobs.filter((_, k) => k % count === i), duels: true, hands } });
      w.on('message', (p) => { if (p.duel) tries.get(p.duel).push(p); });
      w.on('error', failed);
      w.on('exit', done);
    })));
    const share = (n, of) => `${Math.round((100 * n) / Math.max(1, of))}%`.padStart(4);
    console.log(`duels, medium, ${hands}, ${runs} tries each on an open field`);
    console.log('kind        won  late  time  aim');
    for (const { kind, aim } of DUELS) {
      const all = tries.get(kind);
      console.log(`${kind.padEnd(10)} ${share(all.filter((t) => t.won).length, all.length)}  ${share(all.filter((t) => t.late).length, all.length)} ${(all.reduce((a, t) => a + t.seconds, 0) / Math.max(1, all.length)).toFixed(1).padStart(5)}s  ${aim[0]} to ${aim[1]}%`);
    }
    return;
  }
  const missions = only ? only.split(',').map(Number) : Array.from({ length: to }, (_, i) => i + 1), jobs = [];
  for (let seed = 1; seed <= runs; seed++) {
    if (!only) jobs.push([seed, 1, false]);
    if (!whole) for (const m of missions) jobs.push([seed, m, true]);
  }
  // Half of the machine at most
  const count = Math.max(1, Math.min(jobs.length, workers)), tries = new Map(missions.map((m) => [m, []])), ends = [];
  await Promise.all(Array.from({ length: count }, (_, i) => new Promise((done, failed) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { jobs: jobs.filter((_, k) => k % count === i), players, to, difficulty, hands, grown, style } });
    w.on('message', (p) => { if (p.only) tries.get(p.tries[0].mission).push(p.tries[0]); else ends.push(p); });
    w.on('error', failed);
    w.on('exit', done);
  })));
  const share = (n, of) => `${Math.round((100 * n) / Math.max(1, of))}%`.padStart(4);
  console.log(`${players} player(s), ${difficulty}, ${hands}, building ${style}, ${runs} tries at each mission with the tank of ${grown ? 'that mission' : 'the beginning'}`);
  console.log('mission  won  late  time  what destroys the players, per try');
  for (const [m, all] of tries) {
    if (!all.length) continue;
    const by = {};
    for (const t of all) for (const [k, n] of Object.entries(t.by)) by[k] = (by[k] ?? 0) + n;
    const kills = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `${k} ${(n / all.length).toFixed(2)}`).join(', ');
    console.log(`${String(m).padStart(7)} ${share(all.filter((t) => t.won).length, all.length)}  ${share(all.filter((t) => t.late).length, all.length)} ${(all.reduce((a, t) => a + t.seconds, 0) / Math.max(1, all.length)).toFixed(0).padStart(4)}s  ${kills}`);
  }
  // By chapter, with and without the boss
  const part = (from, upto) => { const all = missions.filter((m) => m >= from && m <= upto).flatMap((m) => tries.get(m)); return all.length ? share(all.filter((t) => t.won).length, all.length) : '   -'; };
  if (!whole) console.log(`\nTries won by chapter: ${Array.from({ length: Math.ceil(Math.max(...missions) / 10) }, (_, c) => `${part(c * 10 + 1, c * 10 + 9)} + boss ${part(c * 10 + 10, c * 10 + 10)}`).join(', ')}`);
  if (!ends.length) return;
  // With lives without end this says how hard it is, the end of a run does not
  const chapters = Array.from({ length: Math.ceil(to / 10) }, (_, c) => ends.flatMap((e) => e.tries.filter((t) => Math.ceil(t.mission / 10) === c + 1)));
  console.log(`\nTries won in whole runs, by chapter: ${chapters.map((all) => (all.length ? `${share(all.filter((t) => t.won).length, all.length)} of ${all.length}` : '-')).join(', ')}`);
  chapters.forEach((all, c) => {
    const by = {};
    for (const t of all) for (const [k, n] of Object.entries(t.by)) by[k] = (by[k] ?? 0) + n;
    if (all.length) console.log(`  chapter ${c + 1}, per try: ${Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k} ${(n / all.length).toFixed(2)}`).join(', ')}`);
  });
  const stuck = Array.from({ length: to }, (_, i) => ends.flatMap((e) => e.tries.filter((t) => t.mission === i + 1))).map((all, i) => ({ m: i + 1, all, lost: all.filter((t) => !t.won).length }));
  console.log(`Most tries lost at: ${stuck.filter((o) => o.lost).sort((a, b) => b.lost - a.lost).slice(0, 8).map(({ m, all, lost }) => `${m} (${lost} of ${all.length}, ${all.filter((t) => t.late).length} late)`).join(', ')}`);
  const at = ends.map((e) => e.end).sort((a, b) => a - b), middle = (q) => at[Math.min(at.length - 1, Math.floor(at.length * q))];
  const past = at.filter((e) => e > to).length;
  console.log(`\nWhole runs end at mission ${middle(0.25)} to ${middle(0.75)}, half of them by ${middle(0.5)}${past ? `, ${past} of ${at.length} got past ${to}` : ''}`);
  for (let m = 1; m <= to; m++) { const n = at.filter((e) => e === m).length; if (n) console.log(`${String(m).padStart(7)} ${'#'.repeat(Math.ceil((60 * n) / at.length))} ${n}`); }
}
