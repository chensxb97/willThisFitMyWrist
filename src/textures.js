import * as THREE from 'three';

function lum(hex) {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

function canvasTex(canvas, { repeat = false } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amt)));
  return '#' + c.getHexString();
}

const ROMAN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

/**
 * Dial artwork. Canvas "up" = 12 o'clock. Round dials are drawn in a circle filling the canvas,
 * rectangular dials fill the whole canvas (aspect w:h).
 */
const cache = new Map();
function cached(kind, watch, extra, fn) {
  const k = kind + JSON.stringify(watch, (key, v) => (key === 'facePhoto' ? undefined : v)) + extra;
  if (!cache.has(k)) cache.set(k, fn());
  return cache.get(k);
}

export function makeDialTexture(watch, aspect = 1) {
  return cached('dial', watch, aspect, () => drawDial(watch, aspect));
}

function drawDial(watch, aspect) {
  const H = 1024, W = Math.round(H * aspect);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const cx = W / 2, cy = H / 2;
  const R = Math.min(W, H) / 2;
  const light = lum(watch.dial) > 0.45;
  const ink = light ? '#1b1d22' : '#f2f2ee';
  const lume = light ? '#202227' : '#eef3e6';

  // Background with a soft sunburst.
  const grad = g.createRadialGradient(cx, cy * 0.8, R * 0.05, cx, cy, Math.max(W, H) * 0.75);
  grad.addColorStop(0, shade(watch.dial, 0.07));
  grad.addColorStop(1, shade(watch.dial, -0.06));
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  if (watch.indices === 'digital') return drawDigital(g, W, H, watch), canvasTex(cv);
  if (watch.indices === 'smart') return drawSmart(g, W, H), canvasTex(cv);

  const polar = (ang, r) => [cx + Math.sin(ang) * r, cy - Math.cos(ang) * r];
  // For rectangular dials, stretch the radius along the long axis.
  const rx = aspect >= 1 ? R : R * 1, ry = R;
  const ell = (ang, f) => [cx + Math.sin(ang) * (W / 2) * f, cy - Math.cos(ang) * (H / 2) * f];
  const pt = aspect === 1 ? (a, f) => polar(a, R * f) : ell;

  // Minute track.
  g.strokeStyle = ink; g.globalAlpha = 0.8;
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const [x0, y0] = pt(a, 0.955), [x1, y1] = pt(a, i % 5 ? 0.92 : 0.9);
    g.lineWidth = i % 5 ? 3 : 6;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  }
  g.globalAlpha = 1;

  // Hour indices.
  for (let h = 0; h < 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    if (watch.subdials === 3 && (h === 3 || h === 6 || h === 9)) continue;
    g.save();
    const [x, y] = pt(a, 0.78);
    g.translate(x, y); g.rotate(a);
    g.fillStyle = lume; g.strokeStyle = shade(watch.dial, 0.25); g.lineWidth = 4;
    if (watch.indices === 'dots') {
      if (h === 0) { g.beginPath(); g.moveTo(0, 40); g.lineTo(-38, -40); g.lineTo(38, -40); g.closePath(); }
      else if (h % 3 === 0) { g.beginPath(); g.rect(-16, -46, 32, 92); }
      else { g.beginPath(); g.arc(0, 0, 28, 0, Math.PI * 2); }
      g.fill(); g.stroke();
    } else if (watch.indices === 'explorer' && h % 3 === 0) {
      g.rotate(-a);
      g.fillStyle = lume; g.strokeStyle = shade(watch.dial, -0.35); g.lineWidth = 5;
      g.font = '700 118px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const t = String(h === 0 ? 12 : h);
      g.strokeText(t, 0, 0); g.fillText(t, 0, 0);
    } else if (watch.indices === 'batons' || watch.indices === 'explorer') {
      g.beginPath(); g.rect(-9, -48, 18, h === 0 ? 110 : 96); g.fill(); g.stroke();
      if (h === 0) { g.beginPath(); g.rect(-30, -48, 18, 110); g.rect(12, -48, 18, 110); g.fill(); g.stroke(); }
    } else if (watch.indices === 'numerals' || watch.indices === 'roman') {
      g.rotate(-a);
      g.fillStyle = ink;
      const txt = watch.indices === 'roman' ? ROMAN[h] : String(h === 0 ? 12 : h);
      g.font = `${watch.indices === 'roman' ? 600 : 700} ${watch.indices === 'roman' ? 96 : 110}px ${watch.indices === 'roman' ? 'Georgia, serif' : 'Helvetica, Arial, sans-serif'}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (watch.indices === 'roman') { g.rotate(a); g.fillText(txt, 0, 0); }
      else g.fillText(txt, 0, 0);
    }
    g.restore();
  }

  // Sub-dials (chronograph).
  if (watch.subdials === 3) {
    for (const ang of [Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      const [x, y] = polar(ang, R * 0.48);
      g.beginPath(); g.arc(x, y, R * 0.2, 0, Math.PI * 2);
      g.fillStyle = shade(watch.dial, -0.03); g.fill();
      g.strokeStyle = ink; g.lineWidth = 3; g.stroke();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        g.beginPath();
        g.moveTo(x + Math.sin(a) * R * 0.2, y - Math.cos(a) * R * 0.2);
        g.lineTo(x + Math.sin(a) * R * 0.16, y - Math.cos(a) * R * 0.16);
        g.stroke();
      }
      g.save(); g.translate(x, y); g.rotate(ang * 1.7); g.fillStyle = ink; g.fillRect(-3, -R * 0.17, 6, R * 0.19); g.restore();
    }
  }

  // Hands at 10:09:30 — the classic catalogue pose.
  const handLen = Math.min(W, H) / 2;
  const hand = (ang, len, wid, color, tail = 0.12) => {
    g.save(); g.translate(cx, cy); g.rotate(ang);
    g.fillStyle = color; g.strokeStyle = light ? '#000' : '#888'; g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-wid / 2, handLen * tail); g.lineTo(-wid / 2, -len * 0.85);
    g.lineTo(0, -len); g.lineTo(wid / 2, -len * 0.85); g.lineTo(wid / 2, handLen * tail);
    g.closePath(); g.fill(); g.stroke();
    g.restore();
  };
  const handColor = light ? '#22252b' : '#e9ece4';
  if (watch.gmtHand) {
    g.save(); g.translate(cx, cy); g.rotate(0.62 * Math.PI * 2);
    g.fillStyle = watch.gmtHand; g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 2;
    g.fillRect(-4, -handLen * 0.8, 8, handLen * 0.9);
    g.beginPath(); g.moveTo(0, -handLen * 0.93); g.lineTo(-26, -handLen * 0.78); g.lineTo(26, -handLen * 0.78); g.closePath();
    g.fill(); g.stroke();
    g.restore();
  }
  hand((10.15 / 12) * Math.PI * 2, handLen * 0.52, 30, handColor);
  hand((9.5 / 60) * Math.PI * 2, handLen * 0.8, 22, handColor);
  hand((30 / 60) * Math.PI * 2, handLen * 0.86, 6, watch.indices === 'dots' ? '#d9d9d9' : '#c23b2a', 0.22);
  g.beginPath(); g.arc(cx, cy, 16, 0, Math.PI * 2); g.fillStyle = handColor; g.fill();

  return canvasTex(cv);
}

function drawDigital(g, W, H) {
  // Resin face, LCD window in the middle.
  g.fillStyle = '#16171a'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#c9cfc0';
  g.font = `600 ${H * 0.06}px Helvetica, Arial, sans-serif`; g.textAlign = 'center';
  g.fillText('ALARM CHRONOGRAPH', W / 2, H * 0.14);
  g.fillStyle = '#9fa98f';
  const x = W * 0.12, y = H * 0.24, w = W * 0.76, h = H * 0.52;
  g.fillRect(x, y, w, h);
  g.fillStyle = '#20241c';
  g.font = `700 ${H * 0.3}px "Courier New", monospace`; g.textBaseline = 'middle';
  g.fillText('10:09', W / 2, y + h * 0.6);
  g.font = `700 ${H * 0.1}px "Courier New", monospace`;
  g.fillText('MO 30', W / 2, y + h * 0.18);
  g.fillStyle = '#c9cfc0';
  g.font = `600 ${H * 0.055}px Helvetica, Arial, sans-serif`;
  g.fillText('WATER  RESIST', W / 2, H * 0.88);
}

function drawSmart(g, W, H) {
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `600 ${H * 0.22}px Helvetica, Arial, sans-serif`;
  g.fillText('10:09', W / 2, H * 0.42);
  const ring = (x, y, r, col, frac) => {
    g.lineWidth = r * 0.28; g.lineCap = 'round';
    g.strokeStyle = col + '44'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = col; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); g.stroke();
  };
  ring(W * 0.25, H * 0.75, W * 0.1, '#fa114f', 0.7);
  ring(W * 0.5, H * 0.75, W * 0.1, '#a6ff00', 0.45);
  ring(W * 0.75, H * 0.75, W * 0.1, '#00d8ff', 0.85);
  g.font = `500 ${H * 0.06}px Helvetica, Arial, sans-serif`; g.fillStyle = '#ff9f0a';
  g.fillText('MON 30', W / 2, H * 0.17);
}

/** Bezel artwork for a RingGeometry (planar UVs, so draw in a circle filling the canvas). */
export function makeBezelTexture(watch, innerFrac) {
  return cached('bezel', watch, innerFrac, () => drawBezel(watch, innerFrac));
}

function drawBezel(watch, innerFrac) {
  const S = 1024, c = S / 2, R = S / 2;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const base = watch.bezel || '#888';
  g.fillStyle = base; g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.fill();
  const light = lum(base) > 0.45;
  const ink = light ? '#25272c' : '#f1f1ec';
  const r0 = R * innerFrac, r1 = R;
  const mid = (r0 + r1) / 2;
  if (watch.bezelStyle === 'gmt') {
    // Upper half in `bezel`, lower half in `bezel2`, 24-hour scale.
    g.fillStyle = watch.bezel2 || base;
    g.beginPath(); g.moveTo(c, c); g.arc(c, c, R, 0, Math.PI); g.closePath(); g.fill();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      g.save(); g.translate(c, c); g.rotate(a); g.fillStyle = '#e9e6dc';
      if (i === 0) {
        g.beginPath(); g.moveTo(0, -r0 - (r1 - r0) * 0.12); g.lineTo(-(r1 - r0) * 0.3, -r1 + (r1 - r0) * 0.12); g.lineTo((r1 - r0) * 0.3, -r1 + (r1 - r0) * 0.12); g.fill();
      } else if (i % 2 === 0) {
        g.font = `700 ${(r1 - r0) * 0.5}px Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(i), 0, -mid);
      } else {
        g.fillRect(-5, -mid - (r1 - r0) * 0.12, 10, (r1 - r0) * 0.24);
      }
      g.restore();
    }
  } else if (watch.bezelStyle === 'dive') {
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      g.save(); g.translate(c, c); g.rotate(a); g.fillStyle = ink;
      if (i === 0) {
        g.beginPath(); g.moveTo(0, -r0 - (r1 - r0) * 0.15); g.lineTo(-(r1 - r0) * 0.3, -r1 + (r1 - r0) * 0.12); g.lineTo((r1 - r0) * 0.3, -r1 + (r1 - r0) * 0.12); g.fill();
      } else if (i % 10 === 0) {
        g.rotate(0); g.font = `700 ${(r1 - r0) * 0.55}px Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(i), 0, -mid);
      } else if (i < 15 || i % 5 === 0) {
        g.fillRect(-4, -r1 + (r1 - r0) * 0.15, 8, (r1 - r0) * (i % 5 ? 0.35 : 0.6));
      }
      g.restore();
    }
  } else if (watch.bezelStyle === 'tachy') {
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * Math.PI * 1.7 + 0.3;
      g.save(); g.translate(c, c); g.rotate(a); g.fillStyle = ink;
      g.fillRect(-2, -r1 + (r1 - r0) * 0.1, 4, (r1 - r0) * (i % 5 ? 0.25 : 0.45));
      g.restore();
    }
    for (const [v, a] of [[500, 0.4], [300, 1.2], [200, 2.0], [150, 2.8], [120, 3.6], [100, 4.4], [80, 5.4], [70, 6.0]]) {
      g.save(); g.translate(c, c); g.rotate(a); g.fillStyle = ink;
      g.font = `700 ${(r1 - r0) * 0.32}px Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(v), 0, -mid - (r1 - r0) * 0.12); g.restore();
    }
  } else if (watch.bezelStyle === 'fluted') {
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      g.save(); g.translate(c, c); g.rotate(a);
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.25)';
      g.fillRect(-6, -r1, 12, r1 - r0);
      g.restore();
    }
  }
  return canvasTex(cv);
}

