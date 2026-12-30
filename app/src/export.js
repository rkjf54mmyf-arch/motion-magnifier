/*
 * Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
 */

/** Minimal WebM container writer. Frame timestamps are independent of processing speed. */
const enc = new TextEncoder();

function concat(parts) {
  let length = 0;
  for (const p of parts) length += p.length;
  const out = new Uint8Array(length);
  let offset = 0;
  for (const p of parts) { out.set(p, offset); offset += p.length; }
  return out;
}
function id(n) {
  const a = [];
  do { a.unshift(n % 256); n = Math.floor(n / 256); } while (n > 0);
  return Uint8Array.from(a);
}
function size(n) {
  // Eight-byte EBML size keeps offsets fixed and supports all practical exports.
  const a = new Uint8Array(8);
  a[0] = 1;
  for (let i = 7; i >= 1; i--) { a[i] = n % 256; n = Math.floor(n / 256); }
  return a;
}
function el(n, ...parts) {
  const data = concat(parts);
  return concat([id(n), size(data.length), data]);
}
function uint(n, value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid WebM integer.');
  return el(n, id(value));
}
function str(n, value) { return el(n, enc.encode(value)); }
function float(n, value) {
  const a = new Uint8Array(8);
  new DataView(a.buffer).setFloat64(0, value);
  return el(n, a);
}

/**
 * chunks: [{data: Uint8Array, timestamp: microseconds, key: boolean}]
 * duration: seconds
 */
export function muxWebM(chunks, { width, height, fps = 30, duration, codec = 'vp8' }) {
  if (!chunks.length) throw new Error('The encoder produced no video frames.');
  const codecId = codec === 'vp9' ? 'V_VP9' : codec === 'vp8' ? 'V_VP8' : null;
  if (!codecId) throw new Error('Unsupported video codec.');
  const header = el(0x1a45dfa3,
    uint(0x4286, 1), uint(0x42f7, 1), uint(0x42f2, 4), uint(0x42f3, 8),
    str(0x4282, 'webm'), uint(0x4287, 4), uint(0x42d5, 2));
  const info = el(0x1549a966,
    uint(0x2ad7b1, 1000000),
    float(0x4489, duration * 1000),
    str(0x4d80, 'Motion Magnifier'),
    str(0x5741, 'Motion Magnifier'));
  const tracks = el(0x1654ae6b, el(0xae,
    uint(0xd7, 1), uint(0x73c3, 1), uint(0x83, 1), uint(0x9c, 0),
    str(0x86, codecId), uint(0x23e383, Math.round(1e9 / fps)),
    el(0xe0, uint(0xb0, width), uint(0xba, height))));

  const clusters = [];
  let parts = [];
  let clusterTime = 0;
  const flush = () => {
    if (parts.length) clusters.push({ time: clusterTime, data: el(0x1f43b675, uint(0xe7, clusterTime), ...parts) });
    parts = [];
  };
  let previous = -1;
  for (const c of chunks) {
    const t = Math.round(c.timestamp / 1000);
    if (t < 0 || t < previous) throw new Error('Video frame timestamps are out of order.');
    previous = t;
    if (parts.length && ((c.key && t - clusterTime >= 1000) || t - clusterTime > 30000)) flush();
    if (!parts.length) clusterTime = t;
    const block = new Uint8Array(4 + c.data.length);
    block[0] = 0x81;
    new DataView(block.buffer).setInt16(1, t - clusterTime);
    block[3] = c.key ? 0x80 : 0;
    block.set(c.data, 4);
    parts.push(el(0xa3, block));
  }
  flush();

  let offset = info.length + tracks.length;
  const cues = [];
  for (const c of clusters) {
    cues.push(el(0xbb, uint(0xb3, c.time), el(0xb7, uint(0xf7, 1), uint(0xf1, offset))));
    offset += c.data.length;
  }
  const content = [info, tracks, ...clusters.map(c => c.data), el(0x1c53bb6b, ...cues)];
  let length = 0;
  for (const p of content) length += p.length;
  return new Blob([header, id(0x18538067), size(length), ...content], { type: 'video/webm' });
}

/** Use explicit frame timestamps when WebCodecs is available. */
export async function createWebCodecsWriter(canvas, width, height, fps, duration) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
  const bitrate = Math.min(16_000_000, Math.max(2_000_000, Math.round(width * height * fps * 0.15)));
  let config = null;
  for (const [name, codec] of [['vp8', 'vp8'], ['vp9', 'vp09.00.41.08']]) {
    try {
      const candidate = { codec, width, height, bitrate, framerate: fps, latencyMode: 'quality' };
      const support = await VideoEncoder.isConfigSupported(candidate);
      if (support.supported) { config = { name, candidate }; break; }
    } catch {}
  }
  if (!config) return null;
  const chunks = [];
  let failure = null;
  const encoder = new VideoEncoder({
    output(chunk) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      chunks.push({ data, timestamp: chunk.timestamp, key: chunk.type === 'key' });
    },
    error(error) { failure = error; },
  });
  encoder.configure(config.candidate);
  let index = 0;
  let closed = false;
  const close = () => {
    if (!closed) {
      closed = true;
      try { if (encoder.state !== 'closed') encoder.close(); } catch {}
    }
  };
  return {
    async write(i) {
      if (failure) throw failure;
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round(i * 1e6 / fps),
        duration: Math.round(1e6 / fps),
      });
      try {
        encoder.encode(frame, { keyFrame: index++ % (fps * 2) === 0 });
      } finally {
        frame.close();
      }
      while (encoder.encodeQueueSize > 4) {
        if (failure) throw failure;
        await new Promise(resolve => setTimeout(resolve, 2));
      }
      if (failure) throw failure;
    },
    async finish() {
      try {
        await encoder.flush();
        if (failure) throw failure;
        return muxWebM(chunks, { width, height, fps, duration, codec: config.name });
      } finally { close(); }
    },
    cancel: close,
  };
}
