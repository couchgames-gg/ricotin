import { describe, expect, it } from 'vitest';
import { decodeInput, encodeInput, quantize, toDevice, toServer } from '../net/protocol';
import { decodeSnapshot, encodeFast, encodeSnapshot, fastOf, frameOfParts, slowOf, type Flight } from '../net/snapshot';
import { campaign, coreOf, fight, frameOf, step, worldOf, type Game } from '../app/game';
import { fresh, toBattle, toRun } from '../app/setup-model';
import { buildAt } from '../core/upgrades';
import { WAITING, WARNING, type Frame } from '../core/frame';
import { KINDS, MINE, built } from '../core/content';
import { NOBODY, armoured, buildOf, lob } from '../core/world';
import { claim, groupOfAll, VISIT } from './net-harness';

const hello = { t: 'hi', v: 'rules-1', visit: VISIT, seats: claim('p1'), group: groupOfAll(['p1', 'p2']) };

/** Numbers are sent in hundredths and angles in 65536 steps */
function near(a: unknown, b: unknown, path: string): void {
  if (typeof a === 'number' && typeof b === 'number') {
    const turned = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    expect(Math.min(Math.abs(a - b), turned), path).toBeLessThan(0.011);
    return;
  }
  if (a && typeof a === 'object') {
    expect(Object.keys(b as object).sort(), path).toEqual(Object.keys(a).sort());
    for (const [k, v] of Object.entries(a)) near(v, (b as Record<string, unknown>)[k], `${path}.${k}`);
    return;
  }
  expect(b, path).toBe(a);
}

function trip(g: Game): { sent: Frame; back: Frame; bytes: number } {
  const world = worldOf(g), flights = world.shells.map((s): Flight => ({ speed: Math.hypot(s.vx, s.vy), left: s.left }));
  const sent = frameOf(g), builds = coreOf(g).seats.map((_, i) => buildAt(coreOf(g), i));
  const data = encodeSnapshot(42, sent.events, encodeFast(fastOf(sent, 5, 1, flights)));
  const s = decodeSnapshot(data)!;
  expect(s.ack).toBe(42);
  const slow = JSON.parse(JSON.stringify(slowOf(sent, builds)));
  return { sent, back: frameOfParts(slow, s, s.events), bytes: data.length };
}

describe('snapshots', () => {
  it('bring everything of the drawn maps: boxes, bosses, posts, shields, announcements and mines that lie there', () => {
    const r = toRun(3, 2, fresh(), 6), g = campaign(r), w = r.world;
    while (r.phase !== 'play') step(g);
    w.boxes!.push({ id: 900, x: 5.5, y: 6.25 });
    w.mines.push({ id: 901, owner: NOBODY, x: 12.5, y: 1.5, t: MINE.fuse, age: 0 });
    delete w.tanks[0]!.post;
    Object.assign(w.tanks[0]!, { kind: 'giant', size: 1.7, hits: 2, wind: 0.5 });
    Object.assign(w.tanks[1]!, { kind: 'twin', hits: 0, down: 3.2 });
    const { sent, back } = trip(g);
    near(sent, back, 'frame');
    expect(back).toMatchObject({ boxes: [[900, 5.5, 6.25]], bosses: [{ kind: 'giant', hits: 2, most: KINDS.giant.boss.hits + KINDS.giant.boss.crew }, { kind: 'twin', back: 4 }] });
    expect(back.tanks.slice(0, 3).map((t) => t[6])).toEqual([WARNING, WAITING, sent.tanks[2]![6]]);
    expect(back.armoured).toContain(0);
    expect(back.mines[back.mines.length - 1]![3]).toBe(2);
  });
  it('bring how far everybody has built their tank, every plate of a shield and three grenades at once', () => {
    const r = toRun(3, 2, fresh(), 24), g = campaign(r);
    r.builds = [built('sherman', { tracks: 3, gun: 2, loader: 1, second: 3, way: 'grenades', hull: 3 }), built('sherman', { tracks: 0, gun: 3, loader: 2, second: 2, way: 'rockets', hull: 1 })];
    while (r.phase !== 'play') step(g);
    for (const t of r.world.tanks) if (t.seat >= 0) { t.build = r.builds[t.seat]!; Object.assign(t, armoured(t.build)); }
    for (let i = 0; i < 3; i++) lob(r.world, 100, { x: 9 + i, y: 7 }, { time: 1 });
    const { sent, back } = trip(g);
    near(sent, back, 'frame');
    expect(back.kit!.map((k) => k!.parts)).toEqual(r.builds.map((b) => b!.parts));
    expect([back.spare, back.lobs!.length]).toEqual([[100], 3]);
  });
  it('give back the frame of a battle and of a campaign, moment by moment', () => {
    const games: Game[] = [fight(toBattle(3, 1, { ...fresh(), bots: [{ tank: 'tiger', team: 'usa', level: 'hard' }, { tank: 'kv1', team: 'germany', level: 'hard' }, { tank: 't34', team: 'usa', level: 'hard' }] })), campaign(toRun(9, 2, { ...fresh(), tanks: ['tiger', 'sherman'] }, 14))];
    // One with missiles, that load and fly
    const missiles = fight(toBattle(5, 1, { ...fresh(), bots: [{ tank: 'tiger', team: 'usa', level: 'hard' }] }));
    for (const x of worldOf(missiles).tanks) x.build = { ...buildOf(x), second: 'rocket' };
    games.push(missiles);
    for (const g of games) {
      let shells = 0;
      for (let i = 1; i <= 900; i++) {
        const s = coreOf(g).seats[0]!;
        s.input = { mx: Math.cos(i / 50), my: Math.sin(i / 70), aim: i / 30, fire: i % 20 === 0, mine: i % 200 === 0 };
        step(g);
        if (i % 3) continue;
        const { sent, back } = trip(g);
        shells += sent.shells.length;
        // JSON drops keys that are undefined
        // Nobody wants the turret anywhere: that is not sent, and means the same
        if (sent.wanted?.every((v) => v === null)) delete sent.wanted;
        near(JSON.parse(JSON.stringify(sent)), JSON.parse(JSON.stringify(back)), 'frame');
      }
      expect(shells).toBeGreaterThan(0);
    }
  });
});