/** Strap artwork; U runs across the strap, V along it (repeats every `pitch` mm). */
export function makeStrapTexture(watch) {
  return cached('strap', watch, '', () => drawStrap(watch));
}

function drawStrap(watch) {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  if (watch.strap === 'bracelet') {
    g.fillStyle = '#9c9fa4'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#f2f3f5'; g.fillRect(S * 0.3, 0, S * 0.4, S);
    for (let x = 0; x < S; x += 2) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`; g.fillRect(x, 0, 1, S); }
    g.fillStyle = '#3a3c40';
    g.fillRect(0, 0, S, 6);
    g.fillRect(S * 0.295, 0, 4, S); g.fillRect(S * 0.7, 0, 4, S);
  } else if (watch.strap === 'leather') {
    const base = watch.strapColor || '#6b4428';
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 1800; i++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`;
      g.fillRect(Math.random() * S, Math.random() * S, 2, 2);
    }
    g.strokeStyle = shade(base, 0.25); g.lineWidth = 4; g.setLineDash([16, 10]);
    g.beginPath(); g.moveTo(S * 0.07, 0); g.lineTo(S * 0.07, S); g.moveTo(S * 0.93, 0); g.lineTo(S * 0.93, S); g.stroke();
  } else {
    const base = watch.strapColor || '#1b1b1b';
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    g.fillStyle = shade(base, 0.06);
    for (let y = 0; y < S; y += 32) g.fillRect(S * 0.15, y, S * 0.7, 14);
  }
  return canvasTex(cv, { repeat: true });
}
