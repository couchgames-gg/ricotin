// Pictures side by side: node tools/look/sheet.mjs <out.png> <width> <columns> <background> <picture ...>
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const [out, width, columns, background, ...files] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu'] }), page = await browser.newPage({ viewport: { width: Number(width), height: 100 } });
const cells = files.map((f) => `<img src="data:image/png;base64,${readFileSync(f).toString('base64')}">`).join('');
await page.setContent(`<body style="margin:0;padding:12px;background:${background};display:grid;grid-template-columns:repeat(${columns},1fr);grid-gap:12px"><style>img{width:100%;display:block}</style>${cells}`);
await page.waitForFunction(() => Array.from(document.images).every((i) => i.complete));
await page.screenshot({ path: out, fullPage: true });
await browser.close();
