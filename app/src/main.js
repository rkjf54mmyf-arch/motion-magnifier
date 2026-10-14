/*
 * Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
 */

import './styles.css';
import { CaricatureEngine, PROC_W, PROC_H } from './engine/pipeline.js';
import { drawWatermark, WATERMARK_TEXT } from './watermark.js';

const SAMPLE_URL = '/sample_limp.mp4';

const app = document.getElementById('app');
app.innerHTML = `
  <header class="top">
    <div class="brand">
      <h1>Motion <span>Magnifier</span></h1>
      <p>Video motion caricature — like drawing a bigger nose. A limp gets worse. A golf miss gets louder. Pixels move; they do not glow.</p>
    </div>
    <div class="engine-chip">
      <b>optical flow</b>
      <b>320×180</b>
      <b>residual warp</b>
    </div>
  </header>

  <div class="layout">
    <aside class="rail">
      <div class="section-label">Source</div>
      <label class="file-btn">Load any video
        <input type="file" id="file" accept="video/*" />
      </label>
      <div class="row-btns">
        <button type="button" class="ghost" id="sampleBtn">Sample limp</button>
        <button type="button" class="ghost" id="resetBtn" disabled>Reset</button>
      </div>

      <div class="strength">
        <div class="strength-head">
          <span>Strength</span>
          <strong id="ampVal">4.0×</strong>
        </div>
        <input type="range" id="amp" min="1" max="8" step="0.1" value="4" />
        <p class="hint">1× = original motion. Higher multiplies residual displacement after subtracting slow IIR mean (camera pan stays put).</p>
      </div>

      <div class="section-label" style="margin-top:18px">Transport</div>
      <button type="button" class="primary" id="playBtn" disabled>Play</button>
      <div class="row-btns">
        <button type="button" class="amber" id="exportBtn" disabled>Export WebM</button>
        <button type="button" class="ghost" id="pauseLook" disabled>Frame →</button>
      </div>
      <p class="status" id="status">Load a clip or the built-in asymmetric limp walker.</p>
    </aside>

    <div class="stage-wrap" id="stageWrap">
      <div class="drop-overlay">Drop video</div>
      <div class="stage">
        <div class="panel original">
          <span class="tag">Original</span>
          <video id="vid" playsinline muted loop></video>
        </div>
        <div class="panel caricature">
          <span class="tag">Caricature</span>
          <canvas id="out"></canvas>
        </div>
      </div>
      <p class="owner-mark">${WATERMARK_TEXT}</p>
      <p class="footnote">
        Engine: coarse-to-fine block matching + Lucas–Kanade on a grid, residual = flow − slow mean,
        spatial smooth, bilinear warp by (strength − 1) × residual. Not frame-difference luminance.
      </p>
    </div>
  </div>

  <canvas id="proc" width="${PROC_W}" height="${PROC_H}" hidden></canvas>
`;

const vid = document.getElementById('vid');
const out = document.getElementById('out');
const proc = document.getElementById('proc');
const procCtx = proc.getContext('2d', { willReadFrequently: true, alpha: false });
const outCtx = out.getContext('2d', { alpha: false });
const amp = document.getElementById('amp');
const ampVal = document.getElementById('ampVal');
const playBtn = document.getElementById('playBtn');
const resetBtn = document.getElementById('resetBtn');
const exportBtn = document.getElementById('exportBtn');
const sampleBtn = document.getElementById('sampleBtn');
const statusEl = document.getElementById('status');
const fileInput = document.getElementById('file');
const stageWrap = document.getElementById('stageWrap');
const stepBtn = document.getElementById('pauseLook');

const engine = new CaricatureEngine({ width: PROC_W, height: PROC_H });
const outImage = procCtx.createImageData(PROC_W, PROC_H);

let objectUrl = null;
let playing = false;
let raf = 0;
let rvfc = 0;
let exporting = false;
let lastLabel = '';

function setStatus(msg) {
  statusEl.textContent = msg;
}

function strength() {
  return Number(amp.value);
}

