// What lit.mjs has to draw for the second round: node tools/look/jobs2.mjs <jobs.json> <still|moving>
import { writeFileSync } from 'node:fs';
import { ALL, PICKS, SEATS, WAYS } from './content.js';

const [file, what] = process.argv.slice(2), jobs = {}, big = { w: 700, h: 540 };
const of = (s, more) => ({ tank: s.tank, team: s.team, seat: s.color, ...big, ...more });
if (what === 'still') {
  SEATS.forEach((s, i) => { const p = PICKS[i]; jobs[`pick-${i}`] = of(s, { up: p.offers[p.taken ?? p.at].id, way: 'best', ...(s.tank === 'tiger' && { zoom: 0.88 }), ...(p.taken !== undefined && { dull: 0 }) }); jobs[`plain-${i}`] = of(s, { hull: 0.42 }); });
  for (const [way] of WAYS) for (const [up, i] of [['armour', 0], ['rocket', 1], ['bounce', 2]]) jobs[`way-${up}-${way}`] = of(SEATS[i], { up, way, ...(up === 'armour' && { zoom: 0.9 }) });
  for (const [up, , , tank] of ALL) jobs[`all-${up}`] = of(SEATS.find((s) => s.tank === tank), { up, way: 'best' });
  jobs['large-armour'] = of(SEATS[0], { up: 'armour', way: 'best', w: 1860, h: 1435 });
}
if (what === 'moving') {
  const { moment, nameOf, LONG, RATE } = await import('./moment.js');
  // The same picture is only drawn once
  for (let i = 0; i < LONG * RATE; i++) { const { lit } = moment(i / RATE); jobs[nameOf(lit)] = lit; }
}
writeFileSync(file, JSON.stringify(jobs));
console.log(Object.keys(jobs).length, 'pictures');
