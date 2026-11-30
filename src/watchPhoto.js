import * as THREE from 'three';
import { fileToCanvas } from './analysis.js';

/**
 * Lets the user line a photo of a real watch up with its case outline (circle for round watches,
 * rectangle for rectangular ones), turn it so 12 o'clock is up, and returns a texture of the face.
 */
export async function cropWatchPhoto(file, watch) {
  const src = await fileToCanvas(file, 1600);
  const dlg = document.getElementById('photoDialog');
  const cv = document.getElementById('cropCanvas');
  const sizeEl = document.getElementById('cropSize');
  const rotEl = document.getElementById('cropRotate');
  const rect = watch.shape === 'rect';
  const aspect = rect ? (watch.length || watch.diameter) / watch.diameter : 1; // height ÷ width

  cv.width = src.width; cv.height = src.height;
  const g = cv.getContext('2d');
  const minDim = Math.min(src.width, src.height);
  const crop = { x: src.width / 2, y: src.height / 2, r: minDim * 0.4, rot: 0 };
  sizeEl.min = String(Math.round(minDim * 0.08));
  sizeEl.max = String(Math.round(minDim * 0.7));
  sizeEl.value = String(crop.r);
  rotEl.value = '0';

  const halfW = () => (rect ? crop.r / Math.max(1, aspect) : crop.r);
  const halfH = () => (rect ? halfW() * aspect : crop.r);

  const draw = () => {
    g.drawImage(src, 0, 0);
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.beginPath();
    g.rect(0, 0, cv.width, cv.height);
    g.translate(crop.x, crop.y);
    g.rotate(crop.rot);
    if (rect) g.rect(halfW(), -halfH(), -2 * halfW(), 2 * halfH()); // reverse winding = hole
    else g.arc(0, 0, crop.r, 0, Math.PI * 2, true);
    g.fill('evenodd');
    const s = minDim / 400;
    g.lineWidth = 2.5 * s;
    g.strokeStyle = '#ffd400';
    g.beginPath();
    if (rect) g.rect(-halfW(), -halfH(), 2 * halfW(), 2 * halfH());
    else g.arc(0, 0, crop.r, 0, Math.PI * 2);
    g.stroke();
    // 12 o'clock marker.
    g.fillStyle = '#ffd400';
    g.beginPath();
    g.moveTo(0, -halfH() - 4 * s); g.lineTo(-9 * s, -halfH() - 18 * s); g.lineTo(9 * s, -halfH() - 18 * s);
    g.fill();
    g.font = `${13 * s}px system-ui, sans-serif`; g.textAlign = 'center';
    g.fillText('12', 0, -halfH() - 22 * s);
    g.restore();
  };
  draw();

  let drag = null;
  const toImg = (e) => {
    const b = cv.getBoundingClientRect();
    return { x: ((e.clientX - b.left) / b.width) * cv.width, y: ((e.clientY - b.top) / b.height) * cv.height };
  };
  const onDown = (e) => { drag = toImg(e); cv.setPointerCapture(e.pointerId); };
  const onMove = (e) => {
    if (!drag) return;
    const p = toImg(e);
    crop.x += p.x - drag.x; crop.y += p.y - drag.y; drag = p;
    draw();
  };
  const onUp = () => { drag = null; };
  const onWheel = (e) => {
    e.preventDefault();
    crop.r = Math.min(+sizeEl.max, Math.max(+sizeEl.min, crop.r * (e.deltaY > 0 ? 0.96 : 1.04)));
    sizeEl.value = String(crop.r); draw();
  };
  const onSize = () => { crop.r = +sizeEl.value; draw(); };
  const onRot = () => { crop.rot = (+rotEl.value * Math.PI) / 180; draw(); };
  cv.addEventListener('pointerdown', onDown);
  cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp);
  cv.addEventListener('wheel', onWheel, { passive: false });
  sizeEl.addEventListener('input', onSize);
  rotEl.addEventListener('input', onRot);

  dlg.showModal();
  const ok = await new Promise((resolve) => {
    document.getElementById('cropCancel').onclick = () => resolve(false);
    document.getElementById('cropApply').onclick = () => resolve(true);
    dlg.onclose = () => resolve(false);
  });
  dlg.onclose = null;
  dlg.close();
  cv.removeEventListener('pointerdown', onDown);
  cv.removeEventListener('pointermove', onMove);
  cv.removeEventListener('pointerup', onUp);
  cv.removeEventListener('wheel', onWheel);
  sizeEl.removeEventListener('input', onSize);
  rotEl.removeEventListener('input', onRot);
  if (!ok) return null;

  // Render the cropped, de-rotated face into a texture canvas.
  const outW = rect ? Math.round(1024 / Math.max(1, aspect)) : 1024;
  const outH = rect ? Math.round(outW * aspect) : 1024;
  const out = document.createElement('canvas');
  out.width = outW; out.height = outH;
  const o = out.getContext('2d');
  o.translate(outW / 2, outH / 2);
  if (!rect) { o.beginPath(); o.arc(0, 0, outW / 2, 0, Math.PI * 2); o.clip(); }
  const k = outW / (2 * halfW());
  o.scale(k, k);
  o.rotate(-crop.rot);
  o.drawImage(src, -crop.x, -crop.y);

  const tex = new THREE.CanvasTexture(out);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { texture: tex, thumb: out };
}
