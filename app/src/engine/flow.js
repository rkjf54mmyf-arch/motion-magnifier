/*
 * Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
 */

/**
 * Coarse-to-fine optical flow on a regular grid.
 * Coarsest level: integer SAD block matching.
 * Finer levels: pyramidal Lucas–Kanade refinement.
 * All flow is stored in finest-level pixels.
 */

export const PROC_W = 320;
export const PROC_H = 180;
export const STEP = 8;

const LEVELS = 3;
const SAD_RAD = 5; // at coarsest level
const SAD_BLOCK = 5;
const LK_WIN = 7;
const LK_ITERS = 3;
const VAR_GATE = 10;

export function gridSize(w = PROC_W, h = PROC_H) {
  return { gw: Math.floor(w / STEP), gh: Math.floor(h / STEP), origin: STEP * 0.5 };
}

export function rgbaToGray(rgba, w, h, out) {
  const n = w * h;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    out[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
  }
  return out;
}

function downsample(src, sw, sh) {
  const nw = sw >> 1;
  const nh = sh >> 1;
  const dst = new Float32Array(nw * nh);
  for (let y = 0; y < nh; y++) {
    const sy = y * 2;
    for (let x = 0; x < nw; x++) {
      const sx = x * 2;
      const s = sy * sw + sx;
      dst[y * nw + x] =
        0.25 * (src[s] + src[s + 1] + src[s + sw] + src[s + sw + 1]);
    }
  }
  return { img: dst, w: nw, h: nh };
}

function buildPyramid(gray, w, h, levels) {
  const pyr = [{ img: gray, w, h }];
  let cur = gray;
  let cw = w;
  let ch = h;
  for (let i = 1; i < levels; i++) {
    const d = downsample(cur, cw, ch);
    pyr.push(d);
    cur = d.img;
    cw = d.w;
    ch = d.h;
  }
  return pyr;
}

function sample(img, w, h, x, y) {
  if (x < 0) x = 0;
  if (y < 0) y = 0;
  if (x > w - 1.001) x = w - 1.001;
  if (y > h - 1.001) y = h - 1.001;
  const x0 = x | 0;
  const y0 = y | 0;
  const x1 = x0 + 1;
  const y1 = y0 + 1;
  const fx = x - x0;
  const fy = y - y0;
  const i00 = img[y0 * w + x0];
  const i10 = img[y0 * w + x1];
  const i01 = img[y1 * w + x0];
  const i11 = img[y1 * w + x1];
  return (
    i00 * (1 - fx) * (1 - fy) +
    i10 * fx * (1 - fy) +
    i01 * (1 - fx) * fy +
    i11 * fx * fy
  );
}

function sadBlock(a, b, aw, bw, ax, ay, bx, by, half) {
  let s = 0;
  for (let j = -half; j <= half; j++) {
    const ar = (ay + j) * aw + ax;
    const br = (by + j) * bw + bx;
    for (let i = -half; i <= half; i++) {
      s += Math.abs(a[ar + i] - b[br + i]);
    }
  }
  return s;
}

function blockVar(img, w, x, y, half) {
  let sum = 0;
  let n = 0;
  for (let j = -half; j <= half; j++) {
    const row = (y + j) * w + x;
    for (let i = -half; i <= half; i++) {
      sum += img[row + i];
      n++;
    }
  }
  const mean = sum / n;
  let v = 0;
  for (let j = -half; j <= half; j++) {
    const row = (y + j) * w + x;
    for (let i = -half; i <= half; i++) {
      const d = img[row + i] - mean;
      v += d * d;
    }
  }
  return v / n;
}

/**
 * @returns {{u: Float32Array, v: Float32Array, gw: number, gh: number, origin: number, step: number}}
 */