amp.addEventListener('input', () => {
  ampVal.textContent = Number(amp.value).toFixed(1) + '×';
  if (!playing && engine.warmed && vid.readyState >= 2) {
    engine.rewarp(strength(), outImage.data);
    blit();
  }
});

function fitOutputCanvas() {
  const vw = vid.videoWidth || 640;
  const vh = vid.videoHeight || 360;
  out.width = PROC_W;
  out.height = PROC_H;
  const ar = `${vw} / ${vh}`;
  out.style.aspectRatio = ar;
  document.querySelectorAll('.panel').forEach((el) => {
    el.style.aspectRatio = ar;
  });
}

function blit() {
  procCtx.putImageData(outImage, 0, 0);
  outCtx.imageSmoothingEnabled = true;
  outCtx.drawImage(proc, 0, 0, out.width, out.height);
  drawWatermark(outCtx, out.width, out.height);
}

function grabProcFrame() {
  const vw = vid.videoWidth;
  const vh = vid.videoHeight;
  procCtx.fillStyle = '#000';
  procCtx.fillRect(0, 0, PROC_W, PROC_H);
  if (!vw || !vh) return null;
  const s = Math.min(PROC_W / vw, PROC_H / vh);
  const dw = vw * s;
  const dh = vh * s;
  const dx = (PROC_W - dw) * 0.5;
  const dy = (PROC_H - dh) * 0.5;
  procCtx.drawImage(vid, dx, dy, dw, dh);
  return procCtx.getImageData(0, 0, PROC_W, PROC_H);
}

function processOnce() {
  if (vid.readyState < 2) return;
  const src = grabProcFrame();
  if (!src) return;
  const st = engine.process(src.data, strength(), outImage.data);
  blit();
  if (st.warmed) {
    setStatus(
      `${playing ? 'Playing' : 'Frame'} · residual RMS ${st.rms.toFixed(2)}px  max ${st.max.toFixed(1)}px · ${PROC_W}×${PROC_H} flow`
    );
  }
}

function enable(on) {
  playBtn.disabled = !on;
  resetBtn.disabled = !on;
  exportBtn.disabled = !on;
  stepBtn.disabled = !on;
}

function stopLoop() {
  playing = false;
  cancelAnimationFrame(raf);
  if (vid.cancelVideoFrameCallback && rvfc) {
    try { vid.cancelVideoFrameCallback(rvfc); } catch {}
  }
  rvfc = 0;
  playBtn.textContent = 'Play';
}

function loop() {
  if (!playing) return;
  processOnce();
  if (vid.requestVideoFrameCallback) {
    rvfc = vid.requestVideoFrameCallback(() => loop());
  } else {
    raf = requestAnimationFrame(loop);
  }
}

function loadSrc(url, label) {
  stopLoop();
  engine.reset();
  lastLabel = label;
  if (objectUrl && objectUrl !== url) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
  setStatus(`Loading ${label}…`);
  enable(false);
  vid.onerror = () => setStatus('Could not load video.');
  vid.onloadeddata = () => {
    fitOutputCanvas();
    engine.reset();
    processOnce();
    enable(true);
    setStatus(`${label} ready · ${vid.videoWidth}×${vid.videoHeight} · press Play`);
  };
  vid.src = url;
  vid.load();
}

fileInput.addEventListener('change', () => {
  const f = fileInput.files?.[0];
  if (!f) return;
  objectUrl = URL.createObjectURL(f);
  loadSrc(objectUrl, f.name);
});

sampleBtn.addEventListener('click', () => {
  loadSrc(SAMPLE_URL, 'sample limp walker');
});

playBtn.addEventListener('click', () => {
  if (!vid.src) return;
  if (playing) {
    vid.pause();
    stopLoop();
    setStatus('Paused.');
  } else {
    vid.play();
    playing = true;
    playBtn.textContent = 'Pause';
    loop();
  }
});

