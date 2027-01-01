/** The paper maps on the table: every mission and every map of a battle has its own, the same for everybody, and it fits what stands there. How well things are seen on them: tests/e2e/land.spec.ts. */
import { describe, expect, it, vi } from 'vitest';
import { ARENAS, arena } from '../core/arenas';
import { drawn, drawnMissions } from '../core/campaign/index';
import { mission } from '../core/levels';
import { BOOK, COLS, EMPTY, INK, ROWS, SUGAR } from '../core/map';
import type { Frame } from '../core/frame';
import { landKey, landOf, type Land } from '../look/land';
import { REGIONS, regionOf } from '../look/plain';
import { nextKey, Sheets } from '../look/setting-table-sheets';
import { Kept } from '../look/setting-util';

const KEYS = [...drawnMissions().map(String), ...ARENAS.map((a) => a.name)];
const gridOf = (key: string): number[] => drawn(Number(key), 1)?.grid ?? arena(ARENAS.findIndex((a) => a.name === key)).grid;
const told = (land: Land): string => JSON.stringify({ ...land, key: '', seed: 0, high: [land.high(3, 4), land.high(15.5, 9.2)] });
const tileAt = (grid: readonly number[], x: number, y: number): number => grid[Math.min(ROWS - 1, Math.max(0, Math.floor(y))) * COLS + Math.min(COLS - 1, Math.max(0, Math.floor(x)))]!;
const frame = (f: Partial<Frame>): Frame => ({ phase: 'play', t: 0, mission: 1, last: 100, lives: 1, foes: 1, grid: '0'.repeat(COLS * ROWS), tanks: [], shells: [], mines: [], events: [], ...f });

describe('which country', () => {
  it('has another one for every mission and every map of a battle', () => {
    expect(new Set(KEYS.map((k) => told(landOf(k)!))).size).toBe(64);
  });
  it('is always the same one', () => { for (const k of KEYS) expect(told(landOf(k)!)).toBe(told(landOf(k)!)); });
  it('has a region for each chapter, and goes through them again after the last mission', () => {
    expect([1, 10, 11, 20, 21, 30, 31, 40, 41, 51, 61, 71, 81].map(regionOf)).toEqual(['farm', 'farm', 'river', 'river', 'winter', 'winter', 'coast', 'coast', ...REGIONS, 'farm']);
    expect(new Set(ARENAS.map((a) => landOf(a.name)!.region))).toEqual(new Set(REGIONS));
  });
  it('is the same for somebody who comes in when the cubes are gone', () => {
    const grid = mission(47, 2, { rng: 5 }).grid, later = grid.map((t) => (t === SUGAR ? EMPTY : t));
    expect(told(landOf('47', later.join(''))!)).toBe(told(landOf('47', grid.join(''))!));
    expect(landOf('47')).toBeNull();
  });
  it('is named by the number or the map alone, and the last lap keeps the one that lies there', () => {
    expect(landKey(frame({ mission: 7 }))).toBe('7');
    expect(landKey(frame({ mission: 2, battle: { map: 'Lakes' } as Frame['battle'] }))).toBe('Lakes');
    expect(landKey(frame({ mission: 40, phase: 'finale' }))).toBeNull();
  });
});

describe('what stands on the map', () => {
  it('has roads in the passages: hardly any of them lies under a block', () => {
    const under = KEYS.map((k) => { const land = landOf(k)!, grid = gridOf(k), points = land.roads.flat(); return points.filter(([x, y]) => tileAt(grid, x, y) === BOOK).length / points.length; });
    expect(under.reduce((a, b) => a + b, 0) / under.length).toBeLessThan(0.1);
  });
  it('has a lake where the ink is, and houses only on free tiles next to a block', () => {
    for (const k of KEYS) {
      const land = landOf(k)!, grid = gridOf(k);
      expect(land.lake, k).toEqual(grid.flatMap((t, i) => (t === INK ? [i] : [])));
      for (const h of land.houses) {
        const c = Math.floor(h.x), r = Math.floor(h.y);
        expect(grid[r * COLS + c], k).not.toBe(BOOK);
        expect([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, y]) => c + x! >= 0 && c + x! < COLS && grid[(r + y!) * COLS + c + x!] === BOOK), k).toBe(true);
      }
    }
  });
  it('has rivers and roads that run off the sheet and do not end in the middle of it', () => {
    for (const k of KEYS) for (const way of [...landOf(k)!.roads, ...landOf(k)!.water.slice(0, 1).map((w) => w.way)])
      for (const [x, y] of [way[0]!, way[way.length - 1]!]) expect(x < 0 || y < 0 || x > COLS || y > ROWS, `${k}: ${x} ${y}`).toBe(true);
  });
});

describe('when they are drawn', () => {
  const painter: object = new Proxy({}, { get: (_, name) => (String(name).startsWith('create') ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  const make = () => {
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => painter }) });
    const shown: object[] = [], ready: object[] = [], sheets = new Sheets(1024, new Kept(), (t) => shown.push(t), (t) => ready.push(t));
    return { shown, ready, sheets };
  };
  it('has the next one ready before its mission begins, and draws none twice', () => {
    const { shown, ready, sheets } = make();
    sheets.push(frame({ mission: 1, phase: 'card' }));
    expect([sheets.drawn, shown.length]).toEqual([1, 1]);
    sheets.push(frame({ mission: 1, phase: 'clear', t: 0.2 }));
    expect(sheets.drawn).toBe(1);
    for (let i = 0; i < 20; i++) { sheets.push(frame({ mission: 1, phase: 'pick', t: i / 60 })); sheets.update(); }
    expect([sheets.drawn, shown.length, ready.length]).toEqual([2, 1, 2]);
    for (let tries = 0; tries < 3; tries++) for (const phase of ['card', 'play', 'down'] as const) { sheets.push(frame({ mission: 2, phase })); sheets.update(); }
    expect([sheets.drawn, shown.length, ready.length]).toEqual([2, 2, 2]);
  });
  it('does not stop for a mission that nobody could foresee', () => {
    const { shown, sheets } = make();
    sheets.push(frame({ mission: 47, grid: mission(47, 2, { rng: 5 }).grid.join('') }));
    sheets.push(frame({ mission: 2, battle: { map: 'Lakes' } as Frame['battle'] }));
    expect([sheets.drawn, shown.length]).toEqual([3, 3]);
  });
  it('knows what comes next', () => {
    expect(nextKey(frame({ mission: 12, phase: 'pick' }))).toBe('13');
    expect(nextKey(frame({ mission: 12, phase: 'play' }))).toBeNull();
    expect(nextKey(frame({ mission: 40, phase: 'pick' }))).toBeNull();
    expect(nextKey(frame({ mission: 12, last: 12, phase: 'clear', t: 2 }))).toBeNull();
  });
});
