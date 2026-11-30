import { WATCHES, CUSTOM_DEFAULT } from './watches.js';
import { circumference, DEFAULT_THICKNESS_RATIO } from './geometry.js';
import { handFromWorld } from './handModel.js';
import { fileToCanvas, getImageLandmarker, extractHand, measureWrist, wristFrame } from './analysis.js';
import { PhotoView, ThreeDView, LiveView } from './views.js';
import { assessFit } from './fit.js';
import { cropWatchPhoto } from './watchPhoto.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const state = {
  wrist: 'left',
  watch: WATCHES[0],
  custom: { ...CUSTOM_DEFAULT },
  photos: { top: null, side: null }, // { canvas, m }
  // Wrist size (circumference, mm) is the master value. `ratio` (thickness / width) is the
  // cross-section shape; editing width or thickness changes the shape, never the size.
  circTarget: null,
  ratio: null,
  handMode: 'generic',
  facePhotos: {}, // watch id → { texture, thumb }
  unit: 'cm',
  skin: null,
  tab: '3d',
};

// ------------------------------------------------------------------ views
const threeView = new ThreeDView($('#threeRoot'));
const photoViews = {
  top: new PhotoView($('#topRoot'), 'top', () => { state.ratio = null; scheduleUpdate(); }),
  side: new PhotoView($('#sideRoot'), 'side', () => { state.ratio = null; scheduleUpdate(); }),
};
const liveView = new LiveView($('#liveRoot'), $('#liveStatus'));

// ------------------------------------------------------------------ dimensions
function measuredMm(kind) {
  const p = state.photos[kind];
  if (!p || !p.m.pxPerMm) return null;
  return wristFrame(p.m).lengthPx / p.m.pxPerMm;
}

const DEFAULT_CIRC = 165; // about 6.5 in, an average adult wrist
const RATIO_MIN = 0.45, RATIO_MAX = 1.0;
const clampRatio = (r) => Math.min(RATIO_MAX, Math.max(RATIO_MIN, r));
// Circumference of a wrist 1 mm wide with this shape; the perimeter scales linearly with size,
// so circumference = width * unitCirc(ratio), i.e. a weighted sum of width and thickness.
const unitCirc = (r) => circumference(0.5, r / 2);

function measuredShape() {
  const w = measuredMm('top'), t = measuredMm('side');
  if (w && t) return { ratio: t / w, width: w, thickness: t };
  if (w) return { ratio: DEFAULT_THICKNESS_RATIO, width: w, thickness: w * DEFAULT_THICKNESS_RATIO };
  if (t) return { ratio: DEFAULT_THICKNESS_RATIO, width: t / DEFAULT_THICKNESS_RATIO, thickness: t };
  return null;
}

function wristDims() {
  const m = measuredShape();
  const ratio = clampRatio(state.ratio ?? m?.ratio ?? DEFAULT_THICKNESS_RATIO);
  const circ = state.circTarget ?? (m ? circumference(m.width / 2, m.thickness / 2) : DEFAULT_CIRC);
  const width = circ / unitCirc(ratio);
  return { width, thickness: width * ratio, circ, ratio };
}

