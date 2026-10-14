/*
 * Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
 */

import { describe, it, expect } from 'vitest';
import { estimateFlow, PROC_W, PROC_H } from '../src/engine/flow.js';
import { warpRgba } from '../src/engine/warp.js';
import { CaricatureEngine } from '../src/engine/pipeline.js';

const W = PROC_W, H = PROC_H;

// Smooth textured pattern, shifted by (dx, dy): img(x,y) = pat(x-dx, y-dy)
function pat(x, y) {
  return 128 + 40 * Math.sin(x * 0.21 + y * 0.07) + 35 * Math.cos(y * 0.17 - x * 0.05)
    + 25 * Math.sin((x + y) * 0.11);
}
function gray(dx, dy) {
  const g = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = pat(x - dx, y - dy);
  return g;
}
function rgba(dx, dy) {
  const g = gray(dx, dy);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { out[i*4] = out[i*4+1] = out[i*4+2] = g[i]; out[i*4+3] = 255; }
  return out;
}
function interiorMean(f) {
  let su = 0, sv = 0, n = 0;
  for (let gy = 3; gy < f.gh - 3; gy++) for (let gx = 3; gx < f.gw - 3; gx++) {
    su += f.u[gy * f.gw + gx]; sv += f.v[gy * f.gw + gx]; n++;
  }
  return { u: su / n, v: sv / n };
}

describe('estimateFlow', () => {
  it('recovers a (3, -2) px shift', () => {
    const m = interiorMean(estimateFlow(gray(0, 0), gray(3, -2), W, H));
    expect(m.u).toBeGreaterThan(2.3); expect(m.u).toBeLessThan(3.7);
    expect(m.v).toBeLessThan(-1.3); expect(m.v).toBeGreaterThan(-2.7);
  });
  it('recovers a larger (-6, 4) px shift', () => {
    const m = interiorMean(estimateFlow(gray(0, 0), gray(-6, 4), W, H));
    expect(Math.abs(m.u + 6)).toBeLessThan(1);
    expect(Math.abs(m.v - 4)).toBeLessThan(1);
  });
  it('reports ~zero flow for identical frames', () => {
    const m = interiorMean(estimateFlow(gray(0, 0), gray(0, 0), W, H));
    expect(Math.hypot(m.u, m.v)).toBeLessThan(0.1);
  });
});

describe('warp / strength 1 identity', () => {
  it('warpRgba with zero scale is identity', () => {
    const src = rgba(0, 0), out = new Uint8ClampedArray(src.length);
    const n = 40 * 22, r = new Float32Array(n).fill(5);
    warpRgba(src, W, H, r, r, 40, 22, 4, 0, out);
    expect(Buffer.compare(Buffer.from(out), Buffer.from(src))).toBe(0);
  });
  it('engine at strength 1 outputs the input frames unchanged', () => {
    const e = new CaricatureEngine();
    const out = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < 4; i++) {
      const src = rgba(i * 2, i);
      e.process(src, 1, out);
      expect(Buffer.compare(Buffer.from(out), Buffer.from(src))).toBe(0);
    }
  });
});

describe('residual', () => {
  it('removes a sustained uniform pan', () => {
    const e = new CaricatureEngine();
    const out = new Uint8ClampedArray(W * H * 4);
    let first = null, st;
    for (let i = 0; i < 80; i++) {
      st = e.process(rgba(i * 2, 0), 4, out);
      if (st.warmed && first === null) first = st.rms;
    }
    // IIR mean converges to the pan, so the residual decays toward zero
    expect(first).toBeGreaterThan(1);
    expect(st.rms).toBeLessThan(0.15 * first);
    expect(st.rms).toBeLessThan(0.5);
  });
});
