/*
 * Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
 */

import './styles.css';
import { CaricatureEngine } from './engine/pipeline.js';
import { analysisDimensions, dimensions, renderFrame, exportPlan, outputName, formatTime, validateVideoFile, MAX_EXPORT_SECONDS } from './engine/render.js';
import { createWebCodecsWriter } from './export.js';
import { drawWatermark, DOCUMENT_WATERMARK } from './watermark.js';

const SAMPLE_URL = __SAMPLE_URL__;
const app = document.getElementById('app');
app.innerHTML = `
  <div class="document-mark">${DOCUMENT_WATERMARK}</div>
  <header class="top">
    <div class="brand">
      <h1>Motion <span>Magnifier</span></h1>
      <p>Exaggerate small movements in a video. Your video is processed on this device and is not uploaded.</p>
    </div>
    <div class="engine-chip"><b>version 1.0.0</b><b>local processing</b></div>
  </header>

  <div class="layout">
    <aside class="rail" id="controls">
      <div class="section-label">Video</div>
      <label class="file-btn">Open video<input type="file" id="file" accept="video/*,.mp4,.webm,.mov,.m4v,.mkv" /></label>
      <div class="row-btns">
        <button type="button" class="ghost" id="sampleBtn">Use sample video</button>
        <button type="button" class="ghost" id="resetBtn" disabled>Reset</button>
      </div>

      <div class="strength">
        <div class="strength-head"><label for="amp">Strength</label><strong id="ampVal">4.0×</strong></div>
        <input type="range" id="amp" min="1" max="8" step="0.1" value="4" />
        <p class="hint">1× leaves the original motion unchanged. Higher values exaggerate changes in movement.</p>
      </div>

      <div class="strength">
        <div class="section-label">Playback</div>
        <div class="row-btns">
          <button type="button" class="primary" id="playBtn" disabled>Play</button>
          <button type="button" class="ghost" id="pauseLook" disabled>Next frame</button>
        </div>
        <label class="check"><input type="checkbox" id="loop" checked /> Loop playback</label>
        <div class="time" id="time">0:00.0 / 0:00.0</div>
        <input type="range" id="seek" aria-label="Video position" min="0" max="1" step="0.01" value="0" disabled />
      </div>

      <div class="strength">
        <div class="section-label">Export</div>
        <label class="field">Resolution
          <select id="resolution">
            <option value="640">640 px — faster</option>
            <option value="1280" selected>1280 px — standard</option>
            <option value="1920">1920 px — detailed</option>
          </select>
        </label>
        <label class="field">Layout
          <select id="layout">
            <option value="single">Magnified video only</option>
            <option value="compare">Original and magnified, side by side</option>
          </select>
        </label>
        <div class="row-btns">
          <label class="field">Start (seconds)<input id="trimStart" type="number" min="0" step="0.1" value="0" /></label>
          <label class="field">End (seconds)<input id="trimEnd" type="number" min="0" step="0.1" value="0" /></label>
        </div>
        <label class="field">Frame rate
          <select id="fps"><option value="15">15 frames/s</option><option value="24">24 frames/s</option><option value="30" selected>30 frames/s</option></select>
        </label>
        <button type="button" class="amber" id="exportBtn" disabled>Export video</button>
        <button type="button" class="ghost spaced" id="snapshotBtn" disabled>Save current frame as PNG</button>
        <button type="button" class="ghost spaced" id="cancelBtn" hidden>Cancel export</button>
        <progress id="progress" max="1" value="0" hidden></progress>
        <p class="hint">Exported video is WebM, without audio. Up to 120 seconds per export. The owner watermark remains on all exported images and videos.</p>
      </div>
      <p class="status" id="status" role="status" aria-live="polite">Open a video or use the sample.</p>
    </aside>

    <div class="stage-wrap" id="stageWrap">
      <div class="drop-overlay">Drop video here</div>
      <div class="stage">
        <div class="panel original"><span class="tag">Original</span><video id="vid" playsinline muted loop preload="auto"></video></div>
        <div class="panel caricature"><span class="tag">Magnified</span><canvas id="out"></canvas></div>
      </div>
      <div id="result" hidden></div>
      <p class="footnote">Works best with a stationary camera and a clearly visible subject. Very large movements can cause distortion; reduce Strength if this happens. Keyboard: Space to play or pause, R to return to the beginning.</p>
      <p class="footnote">Motion Magnifier is solely owned by Viorel Badescu, an individual. Sold as-is.</p>
      <div class="document-mark">${DOCUMENT_WATERMARK}</div>
    </div>
  </div>
`;

