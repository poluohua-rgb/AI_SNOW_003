// Prints screen boxes of director objects at reference frames: node tools/assets/boxes.mjs 16:main,red,bear1 880:tower,furnaceO
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const chrome = ['/usr/local/bin/google-chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
const b = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 720, height: 900 });
p.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
await p.goto('http://127.0.0.1:5173/tools/assets/harness/', { waitUntil: 'networkidle0' });
await p.waitForFunction(() => window.__ready, { timeout: 120000 });
await p.evaluate(() => window.__ready);
const out = {};
for (const spec of process.argv.slice(2)) {
  const [f, names] = spec.split(':');
  out[f] = await p.evaluate((t, n) => { window.__seek(t); return (false ? window.__boxes(n) : window.__masks(n)); }, (Number(f) - 1) / 30, names.split(','));
  if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/${f}.png` });
}
console.log(JSON.stringify(out, null, 0));
await b.close();
