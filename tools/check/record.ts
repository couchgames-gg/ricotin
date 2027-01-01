/** Makes tests/plays/ anew, `node tools/check.mjs --record`, or only some with their names after it: only needed when the inputs or the state have another form */
import { record, type Recording } from 'couchgames-sdk/check';
import type { Game } from '../../app/game';
import { closed, teamsUp } from '../../core/battle';
import { botInput } from '../../core/bot';
import subject from './adapter';
import type { Said } from './games';
import type { Setup } from './setups';

/** People who play like bots, but as devices say it: every few steps, and what is pressed when it is pressed */
function people(count: number): (step: number, state: unknown) => Said | undefined {
  const minds: { eyes?: object; tac?: object }[] = Array.from({ length: count }, () => ({})), last: string[] = [];
  return (step, state) => {
    const game = state as Game, seat = step % (count * 2), battle = game.mode === 'battle' ? game.battle : null;
    if (!battle || battle.phase !== 'play' || teamsUp(battle).length < 2) return undefined;
    const w = structuredClone(battle.world), now = Math.floor(seat / 2), said = w.tanks[now]!;
    if (seat % 2 || !said.alive) return undefined;
    Object.assign(said, minds[now]);
    const i = botInput(w, said, 'normal', [], battle.middle, closed(battle)), r = (v: number): number => Math.round(v * 100) / 100;
    minds[now] = { eyes: said.eyes, tac: said.tac } as object;
    const out: Said = [now, r(i.mx), r(i.my), i.aim === null ? null : r(i.aim), i.fire ? 1 : 0, i.mine ? 1 : i.held ? 2 : 0], text = out.join();
    if (text === last[now] && !i.fire && !i.mine) return undefined;
    last[now] = text;
    return out;
  };
}

