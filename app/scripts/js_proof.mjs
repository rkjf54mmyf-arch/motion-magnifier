/*
 * Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
 */

/**
 * Run the in-app CaricatureEngine on the sample limp clip and write proof PNGs.
 * Input: raw RGBA 320x180 frames (from ffmpeg).
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { CaricatureEngine, PROC_W, PROC_H } from '../src/engine/pipeline.js';

const W = PROC_W;
const H = PROC_H;
const FRAME = W * H * 4;
const STRENGTH = 5;

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(tag, data) {
  const t = Buffer.from(tag);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crcBuf = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcBuf));
  return Buffer.concat([len, t, data, crc]);
}

function writePng(path, rgba, w, h) {
  const raw = [];
  for (let y = 0; y < h; y++) {
    raw.push(Buffer.from([0]));
    const row = Buffer.alloc(w * 3);
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      row[x * 3] = rgba[i];
      row[x * 3 + 1] = rgba[i + 1];
      row[x * 3 + 2] = rgba[i + 2];
    }
    raw.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(raw), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(path, png);
}

function isRightFoot(r, g, b) {
  // amber marker ~ (255, 168, 40)
  const dr = r - 255;
  const dg = g - 168;
  const db = b - 40;
  return dr * dr + dg * dg + db * db < 70 * 70;
}

function footStats(rgba) {
  let sx = 0, sy = 0, n = 0, minY = 1e9, maxY = -1, minX = 1e9, maxX = -1;
  let lowX = 0, lowY = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (!isRightFoot(rgba[i], rgba[i + 1], rgba[i + 2])) continue;
      sx += x;
      sy += y;
      n++;
      if (y > maxY) { maxY = y; lowX = x; lowY = y; }
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (x < minX) minX = x;
    }
  }
  if (!n) return null;
  return { cx: sx / n, cy: sy / n, n, minX, maxX, minY, maxY, lowX, lowY };
}

function annotate(rgba, foot, color) {
  const out = new Uint8ClampedArray(rgba);
  const paint = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    out[i] = color[0];
    out[i + 1] = color[1];
    out[i + 2] = color[2];
  };
  if (foot) {
    const x = Math.round(foot.maxX);
    const y = Math.round(foot.maxY);
    for (let d = -12; d <= 12; d++) {
      paint(x + d, y);
      paint(x, y + d);
    }
  }
  // title bar
  for (let y = 0; y < 14; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      out[i] = Math.round(out[i] * 0.3);
      out[i + 1] = Math.round(out[i + 1] * 0.3);
      out[i + 2] = Math.round(out[i + 2] * 0.3);
    }
  }
  return out;
}

function sideBySide(a, b, wa, ha) {
  const w = wa * 2;
  const h = ha;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < ha; y++) {
    for (let x = 0; x < wa; x++) {
      const si = (y * wa + x) * 4;
      const li = (y * w + x) * 4;
      const ri = (y * w + (x + wa)) * 4;
      out[li] = a[si]; out[li + 1] = a[si + 1]; out[li + 2] = a[si + 2]; out[li + 3] = 255;
      out[ri] = b[si]; out[ri + 1] = b[si + 1]; out[ri + 2] = b[si + 2]; out[ri + 3] = 255;
    }
  }
  return { rgba: out, w, h };
}

const RAW = '/tmp/limp320.rgba';
const SAMPLE = fileURLToPath(new URL('../public/sample_limp.mp4', import.meta.url));
if (!existsSync(RAW)) {
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', SAMPLE, '-vf', `scale=${W}:${H}`,
    '-f', 'rawvideo', '-pix_fmt', 'rgba', RAW], { stdio: 'inherit' });
}
const raw = readFileSync(RAW);
const nFrames = raw.length / FRAME;
console.log('frames', nFrames, 'bytes', raw.length);

const engine = new CaricatureEngine({ width: W, height: H });
const out = new Uint8ClampedArray(FRAME);

let best = null;
const series = [];

for (let i = 0; i < nFrames; i++) {
  const src = new Uint8ClampedArray(raw.buffer, raw.byteOffset + i * FRAME, FRAME);
  engine.process(src, STRENGTH, out);
  const fo = footStats(src);
  const fc = footStats(out);
  const rec = {
    i,
    origMaxX: fo?.maxX ?? null,
    origMaxY: fo?.maxY ?? null,
    carMaxX: fc?.maxX ?? null,
    carMaxY: fc?.maxY ?? null,
    dX: fo && fc ? fc.maxX - fo.maxX : 0,
    dY: fo && fc ? fc.maxY - fo.maxY : 0,
  };
  series.push(rec);
  const score = rec.dX + rec.dY; // extra travel of the hitching foot extent
  if (fo && fc && (best === null || score > best.score)) {
    best = {
      score,
      i,
      orig: new Uint8ClampedArray(src),
      car: new Uint8ClampedArray(out),
      fo,
      fc,
      rec,
    };
  }
}

if (!best) {
  console.error('no foot detected');
  process.exit(1);
}

const origMaxX = Math.max(...series.map(s => s.origMaxX ?? -1));
const origMaxY = Math.max(...series.map(s => s.origMaxY ?? -1));
const carMaxX = Math.max(...series.map(s => s.carMaxX ?? -1));
const carMaxY = Math.max(...series.map(s => s.carMaxY ?? -1));
console.log('TRAVEL original maxXY', origMaxX, origMaxY, 'caricature maxXY', carMaxX, carMaxY);

console.log('best frame', best.i, best.rec);


const origA = annotate(best.orig, best.fo, [80, 220, 255]);
const carA = annotate(best.car, best.fc, [255, 168, 40]);
const pair = sideBySide(origA, carA, W, H);

const proof = fileURLToPath(new URL('../proof', import.meta.url));
writePng(proof + '/original_hitch.png', origA, W, H);
writePng(proof + '/caricature_hitch.png', carA, W, H);
writePng(proof + '/side_by_side.png', pair.rgba, pair.w, pair.h);

const lines = [
  `Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. All rights reserved.`,
  `engine=JS CaricatureEngine (same as the Vite app)`,
  `proc=${W}x${H}`,
  `strength=${STRENGTH}  extraWarp=(strength-1)*residual`,
  `best_frame=${best.i}  (max extra extent of right/amber foot)`,
  `original_right_foot_extent_xy=${best.fo.maxX},${best.fo.maxY}`,
  `caricature_right_foot_extent_xy=${best.fc.maxX},${best.fc.maxY}`,
  `delta_x=${best.rec.dX}px (forward extra; hitch bigger if >0)`,
  `delta_y=${best.rec.dY}px (downward extra; hitch bigger if >0)`,
  `original_centroid=${best.fo.cx.toFixed(1)},${best.fo.cy.toFixed(1)}`,
  `caricature_centroid=${best.fc.cx.toFixed(1)},${best.fc.cy.toFixed(1)}`,
  `centroid_delta=${(best.fc.cx - best.fo.cx).toFixed(1)},${(best.fc.cy - best.fo.cy).toFixed(1)}`,
  `clip_original_right_foot_max_xy=${origMaxX},${origMaxY}`,
  `clip_caricature_right_foot_max_xy=${carMaxX},${carMaxY}`,
  `clip_extra_travel_px=${carMaxX - origMaxX},${carMaxY - origMaxY}`,
];
writeFileSync(proof + '/metrics.txt', lines.join('\n') + '\n');
console.log(lines.join('\n'));