const $ = id => document.getElementById(id);
const vid = $('vid');
const out = $('out');
const outCtx = out.getContext('2d', { alpha: false });
const proc = document.createElement('canvas');
const procCtx = proc.getContext('2d', { willReadFrequently: true, alpha: false });
const full = document.createElement('canvas');
const fullCtx = full.getContext('2d', { willReadFrequently: true, alpha: false });

let engine = new CaricatureEngine();
let analysisOut = null;
let sourceImage = null;
let outputImage = null;
let objectUrl = null;
let ready = false;
let playing = false;
let busy = false;
let cancelled = false;
let generation = 0;
let raf = 0;
let label = 'video';
let cancelLoading = null;
let resultUrls = [];

function setStatus(message, error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}
function strength() { return Number($('amp').value); }
function showError(e) { setStatus(e && e.message ? e.message : String(e), true); }

function syncControls() {
  const disabled = !ready || busy || !ready;
  for (const id of ['playBtn','resetBtn','pauseLook','exportBtn','snapshotBtn','seek','amp',
                    'resolution','layout','trimStart','trimEnd','fps','loop']) {
    $(id).disabled = id === 'amp' ? busy : disabled;
  }
  $('file').disabled = busy;
  $('sampleBtn').disabled = busy;
  $('cancelBtn').hidden = !busy;
  $('progress').hidden = !busy;
  $('playBtn').textContent = playing ? 'Pause' : 'Play';
}

function updateTime() {
  const d = Number.isFinite(vid.duration) ? vid.duration : 0;
  $('seek').value = String(vid.currentTime || 0);
  $('time').textContent = formatTime(vid.currentTime) + ' / ' + formatTime(d);
}

function pause() {
  playing = false;
  vid.pause();
  cancelAnimationFrame(raf);
  raf = 0;
  $('playBtn').textContent = 'Play';
}

function configure() {
  const a = analysisDimensions(vid.videoWidth, vid.videoHeight);
  proc.width = a.width; proc.height = a.height;
  engine = new CaricatureEngine(a);
  analysisOut = new Uint8ClampedArray(a.width * a.height * 4);
  configureOutput();
}

function configureOutput() {
  const d = dimensions(vid.videoWidth, vid.videoHeight, Number($('resolution').value), { allowUpscale: false });
  full.width = out.width = d.width;
  full.height = out.height = d.height;
  sourceImage = fullCtx.createImageData(d.width, d.height);
  outputImage = fullCtx.createImageData(d.width, d.height);
  for (const panel of document.querySelectorAll('.panel')) {
    panel.style.aspectRatio = vid.videoWidth + ' / ' + vid.videoHeight;
  }
}

function processCurrent(reuseSource = false) {
  if (vid.readyState < 2 || !sourceImage) return false;
  if (!reuseSource) {
    procCtx.drawImage(vid, 0, 0, proc.width, proc.height);
    const small = procCtx.getImageData(0, 0, proc.width, proc.height);
    // Analyze at low resolution; render the resulting displacement at output resolution.
    engine.process(small.data, 1, analysisOut);
    fullCtx.drawImage(vid, 0, 0, full.width, full.height);
    sourceImage = fullCtx.getImageData(0, 0, full.width, full.height);
  }
  renderFrame(engine, sourceImage.data, outputImage.data, out.width, out.height, strength());
  outCtx.putImageData(outputImage, 0, 0);
  drawWatermark(outCtx, out.width, out.height);
  updateTime();
  return true;
}

