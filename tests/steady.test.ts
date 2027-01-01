/**
 * Nothing in the picture goes back and forth, jumps, flickers, or is suddenly there or gone. Screens show 60, 75, 144 or 165 pictures
 * per second and the rules know 60, so whatever is taken from a step and not blended comes in jumps. What is looked at:
 * tools/check/adapter.ts, what is fine and what is known: tools/check/fine.ts. The same from the command line: npm run look
 */
import { readdirSync } from 'node:fs';
import { check, compare, textOf } from 'couchgames-sdk/check';
import { expect, test, vi } from 'vitest';
import subject from '../tools/check/adapter';

vi.mock('three', async (original) => ({ ...(await original<object>()), WebGLRenderer: (await import('../tools/check/pretended')).WebGLRenderer }));

test('every recorded game is looked at', () => {
  expect(Object.keys(subject.plays).sort()).toEqual(readdirSync(new URL('./plays', import.meta.url)).map((name) => name.replace('.json', '')).sort());
});

test('nothing looks wrong at any picture rate', async () => {
  const report = await check(subject);
  expect(report.findings.length, textOf(report, subject)).toBe(0);
}, 240_000);

test('a recorded game plays the same again', async () => {
  for (const [name, play] of Object.entries(subject.plays)) expect(await compare(subject, subject, play), name).toBeNull();
}, 60_000);
