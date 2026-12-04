# Asset tools

Bakes the texture set in `public/assets/textures/` and scores it against the reference, material by material.

Every texture is original procedural art (seeded noise, Voronoi, signed-distance shapes). Reference frames are only measured: `refstats.py` keeps numbers, never pixels.

## Bake

```bash
python3 tools/assets/bake.py            # every recipe
python3 tools/assets/bake.py roof_gold  # one recipe
python3 tools/assets/sheet.py /tmp/sheet.png [filter]   # contact sheet of the colour maps
```

`bake.py` writes WebP maps (`<name>.webp`, `<name>_n.webp` normal, `<name>_e.webp` emissive) and `manifest.json`, plus a copy of the manifest at `src/assets/texture-manifest.json` that the app bundles. `tune.json` holds per-texture colour gain and contrast in linear light; `bake.py` applies it to the colour maps.

## Score

```bash
python3 tools/assets/refstats.py /tmp/ref/frames          # once: reference statistics -> ref-stats.json
npm run dev                                                # serves the harness at /tools/assets/harness/
node tools/assets/capture.mjs --out /tmp/as/run1           # beauty + category-ID frames at the region frames
python3 tools/assets/score.py /tmp/as/run1 --sheet /tmp/as/run1.png
python3 tools/assets/tune.py /tmp/as/run1                  # refit tune.json, then bake again
```

- `regions.json` lists reference rectangles per material as `[frame, x0, y0, x1, y1]`, with frame n at time (n-1)/30. Our pixels are the category mask inside that rectangle grown by `grow` px; a region-wide `win` rectangle, or a sixth element `[x0, y0, x1, y1]` on one entry, replaces that window when staging puts our object somewhere else in the frame, so both sides measure the same part of the same object. Each material also names the harness category (or categories) to compare. An optional `keep` filter ({L_min, L_max, a_min, a_max}) picks out sparse objects, such as flying sticks; it applies to both sides.
- The harness (`harness/`) builds the scene exactly as `src/` does, then renders a flat colour per category for the ID pass. It also previews two director-side swaps that are not wired yet, the snow ground and the town roofs; pass `?preview=0` to turn them off.
- `score.py` compares the following per material:
  - CIEDE2000 of the mean colour;
  - the Lab standard-deviation ratio;
  - octave-band luma power (dB);
  - the gradient-orientation histogram.

  The score is the mean of the term scores (1 = identical). A material passes at ΔE ≤ 2, standard-deviation ratio 0.9–1.1, spectrum ≤ 1.5 dB and orientation ≤ 0.15.
- `tune.json` is fitted under the current render pipeline. Refit it after any lighting or tone-mapping change.

## Crops switch

`manifest.json` has `sources: {procedural: true, crops: false}`. If the user confirms rights to the in-game art, an entry can carry a `crop` file next to `file`. Setting `sources.crops` to true then makes `src/assets/textures.js` load the crop instead. No crop files exist today.
