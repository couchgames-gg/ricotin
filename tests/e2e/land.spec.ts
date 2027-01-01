/**
 * Every paper map as it is really drawn: what has to be seen is seen on it about as well as on the one map there was before, also by
 * somebody who mixes up red and green, and none is busier. What is compared and how: land-seen.ts.
 */
import { expect, test } from '@playwright/test';
import type { Result } from './land-seen';

/** What the map before had, measured the same way, for the usual eye, the one without red and the one without green */
const BEFORE: Record<string, readonly [number, number, number]> = {
  'tank sherman': [0.384, 0.393, 0.382],
  'tank t34': [0.391, 0.366, 0.386],
  'tank tiger': [0.358, 0.351, 0.361],
  'tank panzer3': [0.236, 0.249, 0.229],
  'tank panzer4': [0.289, 0.293, 0.286],
  'tank panther': [0.352, 0.364, 0.346],
  'tank churchill': [0.441, 0.434, 0.442],
  'tank cromwell': [0.357, 0.354, 0.356],
  'tank kv1': [0.213, 0.212, 0.212],
  'enemy shield': [0.298, 0.282, 0.303],
  'enemy rocketeer': [0.292, 0.310, 0.279],
  'enemy supply': [0.204, 0.205, 0.206],
  'enemy giant': [0.391, 0.416, 0.374],
  'enemy twin': [0.390, 0.391, 0.393],
  'enemy fort': [0.350, 0.340, 0.350],
  'enemy general': [0.456, 0.452, 0.459],
  'enemy flea': [0.313, 0.305, 0.236],
  'enemy kite': [0.206, 0.207, 0.207],
  'enemy toad': [0.339, 0.330, 0.336],
  'enemy mole': [0.275, 0.291, 0.250],
  'enemy cracker': [0.373, 0.405, 0.325],
  'coat silver': [0.176, 0.176, 0.176],
  'coat gold': [0.224, 0.232, 0.222],
  'coat night': [0.514, 0.508, 0.519],
  'ring 1': [0.444, 0.428, 0.456],
  'ring 2': [0.382, 0.376, 0.366],
  'ring 3': [0.392, 0.391, 0.395],
  'ring 4': [0.430, 0.425, 0.371],
  'ring 5': [0.372, 0.326, 0.352],
  'ring 6': [0.463, 0.461, 0.460],
  'ring 7': [0.386, 0.373, 0.356],
  'ring 8': [0.395, 0.397, 0.394],
  shell: [0.197, 0.203, 0.194],
  mine: [0.357, 0.352, 0.357],
  'striped mines': [0.373, 0.366, 0.377],
  'red barrel': [0.335, 0.371, 0.283],
  'aim of an enemy': [0.273, 0.280, 0.161],
  'blast ring': [0.153, 0.163, 0.127],
};
/** A little less is fine where another paper is closer to one colour and further from another */
const AS_GOOD = 0.87;
/** The map before had 0.046 */
const BUSY = 0.056;

test('tanks, shells, mines and rings are seen on all 64 maps', async ({ page }) => {
  await page.goto('/?blind');
  const results = await page.evaluate(async (from) => ((await import(from)) as { all(): { results: Result[] } }).all().results, '/tests/e2e/land-seen.ts');
  expect(results).toHaveLength(64);
  const bad = results.flatMap(({ key, apart, busy }) => [
    ...(busy > BUSY ? [`${key}: busy ${busy.toFixed(3)}`] : []),
    ...Object.values(apart).flatMap((eye, n) => Object.entries(eye).flatMap(([thing, far]) => (far < BEFORE[thing]![n]! * AS_GOOD ? [`${key}: ${thing}, eye ${n + 1}: ${far.toFixed(3)} instead of ${BEFORE[thing]![n]}`] : []))),
  ]);
  expect(bad).toEqual([]);
});