/** Shape (thickness / width) giving the requested width or thickness at a fixed circumference. */
function solveRatio(circ, { width, thickness }) {
  // As the shape gets rounder (ratio up), width falls and thickness rises.
  const rising = width == null;
  const f = (r) => (rising ? (r * circ) / unitCirc(r) - thickness : circ / unitCirc(r) - width);
  let lo = RATIO_MIN, hi = RATIO_MAX;
  if (rising ? f(lo) >= 0 : f(lo) <= 0) return lo;
  if (rising ? f(hi) <= 0 : f(hi) >= 0) return hi;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if ((f(mid) > 0) === rising) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

function handModel(dims) {
  const top = state.photos.top;
  if (state.handMode !== 'mine' || !top) return null;
  const measured = measuredMm('top');
  return handFromWorld(top.m.hand.world, state.wrist, measured ? dims.width / measured : 1);
}

function currentWatch() {
  const w = state.watch.id === 'custom' ? state.custom : state.watch;
  const photo = state.facePhotos[w.id];
  return photo ? { ...w, facePhoto: photo.texture } : w;
}

function syncWatchPhoto() {
  const w = state.watch.id === 'custom' ? state.custom : state.watch;
  const photo = state.facePhotos[w.id];
  const thumb = $('#wpThumb');
  thumb.hidden = !photo;
  thumb.replaceChildren(...(photo ? [photo.thumb] : []));
  $('#wpRemove').hidden = !photo;
  $('#wpAdd').firstChild.textContent = photo ? 'Change photo' : 'Add photo';
  $('#wpHint').textContent = photo
    ? `Shown on the ${w.name.replace('…', '')}. Sizes still come from its specs.`
    : "Shoot the dial straight on. You'll line it up with the case outline.";
}

$('#wpInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const w = state.watch.id === 'custom' ? state.custom : state.watch;
  try {
    const res = await cropWatchPhoto(file, w);
    if (!res) return;
    state.facePhotos[w.id]?.texture.dispose();
    state.facePhotos[w.id] = res;
    syncWatchPhoto();
    updateAll();
  } catch (err) {
    console.error(err);
    $('#wpHint').textContent = 'Could not open that image. Try a JPEG or PNG.';
  }
});
$('#wpRemove').addEventListener('click', () => {
  const w = state.watch.id === 'custom' ? state.custom : state.watch;
  state.facePhotos[w.id]?.texture.dispose();
  delete state.facePhotos[w.id];
  syncWatchPhoto();
  updateAll();
});

// ------------------------------------------------------------------ update loop
let pending = false;
function scheduleUpdate() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => { pending = false; updateAll(); });
}

function updateAll() {
  const dims = wristDims();
  const watch = currentWatch();
  threeView.update(watch, dims, state.wrist, state.skin, handModel(dims));
  for (const k of ['top', 'side']) if (state.photos[k]) photoViews[k].update(watch, dims, state.wrist);
  liveView.update(watch, dims, state.wrist);
  renderDims(dims);
  renderSpecs(watch);
  renderFit(watch, dims);
}

function renderDims(dims) {
  const set = (el, v) => { if (document.activeElement !== el) el.value = v.toFixed(1); };
  set($('#dimWidth'), dims.width);
  set($('#dimThick'), dims.thickness);
  const inch = state.unit === 'in';
  const sizeEl = $('#sizeValue');
  if (document.activeElement !== sizeEl) sizeEl.value = inch ? (dims.circ / 25.4).toFixed(2) : (dims.circ / 10).toFixed(1);
  sizeEl.step = inch ? '0.25' : '0.5';
  $('#sizeUnit').textContent = inch ? 'in' : 'cm';
  $('#sizeAlt').textContent = inch ? `${(dims.circ / 10).toFixed(1)} cm` : `${(dims.circ / 25.4).toFixed(2)} in`;
  const hasTop = !!state.photos.top, hasSide = !!state.photos.side;
  let hint;
  if (!hasTop && !hasSide && !state.circTarget) hint = 'Using an average wrist. Set your wrist size with − and +. Width and thickness then trade off to keep that size.';
  else if (state.circTarget) hint = 'Wrist size stays fixed. Changing width recalculates thickness, and the other way round.';
  else if (hasTop && !hasSide) hint = 'Size measured from your photo. Thickness is estimated. Add a side photo for a better cross-section.';
  else hint = 'Size measured from your photos (about ±10%). Set your tape-measured wrist size above to calibrate.';
  $('#dimHint').textContent = hint;
}

