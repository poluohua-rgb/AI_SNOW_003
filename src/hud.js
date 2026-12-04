import { clamp, ramp, lerp, easeOut, backOut, hash, kf, linear } from './util.js';

const A = `${import.meta.env.BASE_URL}assets/`;

export const WOOD_ICON = `
<svg viewBox="5 8 54 48" class="ic">
  <g transform="rotate(22 32 32)">
    <rect x="6" y="15" width="46" height="34" rx="14" fill="#fff"/>
    <ellipse cx="47" cy="32" rx="14" ry="19" fill="#fff"/>
    <rect x="9" y="18" width="40" height="28" rx="11" fill="#88594c"/>
    <path d="M12 26h30M12 38h30" stroke="#6a4030" stroke-width="3" stroke-linecap="round"/>
    <path d="M14 21h24" stroke="#c48458" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="47" cy="32" rx="11" ry="16" fill="#6d4128"/>
    <ellipse cx="47.5" cy="32" rx="8.5" ry="13" fill="#e6db7a"/>
    <ellipse cx="47.5" cy="32" rx="4.5" ry="7.5" fill="none" stroke="#c9a44a" stroke-width="2"/>
  </g>
</svg>`;

export const MEAT_ICON = `
<svg viewBox="0 0 64 64" class="ic">
  <path d="M33 0C20 8 6 20 8 36c2 18 16 28 32 26 18-2 26-16 24-32C62 12 46 2 33 0z" fill="#fff"/>
  <path d="M33 5C22 12 14 22 16 34c1 4 6 3 9-2 5-8 14-10 24-5 2-8 0-16-6-20-6-3-16-4-27-2z" fill="#f3cfc2"/>
  <path d="M36 24c-9 3-14 14-10 24 4 9 16 12 26 6 9-6 10-18 4-24-5-5-13-8-20-6z" fill="#d04540"/>
  <path d="M30 32c6-4 12-1 14 4" stroke="#f8e6de" stroke-width="2.2" fill="none" stroke-linecap="round"/>
  <circle cx="36" cy="40" r="5" fill="#6a3c36"/>
  <circle cx="36" cy="40" r="2.4" fill="#f6eee6"/>
</svg>`;

const LETTERS_TOP = [[0, 118], [118, 171], [171, 195], [195, 244], [244, 294], [294, 346], [346, 410], [410, 483]];
const LETTERS_BOT = [[100, 156], [156, 199], [199, 242], [242, 284], [284, 304], [304, 345], [345, 389], [389, 440]];
// order in which the top-row letters pop in (matches the reference: E, I first, W last)
const TOP_ORDER = [7, 1, 3, 2, 0, 4, 6, 5];

const fmt = (n) => String(Math.round(n));
export const EMOJI_NAMES = ['persevere', 'devil', 'starstruck', 'astonished', 'scream'];

