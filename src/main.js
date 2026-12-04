import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/lilita-one/400.css';
import './style.css';
import { Hud } from './hud.js';
import { createRenderer, createPost } from './render/pipeline.js';
import { loadAssets } from './assets/index.js';
import { Director, DURATION } from './director.js';

const params = new URLSearchParams(location.search);
const capture = params.has('capture');
if (capture) document.body.classList.add('capture');

const stage = document.getElementById('stage');
const canvas = document.getElementById('gl');
const renderer = createRenderer(canvas, { capture });

const hud = new Hud(document.getElementById('hud'));
const assetsReady = loadAssets(renderer);
const director = new Director(renderer, hud);
const post = createPost(renderer, director.scene, director.camera);

function draw(t) {
  director.update(t);
  post.render(t, director.camDist);
  director.presentFx(renderer);
}

const ready = (async () => {
  await assetsReady;
  await Promise.all([
    document.fonts.load('27px "Lilita One"'),
    document.fonts.load('600 20px "Fredoka"'),
    document.fonts.load('700 20px "Fredoka"'),
    ...[...document.images].map((im) => (im.decode ? im.decode().catch(() => {}) : null)),
  ]);
  await document.fonts.ready;
})();

/* ---------------------------------------------------------------- capture */
if (capture) {
  window.__ready = ready.then(() => {
    draw(0);
    return true;
  });
  window.__seek = (t) => {
    draw(t);
    return true;
  };
  window.__director = director;
} else {
  /* --------------------------------------------------------------- player */
  const audio = new Audio();
  audio.preload = 'auto';
  const base = import.meta.env.BASE_URL;
  audio.src = audio.canPlayType('audio/mp4; codecs="mp4a.40.2"') ? `${base}assets/audio.m4a` : `${base}assets/audio.mp3`;

  const startBtn = document.getElementById('start');
  const toggle = document.getElementById('toggle');
  const seek = document.getElementById('seek');
  const clock = document.getElementById('clock');
  const mute = document.getElementById('mute');

  let playing = false;
  let time = Number(params.get('t')) || 0;
  let last = performance.now();

  const fit = () => {
    const box = document.getElementById('fit').getBoundingClientRect();
    stage.style.transform = `scale(${Math.min(box.width / 720, box.height / 900)})`;
  };
  window.addEventListener('resize', fit);
  fit();

  const setPlaying = (p) => {
    playing = p;
    toggle.textContent = p ? '⏸' : time >= DURATION ? '↺' : '▶';
    if (p) {
      if (time >= DURATION) time = 0;
      audio.currentTime = Math.min(time, audio.duration || DURATION);
      audio.play().catch(() => {});
      startBtn.style.display = 'none';
    } else audio.pause();
    last = performance.now();
  };

  startBtn.addEventListener('click', () => setPlaying(true));
  toggle.addEventListener('click', () => setPlaying(!playing));
  mute.addEventListener('click', () => {
    audio.muted = !audio.muted;
    mute.textContent = audio.muted ? '🔇' : '🔊';
  });
  seek.addEventListener('input', () => {
    time = Number(seek.value);
    audio.currentTime = Math.min(time, audio.duration || DURATION);
    startBtn.style.display = 'none';
    last = performance.now();
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      setPlaying(!playing);
    } else if (e.key === 'm' || e.key === 'M') mute.click();
    else if (e.key === 'r' || e.key === 'R') {
      time = 0;
      setPlaying(true);
    }
  });

  const frame = (now) => {
    if (playing) {
      time += (now - last) / 1000;
      // the audio clock is the master; only re-sync on real drift to keep motion smooth
      if (!audio.paused && !audio.ended && Math.abs(audio.currentTime - time) > 0.08) time = audio.currentTime;
      if (time >= DURATION) {
        time = DURATION;
        setPlaying(false);
      }
    }
    last = now;
    draw(time);
    seek.value = time;
    clock.textContent = time.toFixed(2);
    requestAnimationFrame(frame);
  };
  ready.then(() => {
    if (params.has('autoplay')) setPlaying(true);
    requestAnimationFrame(frame);
  });
}