function renderSpecs(w) {
  const shape = w.shape === 'rect' ? `${w.diameter} × ${w.length} mm` : `${w.diameter} mm`;
  $('#specs').innerHTML = [
    ['Case', shape], ['Lug-to-lug', `${w.lugToLug} mm`], ['Thickness', `${w.thickness} mm`], ['Lug width', `${w.lugWidth} mm`],
  ].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
}

function renderFit(watch, dims) {
  const f = assessFit(watch, dims.width, dims.thickness);
  const mark = { ok: '✓', over: '↑ too big', under: '↓ too small' };
  const fmt = (v) => `${+v.toFixed(2)} mm`;
  $('#fit').innerHTML = `
    <div class="verdict ${f.tone}">${f.verdict}</div>
    <div class="meter" role="img" aria-label="${f.verdict}: lug-to-lug ${watch.lugToLug} mm">
      <div class="zone z-bad"></div><div class="zone z-warn"></div><div class="zone z-good"></div><div class="zone z-warn"></div><div class="zone z-bad"></div>
      <div class="needle" style="left:${f.position * 100}%"></div>
    </div>
    <div class="meter-labels"><span>too small</span><span>small</span><span>ideal</span><span>big</span><span>too big</span></div>
    <table class="ideal">
      <caption>Ideal for a ${(f.circ / 10).toFixed(1)} cm (${(f.circ / 25.4).toFixed(2)} in) wrist</caption>
      <thead><tr><th scope="col"></th><th scope="col">Ideal</th><th scope="col">This watch</th></tr></thead>
      <tbody>${f.rows.map((r) => `<tr class="${r.status}"><th scope="row">${r.label}</th><td>${r.idealText}</td><td><b>${fmt(r.value)}</b> <span class="mark">${mark[r.status]}</span></td></tr>`).join('')}</tbody>
    </table>
    <ul>${f.notes.map((n) => `<li>${n}</li>`).join('')}</ul>`;
}

// ------------------------------------------------------------------ photos
async function handlePhoto(kind, source) {
  const slot = $(`.shot[data-kind="${kind}"]`);
  const status = $('.shot-status', slot);
  status.className = 'shot-status';
  status.textContent = 'Analysing…';
  try {
    const canvas = source instanceof HTMLCanvasElement ? source : await fileToCanvas(source);
    const landmarker = await getImageLandmarker();
    const hand = extractHand(landmarker.detect(canvas), canvas.width, canvas.height);
    if (!hand) throw new Error(kind === 'top'
      ? 'No hand found. Keep the whole hand in frame, fingers straight.'
      : 'No hand found. Keep the hand in frame, thumb side to the camera.');
    const m = measureWrist(canvas, hand, kind);
    state.photos[kind] = { canvas, m };
    state.ratio = null; // the new measurement defines the shape
    if (kind === 'top') { state.handMode = 'mine'; syncHandToggle(); }
    if (kind === 'top' && m.skin) state.skin = m.skin;
    photoViews[kind].setPhoto(canvas, m);
    const thumb = $('.thumb', slot);
    thumb.innerHTML = '';
    const t = document.createElement('canvas');
    const k = 160 / Math.max(canvas.width, canvas.height);
    t.width = canvas.width * k; t.height = canvas.height * k;
    t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height);
    thumb.append(t);
    $(`[data-empty="${kind}"]`).hidden = true;
    $(`[data-needs="${kind}"]`).hidden = false;
    const mm = measuredMm(kind);
    status.classList.add(m.confident ? 'ok' : 'warn');
    status.textContent = m.confident
      ? `${kind === 'top' ? 'Width' : 'Thickness'} ≈ ${mm.toFixed(1)} mm`
      : `${mm.toFixed(1)} mm, low confidence. Check the edges.`;
    updateAll();
    selectTab(kind);
    if (!m.confident) { $(`[data-adjust="${kind}"]`).checked = true; photoViews[kind].setHandles(true); }
  } catch (e) {
    console.error(e);
    status.classList.add('err');
    status.textContent = e.message || 'Could not analyse photo';
  }
}

