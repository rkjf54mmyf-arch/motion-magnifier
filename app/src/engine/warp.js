/*
 * Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
 */

import { sampleGrid, STEP } from './flow.js';

/**
 * Backward-warp RGBA by extra = scale * residual grid.
 * out[x] = src[x - extraFlow(x)] with bilinear sampling.
 * Pixels MOVE; nothing is added to luminance.
 */
export function warpRgba(src, w, h, resU, resV, gw, gh, origin, scale, out) {
  const step = STEP;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const eu = sampleGrid(resU, gw, gh, origin, step, x, y) * scale;
      const ev = sampleGrid(resV, gw, gh, origin, step, x, y) * scale;
      let sx = x - eu;
      let sy = y - ev;
      if (sx < 0) sx = 0;
      if (sy < 0) sy = 0;
      if (sx > w - 1.001) sx = w - 1.001;
      if (sy > h - 1.001) sy = h - 1.001;
      const x0 = sx | 0;
      const y0 = sy | 0;
      const x1 = x0 + 1 < w ? x0 + 1 : w - 1;
      const y1 = y0 + 1 < h ? y0 + 1 : h - 1;
      const a = sx - x0;
      const b = sy - y0;
      const w00 = (1 - a) * (1 - b);
      const w10 = a * (1 - b);
      const w01 = (1 - a) * b;
      const w11 = a * b;
      const o = (y * w + x) * 4;
      const i00 = (y0 * w + x0) * 4;
      const i10 = (y0 * w + x1) * 4;
      const i01 = (y1 * w + x0) * 4;
      const i11 = (y1 * w + x1) * 4;
      out[o] = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
      out[o + 1] = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
      out[o + 2] = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
      out[o + 3] = 255;
    }
  }
}