function clearResult() {
  for (const url of resultUrls) URL.revokeObjectURL(url);
  resultUrls = [];
  const box = $('result');
  box.replaceChildren();
  box.hidden = true;
}

async function loadVideo(file = null) {
  if (busy) return;
  if (file) {
    try { validateVideoFile(file); }
    catch (e) { showError(e); return; }
  }
  const gen = ++generation;
  if (cancelLoading) { cancelLoading(); cancelLoading = null; }
  pause();
  ready = false;
  clearResult();
  syncControls();
  if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
  label = file ? file.name : 'sample_limp.mp4';
  const url = file ? (objectUrl = URL.createObjectURL(file)) : SAMPLE_URL;
  setStatus('Loading ' + label + '…');
  outCtx.fillStyle = '#000';
  outCtx.fillRect(0, 0, out.width, out.height);

  await new Promise(resolve => {
    let finished = false;
    let resolvingDuration = false;
    const finish = error => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      vid.removeEventListener('loadeddata', onData);
      vid.removeEventListener('durationchange', onDuration);
      vid.removeEventListener('error', onError);
      vid.removeEventListener('seeked', onInitialSeek);
      if (gen === generation) {
        cancelLoading = null;
        if (error) {
          ready = false;
          sourceImage = null;
          showError(error);
        } else {
          try {
            configure();
            vid.loop = $('loop').checked;
            $('seek').max = String(vid.duration);
            $('trimStart').value = '0';
            $('trimStart').max = String(vid.duration);
            $('trimEnd').max = String(vid.duration);
            // Round downward to milliseconds so the default never exceeds the source.
            $('trimEnd').value = String(Math.floor(Math.min(vid.duration, MAX_EXPORT_SECONDS) * 1000) / 1000);
            processCurrent();
            ready = true;
            setStatus(label + ' ready · ' + vid.videoWidth + '×' + vid.videoHeight +
              (vid.duration > MAX_EXPORT_SECONDS ? ' · Export is set to the first 120 seconds; change the range as needed.' : ''));
          } catch (e) {
            ready = false;
            showError(e);
          }
        }
        syncControls();
      }
      resolve();
    };
    const onError = () => finish(new Error('Could not open this video. Try an MP4 (H.264) or WebM file supported by your browser.'));
    const finishDuration = () => {
      if (!Number.isFinite(vid.duration) || vid.duration <= 0) {
        finish(new Error('Could not determine the length of this video.'));
        return;
      }
      finish(null);
    };
    const onInitialSeek = () => {
      if (resolvingDuration === 'returning') finishDuration();
    };
    const onDuration = () => {
      if (resolvingDuration === true && Number.isFinite(vid.duration)) {
        resolvingDuration = 'returning';
        if (vid.currentTime === 0) finishDuration();
        else vid.currentTime = 0;
      }
    };
    const onData = () => {
      if (!vid.videoWidth || !vid.videoHeight) { onError(); return; }
      if (Number.isFinite(vid.duration)) finishDuration();
      else {
        resolvingDuration = true;
        vid.currentTime = 1e101;
      }
    };
    const timer = setTimeout(() => finish(new Error('Opening the video took too long. Try converting it to MP4 or WebM.')), 20000);
    cancelLoading = () => finish(new Error('Loading cancelled.'));
    vid.addEventListener('loadeddata', onData);
    vid.addEventListener('durationchange', onDuration);
    vid.addEventListener('error', onError);
    vid.addEventListener('seeked', onInitialSeek);
    vid.src = url;
    vid.load();
  });
}