for (const slot of $$('.shot')) {
  const kind = slot.dataset.kind;
  $('input[type=file]', slot).addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (f) handlePhoto(kind, f);
    e.target.value = '';
  });
  $('[data-webcam]', slot).addEventListener('click', () => webcamCapture(kind));
}

// Webcam capture with a short countdown so the user can pose.
async function webcamCapture(kind) {
  const dlg = $('#camDialog'), video = $('#camVideo');
  $('#camHint').textContent = kind === 'top' ? 'Back of your hand toward the camera' : 'Thumb side toward the camera, forearm level';
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } } });
  } catch (e) {
    alert('Could not open the camera: ' + e.message);
    return;
  }
  video.srcObject = stream;
  await video.play();
  dlg.showModal();
  const close = () => { stream.getTracks().forEach((t) => t.stop()); dlg.close(); };
  $('#camCancel').onclick = close;
  $('#camSnap').onclick = async () => {
    const cd = $('#countdown');
    for (let i = 3; i > 0; i--) { cd.textContent = i; await new Promise((r) => setTimeout(r, 1000)); }
    cd.textContent = '';
    const c = document.createElement('canvas');
    const k = Math.min(1, 1400 / Math.max(video.videoWidth, video.videoHeight));
    c.width = video.videoWidth * k; c.height = video.videoHeight * k;
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    close();
    handlePhoto(kind, c);
  };
}

