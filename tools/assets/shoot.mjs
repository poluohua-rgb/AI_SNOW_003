// Screenshots a page served by the dev server: node tools/assets/shoot.mjs <path?query> <out.png> [w] [h]
// Prints window.__dims when the page sets it.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [, , pathq, out, w = 1600, h = 700] = process.argv;
const chrome = ['/usr/local/bin/google-chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
const b = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: Number(w), height: Number(h) });
p.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
await p.goto(`http://127.0.0.1:5173${pathq}`, { waitUntil: 'networkidle0' });
await p.waitForFunction(() => window.__ready, { timeout: 120000 });
await p.screenshot({ path: out });
const dims = await p.evaluate(() => window.__dims || null);
if (dims) console.log(JSON.stringify(dims));
await b.close();