resetBtn.addEventListener('click', () => {
  vid.pause();
  stopLoop();
  vid.currentTime = 0;
  engine.reset();
  const onSeeked = () => {
    vid.removeEventListener('seeked', onSeeked);
    processOnce();
    setStatus('Reset.');
  };
  vid.addEventListener('seeked', onSeeked);
});

stepBtn.addEventListener('click', () => {
  vid.pause();
  stopLoop();
  const fps = 30;
  const t = Math.min((vid.currentTime || 0) + 1 / fps, (vid.duration || 1) - 0.001);
  vid.currentTime = t;
  vid.addEventListener('seeked', function once() {
    vid.removeEventListener('seeked', once);
    processOnce();
  });
});

function seek(video, t) {
  return new Promise((resolve) => {
    const done = () => {
      video.removeEventListener('seeked', done);
      resolve();
    };
    video.addEventListener('seeked', done);
    video.currentTime = t;
  });
}

function pickMime() {
  const types = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const t of types) {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(t)) return t;
  }
  return 'video/webm';
}

exportBtn.addEventListener('click', async () => {
  if (!vid.src || exporting) return;
  if (typeof MediaRecorder === 'undefined') {
    setStatus('MediaRecorder is not available in this browser.');
    return;
  }
  exporting = true;
  enable(false);
  vid.pause();
  stopLoop();
  engine.reset();

  const mime = pickMime();
  const fps = 30;
  const recCanvas = document.createElement('canvas');
  recCanvas.width = 640;
  recCanvas.height = 360;
  const recCtx = recCanvas.getContext('2d', { alpha: false });
  const stream = recCanvas.captureStream(0);
  const track = stream.getVideoTracks()[0];
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 });
  const chunks = [];
  rec.ondataavailable = (e) => {
    if (e.data && e.data.size) chunks.push(e.data);
  };
  const stopped = new Promise((r) => { rec.onstop = r; });
  rec.start();

  const duration = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 5;
  const n = Math.max(1, Math.floor(duration * fps));
  try {
    for (let i = 0; i < n; i++) {
      setStatus(`Exporting ${i + 1}/${n}…`);
      await seek(vid, Math.min(i / fps, duration - 0.001));
      processOnce();
      recCtx.fillStyle = '#000';
      recCtx.fillRect(0, 0, recCanvas.width, recCanvas.height);
      recCtx.imageSmoothingEnabled = true;
      recCtx.drawImage(out, 0, 0, recCanvas.width, recCanvas.height);
      drawWatermark(recCtx, recCanvas.width, recCanvas.height);
      if (track.requestFrame) track.requestFrame();
      await new Promise((r) => setTimeout(r, 16));
    }
  } catch (err) {
    setStatus('Export failed: ' + (err && err.message ? err.message : err));
    try { rec.stop(); } catch {}
    exporting = false;
    enable(true);
    return;
  }
  rec.stop();
  await stopped;
  const blob = new Blob(chunks, { type: 'video/webm' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'motion-caricature.webm';
  a.click();
  setStatus(`Exported ${blob.size} bytes WebM (${mime}).`);
  exporting = false;
  enable(true);
});

vid.addEventListener('ended', () => {
  if (vid.loop) return;
  stopLoop();
  setStatus('Finished.');
});

window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.code === 'Space') {
    e.preventDefault();
    playBtn.click();
  } else if (e.key === 'r' || e.key === 'R') {
    resetBtn.click();
  }
});

['dragenter', 'dragover'].forEach((ev) => {
  stageWrap.addEventListener(ev, (e) => {
    e.preventDefault();
    stageWrap.classList.add('drag');
  });
});
['dragleave', 'drop'].forEach((ev) => {
  stageWrap.addEventListener(ev, (e) => {
    e.preventDefault();
    stageWrap.classList.remove('drag');
  });
});
stageWrap.addEventListener('drop', (e) => {
  const f = e.dataTransfer?.files?.[0];
  if (!f) return;
  objectUrl = URL.createObjectURL(f);
  loadSrc(objectUrl, f.name);
});

loadSrc(SAMPLE_URL, 'sample limp walker');