// ------------------------------------------------------------------ inputs
for (const b of $$('[data-wrist]')) {
  b.addEventListener('click', () => {
    state.wrist = b.dataset.wrist;
    $$('[data-wrist]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    updateAll();
  });
}

const num = (el) => { const v = parseFloat(el.value); return isFinite(v) && v > 0 ? v : null; };
// Width and thickness reshape the wrist at a constant circumference.
$('#dimWidth').addEventListener('change', (e) => {
  const v = num(e.target), d = wristDims();
  if (v) { state.circTarget = d.circ; state.ratio = solveRatio(d.circ, { width: v }); }
  updateAll();
});
$('#dimThick').addEventListener('change', (e) => {
  const v = num(e.target), d = wristDims();
  if (v) { state.circTarget = d.circ; state.ratio = solveRatio(d.circ, { thickness: v }); }
  updateAll();
});

function syncHandToggle() {
  const hasTop = !!state.photos.top;
  for (const b of $$('[data-hand]')) {
    const on = b.dataset.hand === state.handMode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
    if (b.dataset.hand === 'mine') {
      b.disabled = !hasTop;
      b.title = hasTop ? 'Hand shape from your top photo' : 'Add a top photo to use your own hand';
    }
  }
}
for (const b of $$('[data-hand]')) {
  b.addEventListener('click', () => { state.handMode = b.dataset.hand; syncHandToggle(); updateAll(); });
}
// Wrist size stepper (circumference). Steps: 0.5 cm or 0.25 in.
const stepMm = () => (state.unit === 'in' ? 6.35 : 5);
const clampCirc = (c) => Math.min(260, Math.max(120, c));
const nudge = (dir) => {
  const c = state.circTarget ?? wristDims().circ;
  state.circTarget = clampCirc(Math.round((c + dir * stepMm()) / stepMm()) * stepMm());
  updateAll();
};
$('#sizeDown').addEventListener('click', () => nudge(-1));
$('#sizeUp').addEventListener('click', () => nudge(1));
$('#sizeValue').addEventListener('change', (e) => {
  const v = num(e.target);
  if (v) state.circTarget = clampCirc(v * (state.unit === 'in' ? 25.4 : 10));
  updateAll();
});
for (const b of $$('[data-unit]')) {
  b.addEventListener('click', () => {
    state.unit = b.dataset.unit;
    $$('[data-unit]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    try { localStorage.setItem('wtfmw-unit', state.unit); } catch {}
    updateAll();
  });
}
try {
  const u = localStorage.getItem('wtfmw-unit');
  if (u === 'in') $('[data-unit="in"]').click();
} catch {}

const sel = $('#watchSelect');
sel.innerHTML = [...WATCHES, CUSTOM_DEFAULT].map((w) => `<option value="${w.id}">${w.name}</option>`).join('');
sel.addEventListener('change', () => {
  state.watch = [...WATCHES, CUSTOM_DEFAULT].find((w) => w.id === sel.value);
  $('#custom').hidden = state.watch.id !== 'custom';
  syncCustomInputs();
  syncWatchPhoto();
  updateAll();
});
function syncCustomInputs() {
  for (const el of $$('#custom [data-k]')) el.value = state.custom[el.dataset.k] ?? '';
  $('#custom [data-rect]').hidden = state.custom.shape !== 'rect';
}
for (const el of $$('#custom [data-k]')) {
  el.addEventListener('input', () => {
    const k = el.dataset.k;
    state.custom[k] = el.type === 'number' ? (parseFloat(el.value) || state.custom[k]) : el.value;
    if (k === 'shape' && el.value === 'rect' && !state.custom.length) state.custom.length = state.custom.diameter * 1.2;
    $('#custom [data-rect]').hidden = state.custom.shape !== 'rect';
    scheduleUpdate();
  });
}

// ------------------------------------------------------------------ tabs & toolbars
function selectTab(name) {
  state.tab = name;
  $$('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== name; });
  if (name === '3d') { threeView.resize(); threeView.start(); } else threeView.stop();
  if (name !== 'live') { liveView.stop(); $('#liveStart').textContent = 'Start camera'; }
}
$$('[data-tab]').forEach((b) => b.addEventListener('click', () => selectTab(b.dataset.tab)));
$$('[data-preset]').forEach((b) => b.addEventListener('click', () => threeView.preset(b.dataset.preset)));
$$('[data-adjust]').forEach((c) => c.addEventListener('change', () => photoViews[c.dataset.adjust].setHandles(c.checked)));
$$('[data-download]').forEach((b) => b.addEventListener('click', () => {
  const c = photoViews[b.dataset.download].snapshot();
  const a = document.createElement('a');
  a.download = `wrist-${b.dataset.download}-${currentWatch().id}.png`;
  a.href = c.toDataURL('image/png');
  a.click();
}));
$('#flipDorsal').addEventListener('click', () => {
  const p = state.photos.side;
  if (p) { p.m.dorsalSign *= -1; updateAll(); }
});

let facing = 'environment';
$('#liveStart').addEventListener('click', async () => {
  if (liveView.running) { liveView.stop(); $('#liveStart').textContent = 'Start camera'; return; }
  try {
    await liveView.start(facing);
    $('#liveStart').textContent = 'Stop camera';
  } catch (e) {
    liveView.say('Camera unavailable: ' + e.message);
  }
});
$('#liveSwitch').addEventListener('click', async () => {
  facing = facing === 'environment' ? 'user' : 'environment';
  if (liveView.running) await liveView.start(facing);
});
$('#liveFlip').addEventListener('click', () => { liveView.flip = !liveView.flip; });

// ------------------------------------------------------------------ boot
// Embedded builds (e.g. a sandboxed preview) can't use the camera or start downloads.
if (import.meta.env.VITE_EMBED === '1') {
  $$('[data-webcam], [data-download], [data-tab="live"]').forEach((el) => { el.hidden = true; });
}
syncCustomInputs();
syncHandToggle();
syncWatchPhoto();
updateAll();
selectTab('3d');
// Warm up the hand model in the background so the first photo is quick.
getImageLandmarker().catch((e) => console.warn('Hand model failed to load', e));

// Test hook (used by the e2e script).
window.__wtfmw = { state, handlePhoto, updateAll, photoViews, threeView };
