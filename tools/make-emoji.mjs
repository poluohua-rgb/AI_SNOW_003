// One-off helper: rasterises the emoji used by the ad from the system Noto Color Emoji font
// so the page does not depend on which emoji font a viewer has installed.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const chrome = process.env.CHROME_PATH || '/usr/local/bin/google-chrome';
const list = { persevere: '😣', devil: '😈', starstruck: '🤩', astonished: '😲', scream: '😱' };
const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 220, height: 220, deviceScaleFactor: 1 });
for (const [name, ch] of Object.entries(list)) {
  await page.setContent(`<body style="margin:0;background:transparent"><div id="e" style="width:200px;height:200px;display:flex;align-items:center;justify-content:center;font:160px 'Noto Color Emoji'">${ch}</div></body>`);
  const el = await page.$('#e');
  await el.screenshot({ path: `public/assets/emoji/${name}.png`, omitBackground: true });
}
await browser.close();
console.log(fs.readdirSync('public/assets/emoji'));