function seekVideo(time) {
  return new Promise((resolve, reject) => {
    const target = Math.max(0, Math.min(time, Math.max(0, vid.duration - 0.001)));
    if (!vid.seeking && Math.abs(vid.currentTime - target) < 0.000001) {
      resolve();
      return;
    }
    const cleanup = () => {
      clearTimeout(timer);
      vid.removeEventListener('seeked', done);
      vid.removeEventListener('error', failed);
    };
    const done = () => { cleanup(); resolve(); };
    const failed = () => { cleanup(); reject(new Error('Could not read a frame from this video.')); };
    const timer = setTimeout(() => { cleanup(); reject(new Error('Reading the video took too long.')); }, 15000);
    vid.addEventListener('seeked', done);
    vid.addEventListener('error', failed);
    vid.currentTime = target;
  });
}

let lastTime = -1;
function tick() {
  if (!playing) return;
  try {
    const t = vid.currentTime;
    if (t !== lastTime) {
      if (t < lastTime) engine.reset();
      processCurrent();
      lastTime = t;
    }
  } catch (e) {
    pause();
    showError(e);
    return;
  }
  raf = requestAnimationFrame(tick);
}

async function togglePlay() {
  if (!ready || busy) return;
  if (playing) {
    pause();
    setStatus('Paused.');
    return;
  }
  const gen = generation;
  try {
    if (vid.currentTime >= vid.duration - 0.01) {
      await seekVideo(0);
      engine.reset();
    }
    await vid.play();
    if (gen !== generation || busy) { vid.pause(); return; }
    playing = true;
    lastTime = -1;
    syncControls();
    setStatus('Playing.');
    raf = requestAnimationFrame(tick);
  } catch (e) {
    pause();
    showError(e);
  }
}

let seekingUI = false;
async function moveTo(time, reset = false) {
  if (!ready || busy || seekingUI) return;
  pause();
  seekingUI = true;
  const gen = generation;
  try {
    if (reset) {
      engine.reset();
      await seekVideo(time);
      if (gen === generation) processCurrent();
    } else {
      // Analyze the preceding frame so a seek or step shows the correct motion.
      const delta = 1 / 30;
      engine.reset();
      if (time > 0) {
        await seekVideo(Math.max(0, time - delta));
        if (gen !== generation) return;
        processCurrent();
      }
      await seekVideo(time);
      if (gen === generation) processCurrent();
    }
  } catch (e) {
    if (gen === generation) showError(e);
  } finally {
    seekingUI = false;
  }
}

function makeCanvas(width, height) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  return c;
}

function compose(canvas, comparison) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const offset = comparison ? out.width : 0;
  if (comparison) ctx.drawImage(vid, 0, 0, out.width, out.height);
  ctx.drawImage(out, offset, 0, out.width, out.height);
  if (comparison) {
    ctx.save();
    const size = Math.max(12, Math.round(out.height * 0.04));
    ctx.font = '600 ' + size + 'px system-ui, sans-serif';
    ctx.textBaseline = 'top';
    for (const [x, text] of [[0, 'Original'], [offset, 'Magnified']]) {
      const w = ctx.measureText(text).width;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(x + 6, 6, w + 12, size + 10);
      ctx.fillStyle = '#fff';
      ctx.fillText(text, x + 12, 11);
    }
    ctx.restore();
  }
  return canvas;
}

function showResult(blob, name, kind) {
  clearResult();
  const url = URL.createObjectURL(blob);
  resultUrls.push(url);
  const box = $('result');
  const title = document.createElement('p');
  title.textContent = 'Saved: ' + name;
  const preview = document.createElement(kind === 'image' ? 'img' : 'video');
  preview.src = url;
  if (kind === 'video') { preview.controls = true; preview.playsInline = true; }
  else preview.alt = 'Saved magnified frame';
  const a = document.createElement('a');
  a.href = url; a.download = name; a.textContent = 'Download again';
  box.append(title, preview, a);
  box.hidden = false;
  a.click();
}

function chooseRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const mime of ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm']) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return null;
}

