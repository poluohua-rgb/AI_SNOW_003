# AI_SHOT_003

A real-time 3D recreation of the 37-second "Whiteout Survival" ad (`AI_SNOW_003`), built with
[Three.js](https://threejs.org/) and rendered in the browser at the reference framing (720x900, 4:5).

The original is a pre-rendered video. This project rebuilds it as a live scene with original low-poly
stand-in models: the same shot list, timing, camera moves and overlays (thermometer gauge, wood and meat
counters, emoji bubbles, watermark, end card), played against the original audio track.

## Run it

Requires Node.js 18 or newer.

```bash
npm install
npm run dev
```

Open <http://127.0.0.1:5173/> and click the stage to start (browsers only allow audio after a click).

| Control | Action |
| --- | --- |
| Click / Space | Play or pause |
| Seek bar | Jump to any time |
| M | Mute |
| R | Restart |

URL options: `?autoplay=1` starts without the click overlay (silent if the browser blocks audio before a click) and
`?t=12.5` opens paused at a given time.

To build the static site and serve it:

```bash
npm run build
npm run preview    # http://127.0.0.1:4173/
```

## Record it to a video

Recording steps the timeline one frame at a time in headless Chrome, so the result is an exact
30 fps, 720x900 file no matter how fast the machine is. It needs Google Chrome (or Chromium) and `ffmpeg`.

```bash
npm run dev                # in one terminal
npm run record             # in another: writes out/ai-shot-003.mp4 (1110 frames at 30 fps, with audio)
```

Set `CHROME_PATH` if Chrome is not in a standard location, and `URL` if the server is not on
`http://127.0.0.1:5173/`. Pass a path to write somewhere else: `npm run record -- out/take.mp4`.

The reference has 1110 video frames (37.0 s) and 37.01 s of audio; its container reports 37.12 s because of
encoder padding on the audio stream. The recording has the same 1110 frames and the same audio.

## Compare it with the reference

```bash
mkdir -p ref && ffmpeg -i reference.mp4 ref/%04d.jpg       # reference frames
npm run capture                                            # recreation frames in out/frames
python3 tools/compare.py ref out/frames compare.png 2.7,8.1,13.5,19.5,25.2,36 3 0.5
```

`compare.py` (needs Pillow) writes a sheet with the reference on the left and the recreation on the right
for each timestamp.

## How it is put together

| Path | What it holds |
| --- | --- |
| `src/director.js` | The whole timeline. `Director.update(t)` sets every object, effect and overlay from the time alone, so seeking and frame-stepped capture are exact. |
| `src/camera-keys.js` | Camera keyframes: `[time, targetX, targetZ, distance, pitch, yaw]`. |
| `src/models.js` | Procedural low-poly models: survivors, bears, fences, campfire, furnaces, cabins, tower, town. |
| `src/fx.js` | Sprite pools for fire, smoke, tracers and snowfall. |
| `src/hud.js`, `src/style.css` | The 2D overlay: gauge, counters, popups, emoji, watermark, end card. |
| `src/main.js` | Player: audio element as the master clock, seek bar, capture hooks. |
| `tools/` | Frame capture, recording, side-by-side comparison and camera-fitting helpers. |
| `public/assets/` | Audio track, logo, tagline, store badges, search bar and emoji images. |

## Assets

- `audio.m4a` / `audio.mp3`: the original audio track, taken from the reference video.
- `logo.png`, `playfree.png`, `badge-appstore.png`, `badge-googleplay.png`, `search-*.png`: cut out of the
  reference video's end-card frames.
- `emoji/*.png`: rendered from the Noto Color Emoji font (SIL Open Font License) with `tools/make-emoji.mjs`.
- Fonts: Fredoka and Lilita One (SIL Open Font License), bundled through `@fontsource`.

The Whiteout Survival name, logo, store badges and audio belong to their owners. They are included at the
request of the project owner, who holds the rights to use them; do not reuse them outside this project
without the same permission.

## Known differences from the reference

This is a stylised recreation, not a copy of the original render.

- Models are simple low-poly stand-ins. The reference has detailed, textured characters, bears, buildings
  and props, with baked lighting, bloom and depth of field.
- Character animation is procedural (walk cycles, aiming, cheering); the reference has hand-made animation.
- Fire, smoke, frost bursts, muzzle flashes and the bear's shield are sprite effects that follow the
  reference timing but not its exact shapes.
- Camera positions were fitted by eye from the reference frames. Framing is close in every shot, but objects
  can sit a few percent of the frame away from where the reference has them, and fast camera moves follow
  slightly different curves.
- Actor positions differ a little in places: the survivor and the bear during the runs to and from the
  meat rack (7 s to 10 s), the plank pile and the collectors (14.5 s to 16 s), and the armoured bear, which
  stands taller and lacks the reference's scaly fur.
- The burnt fences are rings of thin dark spikes; the reference has thicker, denser charred stakes with
  embers. The frozen orange camp, the watchtower (no ballista detail), the cabins and the final town (wall,
  furnace and house shapes) are simpler than the reference.
- The meat burst is darker and chunkier than the reference's pale pink pieces.
- Counter values, the gauge and overlay timings track the reference to within a few frames, not exactly.
- The end card uses the logo, tagline, search bar and store badges cut from the 720x900 reference frames,
  so they are as sharp as the reference and no sharper. The survivor walking across the end card is the
  low-poly stand-in.
