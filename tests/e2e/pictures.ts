import type { Page } from '@playwright/test';

/** Controllers are read with every picture: until the page has seen how the buttons are now, however slow the machine is */
export const seen = (page: Page): Promise<void> => page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); }));