export class Hud {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <div id="dyn"></div>
      <div id="emos">${EMOJI_NAMES.map((n) => `<img class="emo" data-n="${n}" src="${A}emoji/${n}.png" draggable="false">`).join('')}</div>
      <div id="wm"><img src="${A}logo.png" draggable="false"></div>
      <div id="wood" class="counter"><div class="pill"><span class="num">0</span></div>${WOOD_ICON}</div>
      <div id="meat" class="counter"><div class="pill"><span class="num">0</span></div>${MEAT_ICON}</div>
      <svg id="gauge" viewBox="0 0 720 900">
        <defs>
          <radialGradient id="bulb" cx="0.4" cy="0.35" r="0.75">
            <stop offset="0" stop-color="#4f8dff"/><stop offset="1" stop-color="#0d3be6"/>
          </radialGradient>
          <filter id="flake" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="0.8" result="b"/>
            <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        </defs>
        <rect x="657" y="238" width="14" height="370" rx="7" fill="rgba(126,134,144,0.84)"/>
        <rect x="656.2" y="242" width="1.4" height="360" rx="0.7" fill="rgba(255,255,255,0.82)"/>
        <rect id="gfill" x="658.5" y="540" width="11" height="80" fill="#0c25f7"/>
        <g id="gticks"></g>
        <g id="gicicles"></g>
        <circle cx="663" cy="622" r="33" fill="#d9ecff"/>
        <circle id="gbulb" cx="663" cy="622" r="29.5" fill="url(#bulb)"/>
        <text id="gtext" x="663" y="628" text-anchor="middle">-94</text>
        <g id="gmark" filter="url(#flake)">
          <circle r="8" fill="#8ef6ff" opacity="0.55"/>
          <g stroke="#f4fdff" stroke-width="1.7" stroke-linecap="round">
            <path d="M0-7.5V7.5M-6.5-3.7L6.5 3.7M-6.5 3.7L6.5-3.7"/>
            <path d="M0-7.5l-1.6 2M0-7.5l1.6 2M0 7.5l-1.6-2M0 7.5l1.6-2" fill="none" stroke-width="1.15"/>
          </g>
        </g>
      </svg>
      <canvas id="white" width="720" height="900"></canvas>
      <canvas id="frost" width="720" height="900"></canvas>
      <div id="end">
        <svg id="lip" viewBox="0 0 720 900"><path id="snowbank" fill="#d5e4f0"/><path id="cliff" fill="#70565b" fill-opacity="0.5"/><g id="specks" fill="#f7fbff"></g></svg>
        <div id="logo"></div>
        <img id="playfree" src="${A}playfree.png" draggable="false">
        <div id="search"><img src="${A}search-blank.png" draggable="false"><div id="typed"><img src="${A}search-full.png" draggable="false"></div></div>
        <img id="b1" class="badge" src="${A}badge-appstore.png" draggable="false">
        <img id="b2" class="badge" src="${A}badge-googleplay.png" draggable="false">
      </div>`;
    const $ = (s) => root.querySelector(s);
    this.dyn = $('#dyn');
    this.emos = {};
    root.querySelectorAll('#emos img').forEach((im) => (this.emos[im.dataset.n] = im));
    this.wm = $('#wm');
    this.wood = $('#wood');
    this.meat = $('#meat');
    this.woodNum = this.wood.querySelector('.num');
    this.meatNum = this.meat.querySelector('.num');
    this.gauge = $('#gauge');
    this.gfill = $('#gfill');
    this.gtext = $('#gtext');
    this.gmark = $('#gmark');
    this.white = $('#white');
    this.frost = $('#frost');
    this.end = $('#end');
    this.playfree = $('#playfree');
    this.search = $('#search');
    this.typed = $('#typed');
    this.b1 = $('#b1');
    this.b2 = $('#b2');

    let ticks = '';
    for (let i = 0; i < 24; i++) {
      const y = 263 + i * 13.4;
      const w = i % 5 === 0 ? 16 : 10;
      ticks += `<rect x="680" y="${y.toFixed(1)}" width="${w}" height="2.4" rx="1.2" fill="#fff"/>`;
    }
    $('#gticks').innerHTML = ticks;
    // Small snow puffs under the bulb, the size the reference shows.
    $('#gicicles').innerHTML = `
      <ellipse cx="642" cy="644" rx="15" ry="11" fill="#fff"/>
      <ellipse cx="684" cy="645" rx="15" ry="10" fill="#fff"/>
      <ellipse cx="663" cy="652" rx="22" ry="9" fill="#fff"/>
      <ellipse cx="633" cy="632" rx="8" ry="7" fill="#fff"/>
      <ellipse cx="693" cy="634" rx="7" ry="6" fill="#fff"/>`;

    const logo = $('#logo');
    this.letters = [];
    const add = (x0, x1, y0, y1, row, idx) => {
      const d = document.createElement('div');
      d.className = 'ltr';
      d.style.cssText = `left:${x0}px;top:${y0}px;width:${x1 - x0}px;height:${y1 - y0}px;background:url(${A}logo.png) -${x0}px -${y0}px no-repeat;`;
      logo.appendChild(d);
      this.letters.push({ el: d, row, idx });
    };
    LETTERS_TOP.forEach(([a, b], i) => add(a, b, 0, 80, 0, i));
    LETTERS_BOT.forEach(([a, b], i) => add(a, b, 80, 147, 1, i));
    this.drawFrost();
    this.items = [];
  }

  drawFrost() {
    const g = this.frost.getContext('2d');
    g.clearRect(0, 0, 720, 900);
    for (let i = 0; i < 90; i++) {
      const edge = i % 4;
      const u = hash(i * 3.7);
      let x;
      let y;
      if (edge === 0) { x = u * 720; y = hash(i * 9.1) * 70; }
      else if (edge === 1) { x = u * 720; y = 830 + hash(i * 9.1) * 70; }
      else if (edge === 2) { x = hash(i * 9.1) * 60; y = u * 900; }
      else { x = 660 + hash(i * 9.1) * 60; y = u * 900; }
      g.fillStyle = `rgba(255,255,255,${0.4 + hash(i * 4.4) * 0.55})`;
      g.beginPath();
      g.arc(x, y, 0.7 + hash(i * 2.2) * 1.5, 0, Math.PI * 2);
      g.fill();
    }
  }

  /** Blizzard veil. A vertical wash whose steps follow the reference wipe's per-frame change. */
  drawWipe(t) {
    const c = this.white;
    if (t < 33 || t > 33.84) {
      c.style.opacity = 0;
      return;
    }
    c.style.opacity = 1;
    const g = c.getContext('2d');
    const W = 720;
    const H = 900;
    g.clearRect(0, 0, W, H);
    // Files 991–992 stay the pale mist. File 993 is the flash to white.
    if (t < 33.05) {
      g.fillStyle = '#dce5ef';
      g.fillRect(0, 0, W, H);
      return;
    }
    // [top alpha, bottom alpha] at each file's time. The wash rocks so the
    // frame-to-frame change matches the reference instead of dumping in one step.
    const [top, bot] = kf(t, [
      [992 / 30, [1, 1]],
      [993 / 30, [0.925, 0.95]],
      [994 / 30, [1, 0.8]],
      [995 / 30, [0.8, 1]],
      [996 / 30, [0.95, 0.75]],
      [997 / 30, [0.4, 1]],
      [998 / 30, [0.9, 0.6]],
      [999 / 30, [0.675, 0.8]],
      [1000 / 30, [1, 0.175]],
      [1001 / 30, [0.925, 0.375]],
      [1002 / 30, [0.575, 0.675]],
      [1003 / 30, [0.68, 0.493]],
      [1004 / 30, [0.255, 0.68]],
      [1005 / 30, [0.459, 0.68]],
      [1006 / 30, [0.68, 0.238]],
      [1007 / 30, [0.408, 0.544]],
      [1008 / 30, [0.357, 0.476]],
      [1009 / 30, [0.289, 0.408]],
      [1010 / 30, [0.204, 0.34]],
      [1011 / 30, [0.136, 0.272]],
      [1012 / 30, [0.085, 0.204]],
      [1014 / 30, [0, 0]],
    ], linear);
    if (top > 0.004 || bot > 0.004) {
      const grd = g.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, `rgba(255,255,255,${top.toFixed(3)})`);
      grd.addColorStop(1, `rgba(255,255,255,${bot.toFixed(3)})`);
      g.fillStyle = grd;
      g.fillRect(0, 0, W, H);
    }
    // The last opaque edge holds the whiteout mask through file 1003.
    if (t < 33.417) {
      g.fillStyle = '#ffffff';
      g.fillRect(W - 12, 0, 12, H);
    }
  }

  /** Snow-cliff rim of the end-card mud, in stage pixels. */
  setCliff(points) {
    const bank = this.root.querySelector('#snowbank');
    const cliff = this.root.querySelector('#cliff');
    const specks = this.root.querySelector('#specks');
    if (!points.length) {
      bank.setAttribute('d', '');
      cliff.setAttribute('d', '');
      specks.innerHTML = '';
      return;
    }
    const edge = points.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
    const a = points[0];
    const b = points[points.length - 1];
    bank.setAttribute('d', `${edge} L${b[0].toFixed(1)} 900 L${a[0].toFixed(1)} 900 Z`);
    const up = points.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${(p[1] - 8).toFixed(1)}`).join('');
    const down = [...points].reverse().map((p) => `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
    cliff.setAttribute('d', `${up} ${down} Z`);
    specks.innerHTML = points.filter((_, i) => i % 3 === 0).map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${(p[1] + 5).toFixed(1)}" r="1.2"/>`).join('');
  }

  begin() {
    this.items.length = 0;
    for (const k in this.emos) this.emos[k].style.display = 'none';
  }

  /** Raw HTML item positioned at stage pixel (x, y), centred. */
  put(x, y, html, { scale = 1, opacity = 1, cls = '', rot = 0, z = 0 } = {}) {
    if (opacity <= 0.01 || scale <= 0.01) return;
    this.items.push(
      `<div class="it ${cls}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;opacity:${opacity.toFixed(3)};z-index:${z};transform:translate(-50%,-50%) scale(${scale.toFixed(3)}) rotate(${rot.toFixed(1)}deg)">${html}</div>`,
    );
  }

  emoji(x, y, name, size = 56, { scale = 1, opacity = 1 } = {}) {
    if (opacity <= 0.01) return;
    const im = this.emos[name];
    const w = size * scale;
    im.style.cssText = `display:block;width:${w.toFixed(1)}px;left:${(x - w / 2).toFixed(1)}px;top:${(y - w / 2).toFixed(1)}px;opacity:${opacity.toFixed(3)}`;
  }

  hp(x, y, frac, o = {}) {
    this.put(x, y, `<div class="hp"><i style="width:${(clamp(frac) * 100).toFixed(1)}%"></i></div>`, o);
  }

  plus100(x, y, o = {}) {
    this.put(x, y, `<div class="plus">${WOOD_ICON}<b>+100</b></div>`, o);
  }

  log(x, y, size = 60, o = {}) {
    this.put(x, y, `<div class="flylog" style="width:${size}px;height:${size}px">${WOOD_ICON}</div>`, o);
  }

  end_() {
    this.dyn.innerHTML = this.items.join('');
  }

  /** Static HUD: counters, gauge, watermark. */
  setStatic({ wood, meat, temp, gaugeColor = '#0c25f7', wm, hudAlpha = 1 }) {
    this.wood.style.display = wood === null ? 'none' : '';
    if (wood !== null) this.woodNum.textContent = fmt(wood);
    this.meat.style.display = meat === null ? 'none' : '';
    if (meat !== null) this.meatNum.textContent = fmt(meat);
    this.wood.style.opacity = this.meat.style.opacity = hudAlpha;
    this.gauge.style.opacity = hudAlpha;
    const y = 356 - temp * 1.53;
    this.gfill.setAttribute('y', y.toFixed(1));
    this.gfill.setAttribute('height', Math.max(0, 596 - y).toFixed(1));
    this.gfill.setAttribute('fill', gaugeColor);
    this.gauge.querySelector('#gbulb').setAttribute('fill', temp > -40 ? '#1c9cf5' : 'url(#bulb)');
    this.gtext.innerHTML = `${fmt(temp)}<tspan font-size="12" dy="-9" dx="2">°F</tspan>`;
    this.gmark.setAttribute('transform', `translate(664 ${y.toFixed(1)})`);
    // watermark: 0 = bottom-left, 1 = top-right
    this.wm.style.opacity = wm.alpha * hudAlpha;
    this.wm.style.left = `${wm.pos ? 566 : 44}px`;
    this.wm.style.top = `${wm.pos ? 76 : 812}px`;
  }

  /** End card + transitions. t is absolute time. */
  setEnd(t) {
    // whiteout flash between the town and the end card
    this.drawWipe(t);
    const frost = t < 33.7 ? 0 : Math.min(ramp(t, 33.7, 34.15), 1 - ramp(t, 34.6, 35.3));
    this.frost.style.opacity = clamp(frost) * 0.55;
    this.end.style.display = t > 33.6 ? '' : 'none';
    if (t <= 33.6) return;

    for (const L of this.letters) {
      if (L.row === 0) {
        const t0 = 33.93 + TOP_ORDER[L.idx] * 0.028;
        const u = ramp(t, t0, t0 + 0.16);
        const e = backOut(u);
        L.el.style.opacity = u > 0 ? 1 : 0;
        L.el.style.transform = `translateY(${((-90 * (1 - e))).toFixed(1)}px) scale(${lerp(2.6, 1, e).toFixed(3)})`;
        L.el.style.filter = '';
      } else {
        const t0 = 34.02 + ((L.idx * 5) % 8) * 0.014;
        const u = ramp(t, t0, t0 + 0.2);
        const e = easeOut(u);
        const dir = (L.idx - 3.5) / 3.5;
        L.el.style.opacity = u > 0 ? clamp(u * 4) : 0;
        L.el.style.transform = `translate(${(dir * 150 * (1 - e)).toFixed(1)}px,${(-20 * (1 - e)).toFixed(1)}px) scale(${lerp(3.4, 1, e).toFixed(3)})`;
        L.el.style.filter = u < 1 ? `blur(${((1 - e) * 7).toFixed(1)}px)` : '';
      }
    }
    this.playfree.style.opacity = ramp(t, 34.15, 34.2);
    this.playfree.style.transform = `scale(${kf(t, [[34.15, 0.2], [34.2, 0.32], [34.3, 1.12], [34.37, 0.94], [34.6, 1]], linear).toFixed(3)})`;

    const s = ramp(t, 34.56, 34.7);
    this.search.style.opacity = s > 0 ? 1 : 0;
    this.search.style.transform = `scale(${lerp(0.25, 1, easeOut(s)).toFixed(3)}, ${lerp(0.5, 1, easeOut(s)).toFixed(3)})`;
    const typed = kf(t, [[34.62, 0], [34.7, 2 / 17], [34.9, 8 / 17], [35.25, 1]], linear);
    this.typed.style.width = `${Math.round(22 + Math.ceil(typed * 17) * (190 / 17))}px`;
    this.typed.style.opacity = typed > 0 ? 1 : 0;
    const b1y = kf(t, [[34.7, -9], [34.75, -9], [34.8, 0]], linear);
    const b2y = kf(t, [[34.767, -9], [34.87, -9], [34.94, 0]], linear);
    this.b1.style.transform = `translateY(${b1y.toFixed(1)}px)`;
    this.b2.style.transform = `translateY(${b2y.toFixed(1)}px)`;
    this.b1.style.opacity = t >= 34.7 ? 1 : 0;
    this.b2.style.opacity = t >= 34.767 ? 1 : 0;
  }
}