const PLAYS: Record<string, { seed: number; steps: number; setup: Setup }> = {
  battle: { seed: 22, steps: 850, setup: { mode: 'battle', people: 0, map: 'Market', level: 'normal', clock: 50, seats: ['tiger germany', 't34 usa', 'sherman britain', 'panther germany', 'churchill usa', 'cromwell britain', 'kv1 germany', 'panzer3 usa'] } },
  missions: { seed: 25, steps: 150, setup: { mode: 'campaign', people: 2, mission: 32, skip: 250, seats: ['sherman', 'panther'] } },
  parts: { seed: 26, steps: 1000, setup: { mode: 'campaign', people: 4, mission: 26, skip: 100, seats: ['sherman', 'panther', 'tiger', 'kv1'], parts: [
    { tracks: 3, gun: 2, loader: 1, second: 2, way: 'rockets', hull: 1 }, { tracks: 1, gun: 3, loader: 2, second: 3, way: 'grenades', hull: 2 },
    { tracks: 2, gun: 1, loader: 3, second: 3, way: 'rockets', hull: 3 }, { tracks: 0, gun: 0, loader: 2, second: 1, way: 'grenades', hull: 3 }] } },
  yard: { seed: 2, steps: 2000, setup: { mode: 'campaign', people: 2, drawing: 'yard', skip: 200, seats: ['sherman', 'panther'] } },
  hunt: { seed: 6, steps: 1800, setup: { mode: 'campaign', people: 2, drawing: 'hunt', skip: 100, seats: ['sherman', 'panther'] } },
  sappers: { seed: 3, steps: 900, setup: { mode: 'campaign', people: 2, drawing: 'sappers', skip: 60, seats: ['sherman', 'panther'] } },
  fort: { seed: 3, steps: 1200, setup: { mode: 'campaign', people: 2, drawing: 'fort', skip: 200, seats: ['sherman', 'panther'] } },
  general: { seed: 3, steps: 1800, setup: { mode: 'campaign', people: 2, mission: 40, skip: 400, seats: ['sherman', 'panther'] } },
  finale: { seed: 3, steps: 1100, setup: { mode: 'campaign', people: 4, mission: 40, won: true, skip: 60, seats: ['sherman', 'panther', 'kv1', 'tiger'] } },
  rockets: { seed: 3, steps: 900, setup: { mode: 'battle', people: 2, map: 'Citadel', level: 'hard', skip: 120, seats: ['tiger germany', 'panzer4 usa', 'cromwell germany', 'churchill usa', 'sherman germany', 'kv1 usa'], builds: { 0: { second: 'rocket', armour: true, rocketWait: 2 }, 1: { second: 'straight', armour: true }, 2: { second: 'rocket', armour: true, rocketWait: 2 }, 3: { second: 'straight', magazine: 8 }, 4: { second: 'straight' }, 5: { second: 'rocket', armour: true } } } },
  grenades: { seed: 5, steps: 260, setup: { mode: 'battle', people: 0, map: 'Orchard', level: 'normal', clock: 5, lobs: [[4, 4, 1.1], [15, 9, 1.4], [11, 7.5, 2, true], [6, 12, 2.2, true], [18, 3, 2.6], [10, 5, 3.4]], seats: ['tiger germany', 'panzer4 usa', 'cromwell germany', 'churchill usa'] } },
  launchers: { seed: 7, steps: 900, setup: { mode: 'battle', people: 2, map: 'Hedgerows', level: 'normal', skip: 120, seats: ['tiger germany', 'panzer4 usa', 'cromwell germany', 'churchill usa'], builds: { 0: { second: 'launcher', thrower: 2 }, 1: { second: 'launcher', thrower: 2 }, 2: { second: 'launcher', thrower: 2 }, 3: { second: 'launcher', armour: true, thrower: 2 } } } },
  eight: { seed: 4, steps: 360, setup: { mode: 'battle', people: 8, map: 'Bridgehead', level: 'normal', skip: 60, seats: ['tiger germany', 'panzer4 usa', 'cromwell germany', 'churchill usa', 'sherman germany', 'kv1 usa', 'panther germany', 't34 usa'], builds: { 0: { second: 'rocket' }, 1: { second: 'straight', armour: true }, 4: { armour: true } } } },
  online: { seed: 2, steps: 1080, setup: { mode: 'online', people: 2, map: 'Orchard', level: 'normal', skip: 150, seats: ['panther germany', 'sherman usa', 't34 germany', 'churchill usa'], builds: { 0: { second: 'rocket' }, 1: { armour: true }, 3: { second: 'straight' } } } },
  // Shells that hit the corners of walls while the line is uneven: there they jumped (#50)
  corners: { seed: 13, steps: 700, setup: { mode: 'online', people: 2, map: 'Orchard', level: 'normal', skip: 150, seats: ['panther germany', 'sherman usa', 't34 germany', 'churchill usa'], builds: { 0: { second: 'rocket' }, 1: { armour: true }, 3: { second: 'straight' } } } },
  thrown: { seed: 4, steps: 700, setup: { mode: 'online', people: 2, map: 'Orchard', level: 'normal', skip: 150, seats: ['panther germany', 'sherman usa', 't34 germany', 'churchill usa'], builds: { 0: { second: 'launcher', thrower: 2 }, 1: { second: 'launcher', thrower: 2 }, 3: { second: 'launcher' } } } },
  levers: { seed: 5, steps: 500, setup: { mode: 'battle', people: 0, map: 'Orchard', level: 'normal', skip: 150, shield: 'tank', seats: ['sherman germany', 'cromwell usa', 'tiger germany', 'panzer3 usa'] } },
  turrets: { seed: 5, steps: 500, setup: { mode: 'battle', people: 0, map: 'Orchard', level: 'normal', skip: 150, shield: 'turret', seats: ['sherman germany', 'cromwell usa', 'tiger germany', 'panzer3 usa'] } },
};
export async function recorded(version: string, only: readonly string[] = []): Promise<Record<string, Recording<Said>>> {
  const out: Record<string, Recording<Said>> = {};
  for (const [name, play] of Object.entries(PLAYS)) {
    if (only.length && !only.includes(name)) continue;
    const says = people(play.setup.mode === 'campaign' ? 0 : play.setup.people);
    out[name] = await record(subject, { ...play, version, input: (step, p) => (play.setup.people && play.setup.mode !== 'campaign' ? says(step, p.state()) : undefined) });
  }
  return out;
}
