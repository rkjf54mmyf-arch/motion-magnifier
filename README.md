# Motion Magnifier

Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.

Motion Magnifier is a browser video "motion caricature" tool. It exaggerates the
unusual part of a movement the way a caricaturist enlarges a nose: a limp gets
more pronounced, a golf swing fault gets bigger. Pixels move; nothing glows.

## How it works

The product is the Vite JavaScript app in `app/`.

- `app/src/engine/flow.js`: coarse-to-fine optical flow on a 320×180 grid (SAD block matching at the coarsest pyramid level, Lucas–Kanade refinement).
- `app/src/engine/pipeline.js`: residual = flow − slow IIR mean, so steady camera pans are not amplified.
- `app/src/engine/warp.js`: bilinear backward warp of the frame by `(strength − 1) × residual`. Strength 1 = original motion.
- `app/src/watermark.js`: owner watermark drawn on the on-screen output and on every exported WebM frame.

## Layout

- `app/`: the Vite app (product), unit tests in `app/test/`, proof images + `metrics.txt` in `app/proof/`, sample clip `app/public/sample_limp.mp4`.
- `app/scripts/js_proof.mjs`: headless proof that runs the app's engine on the sample clip (needs ffmpeg).
- `app/scripts/generate_sample.py`, `generate_limp.py`: synthetic limp-walker clip generators.
- `prove_warp.py`: earlier Python warp proof. `motion_demo.html`: older static demo.
- `starter/`: Flutter starter (not built yet).
- `RUN.md`: run notes.

## Run

```bash
cd app
npm install
npm run dev        # http://127.0.0.1:5173/
npm run build      # production bundle in app/dist
```

Load any video or the built-in sample, set Strength, Play / Pause / Reset, Export WebM.

## Test

```bash
cd app
npm test           # vitest unit tests for the engine
npm run proof      # headless engine proof on the sample clip (requires ffmpeg)
```

Tests cover: flow recovers the direction and magnitude of a synthetic shift; strength 1 is identity;
the residual removes a sustained uniform pan.

## Ownership

Motion Magnifier is proprietary software owned by Viorel Badescu
(viorelbadescu@icloud.com, (619) 717-3973). All rights reserved. See `LICENSE`, `NOTICE`, and `COPYRIGHT`.
On-screen output and exported videos carry the visible mark "Viorel Badescu · viorelbadescu@icloud.com".
