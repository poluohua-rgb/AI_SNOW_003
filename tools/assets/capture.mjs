// Renders beauty + category-ID frames from the texture harness at every frame named in regions.json.
// Usage: node tools/assets/capture.mjs --out /tmp/as/run1 [--url http://127.0.0.1:5173] [--off]
// Frame numbers are 1-based reference frames: frame n is rendered at t = (n - 1) / 30.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const out = arg('out', '/tmp/as/run');
const url = arg('url', 'http://127.0.0.1:5173');
const off = process.argv.includes('--off');
const regions = JSON.parse(fs.readFileSync(new URL('./regions.json', import.meta.url)));
const frames = [...new Set(Object.entries(regions).filter(([k]) => !k.startsWith('_')).flatMap(([, r]) => r.ref.map((x) => x[0])))].sort((a, b) => a - b);
const chrome =
  process.env.CHROME_PATH ||
  ['/usr/local/bin/google-chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));

fs.mkdirSync(path.join(out, 'beauty'), { recursive: true });
fs.mkdirSync(path.join(out, 'id'), { recursive: true });
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--hide-scrollbars', '--force-device-scale-factor=1'],
});
const page = await browser.newPage();
await page.setViewport({ width: 720, height: 900, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
page.on('console', (m) => m.type() === 'error' && console.error('CONSOLE', m.text()));
await page.goto(`${url}/tools/assets/harness/${off ? '?off=1' : ''}`, { waitUntil: 'networkidle0' });
await page.waitForFunction(() => window.__ready, { timeout: 120000 });
await page.evaluate(() => window.__ready);
fs.writeFileSync(path.join(out, 'cats.json'), JSON.stringify(await page.evaluate(() => window.__cats)));
const clip = { x: 0, y: 0, width: 720, height: 900 };
for (const f of frames) {
  const name = `${String(f).padStart(4, '0')}.png`;
  await page.evaluate((t) => window.__seek(t), (f - 1) / 30);
  await page.screenshot({ path: path.join(out, 'beauty', name), clip });
  await page.evaluate(() => window.__id(true));
  await page.screenshot({ path: path.join(out, 'id', name), clip });
}
await browser.close();
console.log(`wrote ${frames.length} frames to ${out}`);
