/*
 * Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
 */

import { describe, it, expect } from 'vitest';
import { CaricatureEngine } from '../src/engine/pipeline.js';
import { analysisDimensions, dimensions, renderFrame, exportPlan, outputName, formatTime, validateVideoFile } from '../src/engine/render.js';
import { muxWebM, createWebCodecsWriter } from '../src/export.js';

function frame(w, h, shift = 0) {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const v = 128 + 55 * Math.sin((x - shift) * 0.21) + 45 * Math.cos(y * 0.17);
      a[i] = v; a[i + 1] = v; a[i + 2] = v; a[i + 3] = 255;
    }
  }
  return a;
}

describe('output dimensions', () => {
  it('preserves landscape and portrait orientation', () => {
    expect(dimensions(1920, 1080, 1280)).toEqual({ width: 1280, height: 720 });
    expect(dimensions(1080, 1920, 1280)).toEqual({ width: 720, height: 1280 });
    expect(dimensions(640, 640, 1280, { allowUpscale: false })).toEqual({ width: 640, height: 640 });
  });
  it('rejects unreadable dimensions', () => {
    expect(() => dimensions(0, 100)).toThrow();
    expect(() => analysisDimensions(100, NaN)).toThrow();
  });
  it.each([[1920,1080],[1080,1920],[500,500],[2000,100],[100,2000]])('processes %i by %i video', (w, h) => {
    const d = analysisDimensions(w, h);
    const e = new CaricatureEngine(d);
    const a = frame(d.width, d.height);
    const b = frame(d.width, d.height, 3);
    const analyzed = new Uint8ClampedArray(a.length);
    e.process(a, 1, analyzed);
    e.process(b, 1, analyzed);
    const out = new Uint8ClampedArray(b.length);
    renderFrame(e, b, out, d.width, d.height, 5);
    expect(out.length).toBe(b.length);
    expect(Array.from(out).every(Number.isFinite)).toBe(true);
    renderFrame(e, b, out, d.width, d.height, 1);
    expect(Buffer.compare(Buffer.from(out), Buffer.from(b))).toBe(0);
  });
});

describe('high-resolution rendering', () => {
  it('magnifies changing motion and returns original pixels after reset', () => {
    const w = 320, h = 180;
    const e = new CaricatureEngine({ width: w, height: h });
    const scratch = new Uint8ClampedArray(w * h * 4);
    const a = frame(w, h), b = frame(w, h, 4);
    e.process(a, 4, scratch);
    e.process(b, 4, scratch);
    const high = frame(w, h, 4);
    const out = new Uint8ClampedArray(high.length);
    renderFrame(e, high, out, w, h, 4);
    expect(Buffer.compare(Buffer.from(out), Buffer.from(high))).not.toBe(0);

    const big = new Uint8ClampedArray(640 * 360 * 4).fill(80);
    const bigOut = new Uint8ClampedArray(big.length);
    renderFrame(e, big, bigOut, 640, 360, 8);
    expect(bigOut[0]).toBe(80);
    expect(bigOut[big.length - 1]).toBe(255);

    e.reset();
    renderFrame(e, high, out, w, h, 4);
    expect(Buffer.compare(Buffer.from(out), Buffer.from(high))).toBe(0);
  });
  it('rejects invalid strength', () => {
    const e = new CaricatureEngine();
    const a = new Uint8ClampedArray(4);
    expect(() => renderFrame(e, a, a, 1, 1, NaN)).toThrow();
    expect(() => renderFrame(e, a, a, 1, 1, 9)).toThrow();
  });
});

describe('export settings', () => {
  it('plans a trimmed export', () => {
    expect(exportPlan(1, 3.5, 5, 30)).toEqual({ start: 1, end: 3.5, fps: 30, count: 75, duration: 2.5 });
  });
  it.each([[-1,2,5,30],[2,2,5,30],[3,2,5,30],[0,6,5,30],[0,121,200,30],[0,1,5,60],[NaN,1,5,30]])(
    'rejects invalid range %s to %s', (s,e,d,f) => {
      expect(() => exportPlan(s,e,d,f)).toThrow();
    });
  it('creates safe download names', () => {
    expect(outputName('my clip.mp4', 4, 'webm')).toBe('my-clip-magnified-4.0x.webm');
    expect(outputName('../秘密.mov', 2, 'png')).toBe('video-magnified-2.0x.png');
    expect(outputName('', 1, 'png')).toBe('video-magnified-1.0x.png');
  });
  it('validates input files', () => {
    expect(() => validateVideoFile({ name: 'a.mp4', type: 'video/mp4', size: 10 })).not.toThrow();
    expect(() => validateVideoFile({ name: 'a.MOV', type: '', size: 10 })).not.toThrow();
    expect(() => validateVideoFile({ name: 'a.txt', type: 'text/plain', size: 10 })).toThrow();
    expect(() => validateVideoFile({ name: 'a.mp4', type: 'video/mp4', size: 0 })).toThrow();
  });
  it('formats time', () => {
    expect(formatTime(0)).toBe('0:00.0');
    expect(formatTime(65.25)).toBe('1:05.3');
    expect(formatTime(Infinity)).toBe('0:00.0');
  });
});

describe('WebM writer', () => {
  it('writes a WebM container with multiple clusters', async () => {
    const chunks = Array.from({ length: 90 }, (_, i) => ({
      data: new Uint8Array([1,2,3]), timestamp: Math.round(i * 1e6 / 30), key: i % 30 === 0,
    }));
    const blob = muxWebM(chunks, { width: 320, height: 180, fps: 30, duration: 3 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(blob.type).toBe('video/webm');
    expect(Array.from(bytes.slice(0,4))).toEqual([0x1a,0x45,0xdf,0xa3]);
    expect(new TextDecoder('latin1').decode(bytes)).toContain('V_VP8');
  });
  it('rejects empty output and unordered frames', () => {
    expect(() => muxWebM([], { width: 2, height: 2, duration: 1 })).toThrow();
    expect(() => muxWebM([
      { data: new Uint8Array(1), timestamp: 10000, key: true },
      { data: new Uint8Array(1), timestamp: 0, key: false },
    ], { width: 2, height: 2, duration: 1 })).toThrow();
  });
  it('allows fallback when WebCodecs is unavailable', async () => {
    expect(await createWebCodecsWriter(null, 2, 2, 30, 1)).toBeNull();
  });
});
