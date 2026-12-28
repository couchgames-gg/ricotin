// The moving picture of the second round: node tools/look/film.mjs <data folder> <out folder>
// Needs the pictures of "jobs2.mjs ... moving" in assets/, and ffmpeg.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { serve } from './serve.mjs';
import { LONG, RATE } from './moment.js';

const [data, out] = process.argv.slice(2), { at, close } = await serve(data), frames = `${data}/frames`;
mkdirSync(frames, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 0.5 });
page.on('pageerror', (e) => { console.error(String(e)); process.exitCode = 1; });
await page.goto(`${at}/page.html?look=c2&page=moving`);
await page.waitForSelector('body[data-ready]');
for (let i = 0; i < LONG * RATE; i++) {
  await page.evaluate((t) => window.at(t), i / RATE);
  await page.screenshot({ path: `${frames}/${String(i).padStart(3, '0')}.png` });
}
await browser.close();
close();
const from = ['-y', '-loglevel', 'error', '-framerate', String(RATE), '-i', `${frames}/%03d.png`, '-threads', '4'];
execFileSync('ffmpeg', [...from, '-c:v', 'libx264', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${out}/ricotin-c2-moving.mp4`]);
execFileSync('img2webp', ['-loop', '0', '-lossy', '-q', '72', '-m', '4', '-d', String(Math.round(1000 / RATE)), ...Array.from({ length: LONG * RATE }, (_, i) => `${frames}/${String(i).padStart(3, '0')}.png`), '-o', `${out}/ricotin-c2-moving.webp`]);