export function estimateFlow(prevGray, currGray, w, h, reuse) {
  const { gw, gh, origin } = gridSize(w, h);
  const u = reuse?.u && reuse.u.length === gw * gh ? reuse.u : new Float32Array(gw * gh);
  const v = reuse?.v && reuse.v.length === gw * gh ? reuse.v : new Float32Array(gw * gh);
  u.fill(0);
  v.fill(0);

  const prevPyr = buildPyramid(prevGray, w, h, LEVELS);
  const currPyr = buildPyramid(currGray, w, h, LEVELS);

  for (let level = LEVELS - 1; level >= 0; level--) {
    const P = prevPyr[level];
    const C = currPyr[level];
    const scale = 1 << level;
    const pw = P.w;
    const ph = P.h;
    const pImg = P.img;
    const cImg = C.img;
    const halfLk = (LK_WIN / 2) | 0;

    if (level === LEVELS - 1) {
      const half = (SAD_BLOCK / 2) | 0;
      const margin = half + SAD_RAD + 1;
      for (let gy = 0; gy < gh; gy++) {
        for (let gx = 0; gx < gw; gx++) {
          const x = Math.round((origin + gx * STEP) / scale);
          const y = Math.round((origin + gy * STEP) / scale);
          const idx = gy * gw + gx;
          if (x < margin || y < margin || x >= pw - margin || y >= ph - margin) {
            continue;
          }
          if (blockVar(pImg, pw, x, y, half) < VAR_GATE) continue;
          let best = Infinity;
          let bu = 0;
          let bv = 0;
          for (let dy = -SAD_RAD; dy <= SAD_RAD; dy++) {
            for (let dx = -SAD_RAD; dx <= SAD_RAD; dx++) {
              const s = sadBlock(pImg, cImg, pw, pw, x, y, x + dx, y + dy, half);
              if (s < best) {
                best = s;
                bu = dx;
                bv = dy;
              }
            }
          }
          u[idx] = bu * scale;
          v[idx] = bv * scale;
        }
      }
    }

    if (level === LEVELS - 1) continue; // SAD already set coarsest flow

    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        const idx = gy * gw + gx;
        const x = (origin + gx * STEP) / scale;
        const y = (origin + gy * STEP) / scale;
        if (
          x < halfLk + 2 ||
          y < halfLk + 2 ||
          x >= pw - halfLk - 3 ||
          y >= ph - halfLk - 3
        ) {
          continue;
        }
        let uu = u[idx] / scale;
        let vv = v[idx] / scale;
        for (let it = 0; it < LK_ITERS; it++) {
          let A11 = 0;
          let A12 = 0;
          let A22 = 0;
          let b1 = 0;
          let b2 = 0;
          for (let j = -halfLk; j <= halfLk; j++) {
            for (let i = -halfLk; i <= halfLk; i++) {
              const px = x + i;
              const py = y + j;
              const Ix = sample(pImg, pw, ph, px + 1, py) - sample(pImg, pw, ph, px - 1, py);
              const Iy = sample(pImg, pw, ph, px, py + 1) - sample(pImg, pw, ph, px, py - 1);
              const It =
                sample(cImg, pw, ph, px + uu, py + vv) - sample(pImg, pw, ph, px, py);
              A11 += Ix * Ix;
              A12 += Ix * Iy;
              A22 += Iy * Iy;
              b1 += Ix * It;
              b2 += Iy * It;
            }
          }
          const det = A11 * A22 - A12 * A12;
          if (det < 400) break;
          const du = (-A22 * b1 + A12 * b2) / det;
          const dv = (A12 * b1 - A11 * b2) / det;
          uu += du;
          vv += dv;
          if (du * du + dv * dv < 0.008) break;
        }
        u[idx] = Math.max(-24, Math.min(24, uu * scale));
        v[idx] = Math.max(-24, Math.min(24, vv * scale));
      }
    }
  }

  smoothGrid(u, v, gw, gh, 2);

  return { u, v, gw, gh, origin, step: STEP };
}

export function smoothGrid(u, v, gw, gh, passes = 3) {
  const tu = new Float32Array(u.length);
  const tv = new Float32Array(v.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        let su = 0;
        let sv = 0;
        let wsum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= gh) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= gw) continue;
            const wt = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
            const j = yy * gw + xx;
            su += u[j] * wt;
            sv += v[j] * wt;
            wsum += wt;
          }
        }
        tu[i] = su / wsum;
        tv[i] = sv / wsum;
      }
    }
    u.set(tu);
    v.set(tv);
  }
}

export function sampleGrid(grid, gw, gh, origin, step, x, y) {
  let fx = (x - origin) / step;
  let fy = (y - origin) / step;
  if (fx < 0) fx = 0;
  if (fy < 0) fy = 0;
  if (fx > gw - 1.001) fx = gw - 1.001;
  if (fy > gh - 1.001) fy = gh - 1.001;
  const x0 = fx | 0;
  const y0 = fy | 0;
  const x1 = x0 + 1 < gw ? x0 + 1 : gw - 1;
  const y1 = y0 + 1 < gh ? y0 + 1 : gh - 1;
  const a = fx - x0;
  const b = fy - y0;
  const i00 = grid[y0 * gw + x0];
  const i10 = grid[y0 * gw + x1];
  const i01 = grid[y1 * gw + x0];
  const i11 = grid[y1 * gw + x1];
  return i00 * (1 - a) * (1 - b) + i10 * a * (1 - b) + i01 * (1 - a) * b + i11 * a * b;
}
