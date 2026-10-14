# Motion Magnifier — Vite app (the product)

Working artifact is the **Vite app** at `app/`. Optical-flow motion caricature, not the old luminance-flicker HTML demo.

The previous static demo (`motion_demo.html` on port 8765) is left in place. Do not fight that server. Use 5173.

## Run

```bash
cd /workspace/motion-magnifier/app
npm install
npm run dev
```

Open **http://127.0.0.1:5173/**

- Port **5173** (Vite). Strict, so it will not steal 8765.
- Built-in sample: `app/public/sample_limp.mp4` (asymmetric limp walker).
- Load any local video, set Strength (1× = original), Play / Pause / Reset, Export WebM.

## Engine

Coarse-to-fine optical flow on a 320×180 grid (SAD at the coarsest pyramid level, Lucas–Kanade refine), residual = flow − slow IIR mean (camera pan is not amplified), spatial smooth, bilinear warp of the current frame by `(strength − 1) × residual`. Pixels **move**. No frame-difference luminance added to RGB.

## Proof frames

`app/proof/original_hitch.png`, `app/proof/caricature_hitch.png`, `app/proof/side_by_side.png`, `app/proof/metrics.txt`.

## Flutter starter

Ignore `starter/` until Origin / a Flutter SDK exists. This Vite app is the product until then.

---

Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
