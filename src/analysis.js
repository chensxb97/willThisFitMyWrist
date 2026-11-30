import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const BASE = import.meta.env.BASE_URL;
let landmarkerPromise = null;
let videoLandmarkerPromise = null;

let modelBufferPromise = null;
// Hosts that only serve web file types get the model as base64 text (see `VITE_EMBED`).
function modelSource() {
  if (import.meta.env.VITE_EMBED !== '1') return { modelAssetPath: `${BASE}models/hand_landmarker.task` };
  modelBufferPromise ||= fetch(`${BASE}models/hand_landmarker.b64.txt`)
    .then((r) => r.text())
    .then((t) => Uint8Array.from(atob(t.trim()), (c) => c.charCodeAt(0)));
  return modelBufferPromise.then((buf) => ({ modelAssetBuffer: buf }));
}

async function createLandmarker(runningMode) {
  const fileset = await FilesetResolver.forVisionTasks(`${BASE}mediapipe`);
  const model = await modelSource();
  const opts = (delegate) => ({
    baseOptions: { ...model, delegate },
    runningMode, numHands: 1,
    minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4,
  });
  try {
    return await HandLandmarker.createFromOptions(fileset, opts('GPU'));
  } catch {
    return await HandLandmarker.createFromOptions(fileset, opts('CPU'));
  }
}

export function getImageLandmarker() {
  return (landmarkerPromise ||= createLandmarker('IMAGE'));
}
export function getVideoLandmarker() {
  return (videoLandmarkerPromise ||= createLandmarker('VIDEO'));
}

/** Decode a File/Blob into a canvas (EXIF-rotated, longest side ≤ maxSide). */
export async function fileToCanvas(file, maxSide = 1400) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k);
  cv.height = Math.round(bmp.height * k);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close?.();
  return cv;
}

// ---------------------------------------------------------------- vector helpers
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
const len = (a) => Math.hypot(a.x, a.y);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const perp = (a) => ({ x: -a.y, y: a.x });
const median = (arr) => { const s = [...arr].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };

export const vec = { sub, add, mul, len, norm, perp };

/** Hand landmarks in image pixels and world millimetres. */
export function extractHand(result, w, h) {
  if (!result?.landmarks?.length) return null;
  const lm = result.landmarks[0].map((p) => ({ x: p.x * w, y: p.y * h, z: p.z * w }));
  const world = result.worldLandmarks[0].map((p) => ({ x: p.x * 1000, y: p.y * 1000, z: p.z * 1000 }));
  return { lm, world, handedness: result.handednesses?.[0]?.[0]?.categoryName };
}

/**
 * px/mm from the hand: MediaPipe's world landmarks are metric (using an average hand-size prior),
 * so comparing their x/y extent with the image extent gives the photo's scale. Projecting the
 * world vectors onto the image plane first compensates for foreshortening.
 */
export function pxPerMmFromHand(hand, pairs) {
  let img = 0, world = 0;
  for (const [i, j] of pairs) {
    img += len(sub(hand.lm[i], hand.lm[j]));
    const dw = { x: hand.world[i].x - hand.world[j].x, y: hand.world[i].y - hand.world[j].y };
    world += len(dw);
  }
  return world > 0 ? img / world : null;
}

export const TOP_PAIRS = [[0, 5], [0, 9], [0, 13], [0, 17], [5, 9], [9, 13], [13, 17], [5, 17]];
export const SIDE_PAIRS = [[0, 5], [0, 9], [0, 13], [0, 17], [5, 17]];

// ---------------------------------------------------------------- skin edge scanning
function rgbToYCbCr(r, g, b) {
  return [
    0.299 * r + 0.587 * g + 0.114 * b,
    128 - 0.168736 * r - 0.331264 * g + 0.5 * b,
    128 + 0.5 * r - 0.418688 * g - 0.081312 * b,
  ];
}

function sampler(imgData) {
  const { data, width, height } = imgData;
  return (x, y) => {
    const xi = Math.round(x), yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= width || yi >= height) return null;
    const i = (yi * width + xi) * 4;
    return rgbToYCbCr(data[i], data[i + 1], data[i + 2]);
  };
}