function createFallbackWriter(canvas, fps) {
  const mime = chooseRecorderMime();
  if (!mime) throw new Error('This browser cannot export video. Use a current version of Chrome, Edge, Firefox, or Safari.');
  const stream = canvas.captureStream(0);
  const track = stream.videoTracks ? null : stream.getVideoTracks()[0];
  let recorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000 });
  } catch (e) {
    stream.getTracks().forEach(t => t.stop());
    throw e;
  }
  const chunks = [];
  let failure = null;
  recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  recorder.onerror = e => { failure = e.error || new Error('Video recording failed.'); };
  const stopped = new Promise(resolve => { recorder.onstop = resolve; });
  recorder.start();
  let deadline = performance.now();
  const cleanup = () => stream.getTracks().forEach(t => t.stop());
  return {
    async write() {
      if (failure) throw failure;
      if (track.requestFrame) track.requestFrame();
      deadline += 1000 / fps;
      await new Promise(resolve => setTimeout(resolve, Math.max(0, deadline - performance.now())));
    },
    async finish() {
      recorder.stop();
      await stopped;
      cleanup();
      if (failure) throw failure;
      return new Blob(chunks, { type: 'video/webm' });
    },
    cancel() {
      if (recorder.state !== 'inactive') recorder.stop();
      cleanup();
    },
  };
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function exportVideo() {
  if (!ready || busy || seekingUI) return;
  let plan;
  try {
    if ($('trimStart').value.trim() === '' || $('trimEnd').value.trim() === '') {
      throw new Error('Enter valid start and end times.');
    }
    plan = exportPlan($('trimStart').value, $('trimEnd').value, vid.duration, Number($('fps').value));
  } catch (e) { showError(e); return; }

  pause();
  busy = true;
  cancelled = false;
  syncControls();
  $('progress').value = 0;
  let writer = null;
  const chosenStrength = strength();
  const comparison = $('layout').value === 'compare';
  const canvas = makeCanvas(out.width * (comparison ? 2 : 1), out.height);
  let completed = false;
  let message = '';
  let isError = false;

  try {
    setStatus('Preparing export…');
    writer = await createWebCodecsWriter(canvas, canvas.width, canvas.height, plan.fps, plan.duration);
    if (!writer) writer = createFallbackWriter(canvas, plan.fps);
    engine.reset();
    for (let i = 0; i < plan.count; i++) {
      if (cancelled) throw new DOMException('Export cancelled.', 'AbortError');
      await seekVideo(plan.start + i / plan.fps);
      processCurrent();
      compose(canvas, comparison);
      await writer.write(i);
      $('progress').value = String((i + 1) / plan.count);
      if (i % 3 === 0) {
        setStatus('Exporting frame ' + (i + 1) + ' of ' + plan.count + '…');
        await sleep(0);
      }
    }
    if (cancelled) throw new DOMException('Export cancelled.', 'AbortError');
    const blob = await writer.finish();
    writer = null;
    if (cancelled) throw new DOMException('Export cancelled.', 'AbortError');
    if (!blob.size) throw new Error('The exported video was empty.');
    showResult(blob, outputName(label, chosenStrength, 'webm'), 'video');
    completed = true;
    message = 'Export complete · ' + formatTime(plan.duration) + ' · ' + canvas.width + '×' + canvas.height;
  } catch (e) {
    if (e && e.name === 'AbortError') message = 'Export cancelled. No video was saved.';
    else { message = 'Export failed: ' + (e && e.message ? e.message : String(e)); isError = true; }
  } finally {
    if (writer) writer.cancel();
    try {
      engine.reset();
      await seekVideo(plan.start);
      processCurrent();
    } catch (e) {
      if (completed) { message += '. Reload the video to continue playing.'; }
      else if (!isError) { message = e.message; isError = true; }
    }
    busy = false;
    syncControls();
    setStatus(message, isError);
  }
}

