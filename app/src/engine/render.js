/*
 * Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
 */

import { sampleGrid } from './flow.js';

/** Dimensions preserving the input aspect ratio, rounded to even pixels for video encoders. */
export function dimensions(width, height, longSide = 1280, { allowUpscale = true } = {}) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('The video has no readable picture.');
  }
  let scale = longSide / Math.max(width, height);
  if (!allowUpscale) scale = Math.min(1, scale);
  return {
    width: Math.max(2, Math.round(width * scale / 2) * 2),
    height: Math.max(2, Math.round(height * scale / 2) * 2),
  };
}

/** Analysis grid follows the video orientation, avoiding black bars and wasted resolution. */
export function analysisDimensions(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('The video has no readable picture.');
  }
  const landscape = width >= height;
  const ratio = landscape ? height / width : width / height;
  const long = ratio < 0.25 ? 384 : 320;
  const short = Math.max(64, Math.round(long * ratio / 8) * 8);
  return landscape ? { width: long, height: short } : { width: short, height: long };
}

/** Apply the engine's current motion field to a higher-resolution frame. */
export function renderFrame(engine, src, out, width, height, strength) {
  if (!Number.isFinite(Number(strength)) || Number(strength) < 1 || Number(strength) > 8) {
    throw new Error('Strength must be between 1 and 8.');
  }
  const extra = Number(strength) - 1;
  if (!engine.warmed || extra === 0) {
    out.set(src);
    return out;
  }
  const sxScale = width / engine.w;
  const syScale = height / engine.h;
  for (let y = 0; y < height; y++) {
    const ay = (y + 0.5) / syScale - 0.5;
    for (let x = 0; x < width; x++) {
      const ax = (x + 0.5) / sxScale - 0.5;
      let sx = x - sampleGrid(engine.resU, engine.gw, engine.gh, engine.origin, engine.step, ax, ay) * extra * sxScale;
      let sy = y - sampleGrid(engine.resV, engine.gw, engine.gh, engine.origin, engine.step, ax, ay) * extra * syScale;
      sx = sx < 0 ? 0 : sx > width - 1 ? width - 1 : sx;
      sy = sy < 0 ? 0 : sy > height - 1 ? height - 1 : sy;
      const x0 = sx | 0, y0 = sy | 0;
      const x1 = Math.min(x0 + 1, width - 1), y1 = Math.min(y0 + 1, height - 1);
      const fx = sx - x0, fy = sy - y0;
      const a = (y0 * width + x0) * 4, b = (y0 * width + x1) * 4;
      const c = (y1 * width + x0) * 4, d = (y1 * width + x1) * 4;
      const o = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) {
        const top = src[a + k] + (src[b + k] - src[a + k]) * fx;
        const bottom = src[c + k] + (src[d + k] - src[c + k]) * fx;
        out[o + k] = top + (bottom - top) * fy;
      }
      out[o + 3] = 255;
    }
  }
  return out;
}

export const MAX_EXPORT_SECONDS = 120;

export function exportPlan(start, end, duration, fps = 30) {
  start = Number(start); end = Number(end); fps = Number(fps);
  if (![start, end, duration, fps].every(Number.isFinite) || duration <= 0) {
    throw new Error('Enter valid start and end times.');
  }
  if (start < 0 || end > duration + 0.001 || end <= start) {
    throw new Error('The export range must be within the video, and the end must be after the start.');
  }
  if (end - start > MAX_EXPORT_SECONDS + 0.001) {
    throw new Error('Export up to ' + MAX_EXPORT_SECONDS + ' seconds at a time. Shorten the selected range.');
  }
  if (![15, 24, 30].includes(fps)) throw new Error('Unsupported export frame rate.');
  end = Math.min(end, duration);
  const count = Math.max(1, Math.ceil((end - start) * fps - 1e-7));
  return { start, end, fps, count, duration: end - start };
}

export function outputName(label, strength, extension) {
  let name = String(label || 'video');
  const dot = name.lastIndexOf('.');
  if (dot > 0) name = name.slice(0, dot);
  name = Array.from(name, ch => /[a-zA-Z0-9_-]/.test(ch) ? ch : '-').join('');
  while (name.includes('--')) name = name.split('--').join('-');
  name = name.slice(0, 80);
  while (name.startsWith('-')) name = name.slice(1);
  while (name.endsWith('-')) name = name.slice(0, -1);
  return (name || 'video') + '-magnified-' + Number(strength).toFixed(1) + 'x.' + extension;
}

export function formatTime(t) {
  if (!Number.isFinite(t) || t < 0) t = 0;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return String(m) + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

export function validateVideoFile(file) {
  if (!file) throw new Error('Choose a video file.');
  if (!file.size) throw new Error('The selected file is empty.');
  const ext = String(file.name || '').split('.').pop().toLowerCase();
  if (!(file.type || '').startsWith('video/') && !['mp4', 'webm', 'mov', 'm4v', 'ogv', 'ogg', 'mkv', 'avi'].includes(ext)) {
    throw new Error('Choose a video file, such as MP4, WebM, or MOV.');
  }
}