describe('what a device sends', () => {
  it('takes what our page sends', () => {
    expect(toServer(JSON.stringify(hello))).toEqual(hello);
    for (const m of [{ t: 'start' }, { t: 'again' }, { t: 'stop' }, { t: 'pause', on: true }, { t: 'pick', seat: 0, index: 2 }, { t: 'unpick', seat: 1 }, { t: 'ready', person: 'p1', on: true }, { t: 'resume', mode: 'battle' }, { t: 'choice', person: 'p1', tank: 'tiger', team: 'usa' }, { t: 'group', group: groupOfAll(['p1']) }])
      expect(toServer(JSON.stringify(m))).toEqual(m);
    const settings = toServer(JSON.stringify({ t: 'settings', mode: 'battle', setup: { wins: 99, map: 'constructor', tanks: ['nope'], extra: 1 } }));
    expect(settings).toEqual({ t: 'settings', mode: 'battle', setup: { ...fresh(), tanks: ['sherman'] } });
  });

  it('drops everything that is wrong', () => {
    const wrong: unknown[] = [
      null, 1, 'x', [], {}, { t: 'nothing' }, { t: 'constructor' }, { t: '__proto__' }, { t: 'pick', seat: -1, index: 0 }, { t: 'unpick', seat: 8 }, { t: 'ready', person: 'p1' }, { t: 'ready', person: '', on: true }, { t: 'pick', seat: 0.5, index: 0 }, { t: 'pick', seat: 0, index: 1e9 }, { t: 'pause', on: 'yes' },
      { ...hello, visit: 'short' }, { ...hello, seats: [] }, { ...hello, seats: claim('p1', 'p1') }, { ...hello, seats: claim('p9') }, { ...hello, seats: [{ person: 'p1', key: 'x' }] },
      { ...hello, seats: claim('p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9') }, { ...hello, group: { revision: -1, host: 'p1', people: [] } }, { ...hello, group: { revision: 1, host: 'p1', people: Array.from({ length: 17 }, (_, i) => ({ id: `a${i}`, here: true })) } },
      { ...hello, group: { revision: 1, host: 'p1', people: [{ id: 'p1', here: true }, { id: 'p1', here: true }] } }, { t: 'resume', mode: 'x' }, { t: 'settings', mode: 'battle', setup: 3 },
    ];
    for (const m of wrong) expect(toServer(JSON.stringify(m)), JSON.stringify(m)).toBeNull();
    expect(toServer('{"t":"start"')).toBeNull();
    expect(toServer(`{"t":"start","x":"${'a'.repeat(5000)}"}`)).toBeNull();
  });

  it('rounds inputs the same way on both sides', () => {
    const input = quantize({ mx: 0.3, my: -0.7, aim: -2.5, fire: true, mine: false });
    expect(decodeInput(encodeInput({ seq: 7, seats: [{ seat: 3, input }] }))).toEqual({ seq: 7, seats: [{ seat: 3, input }] });
    expect(quantize({ mx: 9, my: NaN, aim: Infinity, fire: false, mine: true })).toEqual({ mx: 1, my: 0, aim: null, fire: false, mine: true });
    const good = encodeInput({ seq: 1, seats: [{ seat: 0, input }] });
    expect(decodeInput(good.slice(0, -1))).toBeNull();
    expect(decodeInput(Uint8Array.of(...good, 0))).toBeNull();
  });

  it('survives noise without throwing', () => {
    let seed = 5;
    const random = (n: number) => (seed = (seed * 48271) % 0x7fffffff) % n;
    const g = fight(toBattle(3, 2, fresh()));
    for (let i = 0; i < 400; i++) { coreOf(g).seats.forEach((s) => { s.input.fire = true; }); step(g); }
    const good = encodeSnapshot(1, [['boom', 1, 2, 3, 0.8]], encodeFast(fastOf(frameOf(g), 1, 1, worldOf(g).shells.map(() => ({ speed: 1, left: 1 })))));
    const parts = ['{', '}', '[', ']', '"', ':', ',', 't', 'hi', 'seats', 'null', '1e999', '__proto__', 'group', 'people', 'id', ' '];
    for (let i = 0; i < 20_000; i++) {
      const noise = Uint8Array.from({ length: random(80) }, () => random(256));
      if (noise.length) noise[0] = 1 + (i % 2);
      decodeInput(noise);
      decodeSnapshot(noise);
      const bent = good.slice(0, random(good.length + 1));
      for (let k = 0; k < 3 && bent.length; k++) bent[random(bent.length)] = random(256);
      decodeSnapshot(bent);
      const text = Array.from({ length: random(20) }, () => parts[random(parts.length)]).join('');
      toServer(text);
      toDevice(text);
      // A message of ours with one value swapped
      const broken: Record<string, unknown> = { ...hello };
      broken[['v', 'visit', 'seats', 'group', 't'][random(5)]!] = [null, -1, 'x', [], {}, [null], [[1]], 1e308][random(8)];
      expect(() => toServer(JSON.stringify(broken))).not.toThrow();
    }
  });
});