async function snapshot() {
  if (!ready || busy || seekingUI) return;
  pause();
  try {
    const comparison = $('layout').value === 'compare';
    const canvas = compose(makeCanvas(out.width * (comparison ? 2 : 1), out.height), comparison);
    const blob = await new Promise((resolve, reject) => canvas.toBlob(
      b => b ? resolve(b) : reject(new Error('Could not save the image.')), 'image/png'));
    showResult(blob, outputName(label, strength(), 'png'), 'image');
    setStatus('Current frame saved as PNG.');
  } catch (e) { showError(e); }
}

$('file').addEventListener('change', () => {
  const f = $('file').files && $('file').files[0];
  $('file').value = '';
  if (f) loadVideo(f);
});
$('sampleBtn').addEventListener('click', () => loadVideo());
$('playBtn').addEventListener('click', togglePlay);
$('resetBtn').addEventListener('click', async () => {
  await moveTo(0, true);
  if (ready) setStatus('Returned to the beginning.');
});
$('pauseLook').addEventListener('click', async () => {
  const wasPlaying = playing;
  if (!ready || busy) return;
  const next = Math.min(vid.duration - 0.001, Math.max(0, vid.currentTime) + 1 / 30);
  if (!wasPlaying && !seekingUI) {
    // Preserve temporal history when stepping forward through consecutive frames.
    seekingUI = true;
    pause();
    try { await seekVideo(next); processCurrent(); }
    catch (e) { showError(e); }
    finally { seekingUI = false; }
  } else await moveTo(next);
});
$('seek').addEventListener('input', () => {
  $('time').textContent = formatTime(Number($('seek').value)) + ' / ' + formatTime(vid.duration);
});
let pendingSeek = null;
async function scrub() {
  if (seekingUI) return;
  while (pendingSeek !== null) {
    const t = pendingSeek;
    pendingSeek = null;
    await moveTo(t);
  }
}
$('seek').addEventListener('change', () => {
  pause();
  pendingSeek = Number($('seek').value);
  scrub();
});
$('loop').addEventListener('change', () => { vid.loop = $('loop').checked; });
vid.addEventListener('ended', () => {
  pause();
  if (ready && !busy) setStatus('Finished.');
});
$('amp').addEventListener('input', () => {
  $('ampVal').textContent = strength().toFixed(1) + '×';
  if (ready && !playing && !busy) processCurrent(true);
});
$('resolution').addEventListener('change', () => {
  if (!ready || busy) return;
  // Rerender the current frame at the new resolution without advancing the analysis.
  configureOutput();
  fullCtx.drawImage(vid, 0, 0, full.width, full.height);
  sourceImage = fullCtx.getImageData(0, 0, full.width, full.height);
  processCurrent(true);
});
$('exportBtn').addEventListener('click', exportVideo);
$('cancelBtn').addEventListener('click', () => { cancelled = true; setStatus('Cancelling export…'); });
$('snapshotBtn').addEventListener('click', snapshot);

window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat && e.code !== 'Space') return;
  const target = e.target;
  if (target && (target.isContentEditable || ['INPUT','TEXTAREA','SELECT','BUTTON','VIDEO','A'].includes(target.tagName))) return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) togglePlay();
  } else if (e.key === 'r' || e.key === 'R') {
    $('resetBtn').click();
  }
});

['dragenter','dragover'].forEach(ev => window.addEventListener(ev, e => {
  e.preventDefault();
  if (!busy) $('stageWrap').classList.add('drag');
}));
window.addEventListener('dragleave', e => {
  if (!e.relatedTarget) $('stageWrap').classList.remove('drag');
});
window.addEventListener('drop', e => {
  e.preventDefault();
  $('stageWrap').classList.remove('drag');
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f && !busy) loadVideo(f);
});
window.addEventListener('beforeunload', e => {
  if (busy) { e.preventDefault(); e.returnValue = ''; }
});

syncControls();
loadVideo();