/** Skin colour statistics from a patch around the given points. */
function skinModel(sample, centers, radius) {
  const ys = [], cbs = [], crs = [];
  for (const c of centers) {
    for (let dy = -radius; dy <= radius; dy += Math.max(1, radius / 6)) {
      for (let dx = -radius; dx <= radius; dx += Math.max(1, radius / 6)) {
        const v = sample(c.x + dx, c.y + dy);
        if (v) { ys.push(v[0]); cbs.push(v[1]); crs.push(v[2]); }
      }
    }
  }
  const stat = (a) => {
    const m = median(a);
    const mad = median(a.map((v) => Math.abs(v - m))) * 1.4826;
    return { m, s: Math.max(mad, 3.5) };
  };
  return { Y: stat(ys), Cb: stat(cbs), Cr: stat(crs) };
}

function skinDistance(model, v) {
  if (!v) return 99;
  const dcb = (v[1] - model.Cb.m) / model.Cb.s;
  const dcr = (v[2] - model.Cr.m) / model.Cr.s;
  const dy = (v[0] - model.Y.m) / (model.Y.s * 4);
  return Math.sqrt(dcb * dcb + dcr * dcr + dy * dy);
}

/**
 * Walk outward from `p` along `dir` and find where skin ends.
 * Returns the distance in px plus whether the detection is trustworthy.
 */
function scanEdge(sample, model, p, dir, minT, maxT) {
  const prof = [];
  for (let t = 0; t <= maxT; t++) prof.push(skinDistance(model, sample(p.x + dir.x * t, p.y + dir.y * t)));
  // Smooth.
  const sm = prof.map((_, i) => {
    let s = 0, n = 0;
    for (let k = -2; k <= 2; k++) { const v = prof[i + k]; if (v != null) { s += v; n++; } }
    return s / n;
  });
  const TH = 3.2, RUN = 6;
  for (let t = Math.floor(minT); t < sm.length - RUN; t++) {
    let ok = true;
    for (let k = 0; k < RUN; k++) if (sm[t + k] < TH) { ok = false; break; }
    if (ok) {
      // Refine to the steepest rise just before the crossing.
      let best = t, bestG = -Infinity;
      for (let u = Math.max(1, t - 8); u <= Math.min(sm.length - 2, t + 3); u++) {
        const g = sm[u + 1] - sm[u - 1];
        if (g > bestG) { bestG = g; best = u; }
      }
      return { t: best, confident: true };
    }
  }
  // Fallback: strongest gradient in the plausible range.
  let best = (minT + maxT) / 2, bestG = -Infinity;
  for (let t = Math.floor(minT); t < sm.length - 1; t++) {
    const g = sm[t + 1] - sm[t - 1];
    if (g > bestG) { bestG = g; best = t; }
  }
  return { t: best, confident: false };
}

/**
 * Measure the wrist in a photo.
 *   view = 'top'  → back of the hand toward the camera; measures wrist width.
 *   view = 'side' → thumb side toward the camera, forearm horizontal; measures wrist thickness.
 * Returns edge points A/B (image px), the forearm direction (toward the fingers),
 * px/mm scale, the skin colour and a confidence flag.
 */
