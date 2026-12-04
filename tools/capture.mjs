// Renders the ad frame by frame in headless Chrome and writes PNG frames.
// Usage: node tools/capture.mjs --out <dir> [--url http://127.0.0.1:5173/] [--times 0,1.5,3] [--fps 30]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const out = arg('out', 'out/frames');
const url = arg('url', 'http://127.0.0.1:5173/');
const fps = Number(arg('fps', 30));
const duration = Number(arg('duration', 37.0));
const chrome =
  process.env.CHROME_PATH ||
  ['/usr/local/bin/google-chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => fs.existsSync(p));

let times = arg('times', null);
if (times) times = times.split(',').map(Number);
else {
  times = [];
  for (let i = 0; i < Math.round(duration * fps); i++) times.push(i / fps);
}

fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--hide-scrollbars', '--force-device-scale-factor=1', '--font-render-hinting=none'],
});
const page = await browser.newPage();
await page.setViewport({ width: 720, height: 900, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
page.on('console', (m) => {
  if (m.type() === 'error') console.error('CONSOLE', m.text());
});
const join = url.includes('?') ? '&' : '?';
await page.goto(`${url}${join}capture=1`, { waitUntil: 'networkidle0' });
await page.evaluate(() => window.__ready);

const named = process.argv.includes('--times');
const t0 = Date.now();
for (let i = 0; i < times.length; i++) {
  const t = times[i];
  await page.evaluate((tt) => window.__seek(tt), t);
  const name = named ? `t_${t.toFixed(3)}.png` : `${String(i + 1).padStart(4, '0')}.png`;
  await page.screenshot({ path: path.join(out, name), clip: { x: 0, y: 0, width: 720, height: 900 } });
  if (!named && i % 100 === 0) console.log(`frame ${i + 1}/${times.length} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
await browser.close();
console.log(`wrote ${times.length} frames to ${out}`);
