// The moments of a real battle that the samples show, found by letting bots play: node tools/look/states.mjs <file.json>
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { createBattle, stepBattle } = await vite.ssrLoadModule('/core/battle.ts');
const { TANKS, UPGRADES } = await vite.ssrLoadModule('/core/content.ts');
const { valuesOf } = await vite.ssrLoadModule('/app/values.ts');

const up = (tank, ...ids) => ids.reduce((b, id) => UPGRADES[id].up(b) ?? b, TANKS[tank]);
const SEATS = [
  { tank: 'tiger', team: 'germany', build: up('tiger', 'straight', 'reload') },
  { tank: 'cromwell', team: 'usa', build: up('cromwell', 'rocket') },
  { tank: 't34', team: 'germany', build: up('t34', 'straight') },
  { tank: 'churchill', team: 'usa', build: up('churchill', 'bounce') },
];
const alive = (b, i) => b.world.tanks[i].alive;

/** One steers a missile and shells are in the air. Who is out and who reloads is set afterwards. */
function wanted(b) {
  const w = b.world, r = w.rockets?.find((x) => x.owner === w.tanks[1].id);
  return b.phase === 'play' && b.t > 2 && [0, 1, 2].every((i) => alive(b, i)) && !!r && r.t < 2.4 && w.shells.length >= 3;
}
function search() {
  const until = Date.now() + 15000;
  for (let seed = 1; Date.now() < until; seed++) {
    const b = createBattle(seed, { seats: SEATS.map((s) => ({ ...s, bot: true, level: 'hard' })), wins: 3 });
    for (let i = 0; i < 60 * 30 && b.round === 1; i++) {
      stepBattle(b);
      if (wanted(b)) return { b, seed };
    }
  }
  throw new Error('no such moment was found');
}
const { b: fight, seed } = search();
const story = (b, wins, round, kills) => { b.wins = wins; b.round = round; b.seats.forEach((s, i) => { s.kills = kills[i]; s.crew.bot = false; }); return b; };
story(fight, [2, 1], 4, [5, 4, 3, 2]);
fight.world.tanks[3].alive = false;
fight.world.tanks[0].rocketIn = 0;
fight.world.tanks[2].rocketIn = 2.6;
console.log('seed', seed, 'map', fight.map, 'at', fight.t.toFixed(1), 'shells', fight.world.shells.length, 'wait', fight.world.tanks[2].rocketIn);

const copy = (b) => JSON.parse(JSON.stringify(b));
/** The same battle between two rounds, everybody with the plain tank and one who has chosen already */
const pick = copy(fight);
const OFFERS = [['magazine', 'drive', 'armour'], ['reload', 'rocket', 'turn'], ['shell', 'bounce', 'mine'], ['blast', 'straight', 'turn']];
pick.seats.forEach((s) => { s.build = { ...TANKS[s.crew.tank] }; });
Object.assign(pick, { round: 3, phase: 'pick', t: 6, pickTime: 20, taker: 'germany' });
pick.world.shells = []; pick.world.rockets = [];
pick.pick = { offers: OFFERS.map((o, i) => (i === 2 ? [] : o)), left: [1, 1, 0, 1], taken: [[], [], ['bounce'], []], size: [3, 3, 3, 3] };
const table = copy(pick);
table.world.grid = table.world.grid.map(() => 0);
table.world.tanks.forEach((t) => { t.alive = false; });
table.world.mines = [];

const values = OFFERS.map((o, i) => o.map((id) => ({ id, change: valuesOf(id, TANKS[SEATS[i].tank]) })));
writeFileSync(process.argv[2], JSON.stringify({ fight, pick, table, values }));
console.log(JSON.stringify(values));
await vite.close();
