/*
 * Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
 */

import { PROC_W, PROC_H, STEP, rgbaToGray, estimateFlow, gridSize } from './flow.js';
import { warpRgba } from './warp.js';

const MEAN_ALPHA = 0.93;
const MAX_RESIDUAL = 12;

export class CaricatureEngine {
  constructor({ width = PROC_W, height = PROC_H } = {}) {
    this.w = width;
    this.h = height;
    const { gw, gh, origin } = gridSize(width, height);
    this.gw = gw;
    this.gh = gh;
    this.origin = origin;
    this.step = STEP;
    this.grayA = new Float32Array(width * height);
    this.grayB = new Float32Array(width * height);
    this.prevIsA = true;
    this.hasPrev = false;
    this.meanU = new Float32Array(gw * gh);
    this.meanV = new Float32Array(gw * gh);
    this.resU = new Float32Array(gw * gh);
    this.resV = new Float32Array(gw * gh);
    this.flowScratch = { u: new Float32Array(gw * gh), v: new Float32Array(gw * gh) };
    this.lastSrc = new Uint8ClampedArray(width * height * 4);
    this.warmed = false;
    this.lastRms = 0;
    this.lastMax = 0;
  }

  reset() {
    this.hasPrev = false;
    this.warmed = false;
    this.meanU.fill(0);
    this.meanV.fill(0);
    this.resU.fill(0);
    this.resV.fill(0);
    this.lastRms = 0;
    this.lastMax = 0;
  }

  /**
   * Process one proc-resolution RGBA frame into out.
   * strength 1 = identity (original motion). Higher = residual displacement * (s-1).
   */
  process(srcRgba, strength, outRgba) {
    this.lastSrc.set(srcRgba);
    const curr = this.prevIsA ? this.grayB : this.grayA;
    rgbaToGray(srcRgba, this.w, this.h, curr);

    if (!this.hasPrev) {
      this.hasPrev = true;
      this.prevIsA = !this.prevIsA;
      outRgba.set(srcRgba);
      return this.stats(false);
    }

    const prev = this.prevIsA ? this.grayA : this.grayB;
    const flow = estimateFlow(prev, curr, this.w, this.h, this.flowScratch);
    const u = flow.u;
    const v = flow.v;
    const n = u.length;

    let sumSq = 0;
    let maxMag = 0;
    for (let i = 0; i < n; i++) {
      this.meanU[i] = MEAN_ALPHA * this.meanU[i] + (1 - MEAN_ALPHA) * u[i];
      this.meanV[i] = MEAN_ALPHA * this.meanV[i] + (1 - MEAN_ALPHA) * v[i];
      let ru = u[i] - this.meanU[i];
      let rv = v[i] - this.meanV[i];
      const mag = Math.hypot(ru, rv);
      if (mag > MAX_RESIDUAL) {
        const s = MAX_RESIDUAL / mag;
        ru *= s;
        rv *= s;
      }
      this.resU[i] = ru;
      this.resV[i] = rv;
      sumSq += ru * ru + rv * rv;
      if (mag > maxMag) maxMag = mag;
    }

    this.lastRms = Math.sqrt(sumSq / n);
    this.lastMax = maxMag;
    this.warmed = true;
    this.prevIsA = !this.prevIsA;

    this.warpTo(strength, srcRgba, outRgba);
    return this.stats(true);
  }

  warpTo(strength, srcRgba, outRgba) {
    const extra = Math.max(0, Number(strength) - 1);
    if (extra === 0 || !this.warmed) {
      outRgba.set(srcRgba);
      return;
    }
    warpRgba(
      srcRgba,
      this.w,
      this.h,
      this.resU,
      this.resV,
      this.gw,
      this.gh,
      this.origin,
      extra,
      outRgba
    );
  }

  /** Re-apply last residual at a new strength (paused slider). */
  rewarp(strength, outRgba) {
    this.warpTo(strength, this.lastSrc, outRgba);
    return this.stats(this.warmed);
  }

  stats(ok) {
    return { warmed: ok && this.warmed, rms: this.lastRms, max: this.lastMax };
  }
}

export { PROC_W, PROC_H };