export function measureWrist(canvas, hand, view) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const sample = sampler(imgData);
  const L = hand.lm;
  const d = norm(sub(L[9], L[0]));
  const n = perp(d);
  const handLen = len(sub(L[9], L[0]));
  const span = len(sub(L[5], L[17]));
  // The watch sits ~2 cm up the forearm from the wrist crease (landmark 0 ≈ base of the palm).
  const P = sub(L[0], mul(d, 0.24 * handLen));

  const expectedHalf = view === 'top' ? Math.max(0.4 * span, 0.27 * handLen) : 0.22 * handLen;
  const model = skinModel(sample, [P, sub(L[0], mul(d, 0.08 * handLen)), add(P, mul(d, -0.15 * handLen))], Math.max(4, Math.round(0.05 * handLen)));

  const inImage = (q) => q.x >= 0 && q.y >= 0 && q.x < canvas.width && q.y < canvas.height;
  const measureAt = (C, dir) => {
    const nn = perp(dir);
    const lefts = [], rights = [];
    let conf = true;
    for (const off of [-0.08, -0.04, 0, 0.04, 0.08]) {
      const q = add(C, mul(dir, off * handLen));
      const r1 = scanEdge(sample, model, q, nn, expectedHalf * 0.45, expectedHalf * 2.0);
      const r2 = scanEdge(sample, model, q, mul(nn, -1), expectedHalf * 0.45, expectedHalf * 2.0);
      rights.push(r1.t); lefts.push(r2.t);
      conf &&= r1.confident && r2.confident;
    }
    const spread = Math.max(...rights) - Math.min(...rights) + Math.max(...lefts) - Math.min(...lefts);
    if (spread > 0.5 * expectedHalf) conf = false;
    const A = add(C, mul(nn, -median(lefts))), B = add(C, mul(nn, median(rights)));
    return { A, B, mid: mul(add(A, B), 0.5), conf };
  };

  // The hand can be bent relative to the forearm, so the landmark axis (wrist → middle knuckle)
  // is only a first guess. Find the forearm's own centre line from two cross-sections and
  // re-measure perpendicular to it, otherwise a bent wrist gives an oblique, too-wide cut.
  let dir = d;
  let meas = measureAt(P, dir);
  for (let iter = 0; iter < 2; iter++) {
    const P2 = sub(meas.mid, mul(dir, 0.35 * handLen));
    if (!inImage(P2)) break;
    const m2 = measureAt(P2, dir);
    const ratio = len(sub(m2.B, m2.A)) / len(sub(meas.B, meas.A));
    if (ratio < 0.6 || ratio > 1.7) break;
    const nd = norm(sub(meas.mid, m2.mid));
    if (nd.x * d.x + nd.y * d.y < Math.cos((55 * Math.PI) / 180)) break;
    dir = nd;
    meas = measureAt(meas.mid, dir);
  }
  let confident = meas.conf;
  const { A, B } = meas;

  const pxPerMm = pxPerMmFromHand(hand, view === 'top' ? TOP_PAIRS : SIDE_PAIRS);
  // Skin colour (for the 3D preview) – average RGB around P.
  const i = (Math.round(P.y) * canvas.width + Math.round(P.x)) * 4;
  const rgb = [imgData.data[i], imgData.data[i + 1], imgData.data[i + 2]];
  const skin = isFinite(rgb[0]) ? `rgb(${rgb.join(',')})` : null;

  // In the side view, the back of the wrist is on the side away from the thumb tip... unless the
  // hand is rotated. We pick the edge furthest from the thumb tip's lateral offset, user can flip.
  let dorsalSign = -1; // -1 → A is the dorsal edge, +1 → B
  if (view === 'side') {
    const thumbSide = (L[4].x - L[0].x) * n.x + (L[4].y - L[0].y) * n.y;
    // With the forearm resting palm-down, the thumb points slightly toward the palm side.
    dorsalSign = thumbSide > 0 ? -1 : 1;
    // Most people shoot this with the back of the wrist on top; prefer the upper edge when ambiguous.
    if (Math.abs(thumbSide) < 0.1 * handLen) dorsalSign = A.y < B.y ? -1 : 1;
  }
  return { A, B, dir, pxPerMm, skin, confident, dorsalSign, hand };
}

/** Recompute derived geometry from (possibly user-edited) edge points. */
export function wristFrame(m) {
  const AB = sub(m.B, m.A);
  const across = norm(AB);
  // Forearm direction is perpendicular to the measurement line, pointing toward the fingers.
  let d = perp(across);
  if (d.x * m.dir.x + d.y * m.dir.y < 0) d = mul(d, -1);
  return { center: mul(add(m.A, m.B), 0.5), lengthPx: len(AB), across, d };
}
