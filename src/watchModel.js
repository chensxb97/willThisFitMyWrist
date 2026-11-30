import * as THREE from 'three';
import { CASE_MATERIALS } from './watches.js';
import { contourPoint, surfaceHeight } from './geometry.js';
import { makeBezelTexture, makeDialTexture, makeStrapTexture } from './textures.js';

// Watch-head local frame: origin = centre of the case back, +Y = dial normal,
// 12 o'clock toward -Z, crown (3 o'clock) toward +X. Millimetres.

function caseMaterial(watch) {
  const m = CASE_MATERIALS[watch.caseColor] || CASE_MATERIALS.steel;
  return new THREE.MeshStandardMaterial({ color: m.color, metalness: m.metalness, roughness: m.roughness });
}

function crystalMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.16,
    clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false,
  });
}

function photoMaterial(tex) {
  // Photos already contain their own lighting, so keep them mostly unlit.
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.3 });
}

function lathe(points, mat, segments = 96) {
  const g = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

/** Flat disc/plane lying in XZ, facing +Y, with canvas "up" pointing at 12 o'clock (-Z). */
function faceUp(mesh) {
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function addLugs(group, watch, mat, zInner, h) {
  const L2 = watch.lugToLug / 2;
  const t = 2.4; // lug thickness
  for (const side of [1, -1]) {
    const s = new THREE.Shape();
    s.moveTo(zInner, 0.12 * h);
    s.lineTo(L2 - 0.4, -0.7);
    s.quadraticCurveTo(L2 + 0.2, -0.5, L2, 0.05 * h + 0.6);
    s.quadraticCurveTo(L2 - 2, 0.42 * h, zInner, 0.6 * h);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.35, bevelThickness: 0.35, bevelSegments: 3, curveSegments: 12 });
    for (const xs of [1, -1]) {
      const m = new THREE.Mesh(g, mat);
      m.rotation.y = -Math.PI / 2; // shape x → Z, extrusion → -X
      m.position.x = xs * (watch.lugWidth / 2 + 0.2) + (xs > 0 ? t : 0);
      if (side < 0) m.scale.x = -1; // object x maps to world Z
      group.add(m);
    }
  }
  // Spring bars.
  const barG = new THREE.CylinderGeometry(0.6, 0.6, watch.lugWidth + 0.4, 12);
  for (const side of [1, -1]) {
    const bar = new THREE.Mesh(barG, mat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.12 * h + 0.5, side * (L2 - 1.8));
    group.add(bar);
  }
}

function buildRoundHead(watch) {
  const g = new THREE.Group();
  const R = watch.diameter / 2, h = watch.thickness;
  const metal = caseMaterial(watch);
  const hasBezel = !!watch.bezel;

  // Case body.
  const body = [[0, 0], [0.78 * R, 0], [0.88 * R, 0.07 * h], [0.97 * R, 0.18 * h], [R, 0.3 * h], [R, 0.55 * h]];
  if (hasBezel) body.push([0.97 * R, 0.62 * h], [0.8 * R, 0.62 * h]);
  else body.push([0.97 * R, 0.68 * h], [0.9 * R, 0.76 * h], [0.84 * R, 0.76 * h], [0.84 * R, 0.7 * h]);
  g.add(lathe(body, metal));

  // Case back (brushed, slightly darker).
  const back = new THREE.Mesh(new THREE.CircleGeometry(0.78 * R, 64), metal.clone());
  back.material.roughness = 0.5; back.rotation.x = Math.PI / 2; back.position.y = -0.01;
  g.add(back);

  let innerR, topY;
  if (hasBezel) {
    const bz = 0.62 * h, bt = 0.8 * h;
    innerR = 0.8 * R;
    const isMetal = watch.bezelStyle === 'plain' || watch.bezelStyle === 'fluted';
    const bezelSideMat = isMetal ? metal : new THREE.MeshStandardMaterial({ color: watch.bezel, metalness: 0.3, roughness: 0.4 });
    g.add(lathe([[innerR, bz], [0.99 * R, bz], [0.995 * R, bt - 0.04 * h], [0.95 * R, bt]], metal));
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.82 * R, 0.95 * R, 128),
      new THREE.MeshStandardMaterial({
        map: makeBezelTexture(watch, 0.82 / 0.95),
        metalness: isMetal ? 1 : 0.15, roughness: isMetal ? 0.25 : 0.35,
        color: isMetal ? (CASE_MATERIALS[watch.caseColor] || CASE_MATERIALS.steel).color : 0xffffff,
      }),
    );
    faceUp(ring).position.y = bt + 0.01;
    g.add(ring);
    g.add(lathe([[0.82 * R, bt], [0.8 * R, bt - 0.02 * h]], bezelSideMat));
    topY = bt;
  } else {
    innerR = 0.84 * R;
    topY = 0.76 * h;
  }

  // Dial and rehaut.
  const dialY = topY - 0.12 * h;
  const dialR = innerR - 0.6;
  const dial = new THREE.Mesh(new THREE.CircleGeometry(dialR, 96), new THREE.MeshStandardMaterial({ map: makeDialTexture(watch), roughness: 0.45, metalness: 0.1 }));
  faceUp(dial).position.y = dialY;
  g.add(dial);
  g.add(lathe([[dialR, dialY], [innerR, topY]], new THREE.MeshStandardMaterial({ color: watch.dial, roughness: 0.6 })));

  // A photo of the real watch, cropped to the case outline, replaces the drawn dial and bezel.
  if (watch.facePhoto) {
    const face = new THREE.Mesh(new THREE.CircleGeometry(R * 0.985, 96), photoMaterial(watch.facePhoto));
    faceUp(face).position.y = topY + 0.05;
    g.add(face);
  }

  // Domed crystal.
  const dh = Math.max(0.4, 0.05 * h);
  const Rs = (innerR * innerR + dh * dh) / (2 * dh);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(Rs, 64, 8, 0, Math.PI * 2, 0, Math.asin(Math.min(1, innerR / Rs))), crystalMaterial());
  cap.position.y = topY + dh - Rs;
  cap.renderOrder = 2;
  g.add(cap);

  // Crown (+ pushers for chronographs).
  const crownR = Math.min(3.2, 0.24 * h), crownL = 3;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(crownR, crownR, crownL, 24), metal);
  crown.rotation.z = Math.PI / 2;
  crown.position.set(R + crownL / 2 - 0.3, 0.42 * h, 0);
  g.add(crown);
  if (watch.subdials) {
    for (const a of [-0.65, 0.65]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 3.2, 16), metal);
      p.rotation.z = Math.PI / 2;
      p.rotation.y = a;
      p.position.set(Math.cos(a) * (R + 1.2), 0.42 * h, Math.sin(a) * (R + 1.2));
      g.add(p);
    }
  }

  if (watch.integrated) {
    addEndLinks(g, watch, metal, R * 0.55, h);
  } else {
    addLugs(g, watch, metal, 0.8 * R, h);
  }
  return g;
}

function addEndLinks(group, watch, mat, zInner, h) {
  const L2 = watch.lugToLug / 2;
  for (const side of [1, -1]) {
    const len = Math.max(1, L2 - zInner);
    const b = new THREE.Mesh(new THREE.BoxGeometry(watch.lugWidth, 0.36 * h, len), mat);
    b.position.set(0, 0.2 * h, side * (zInner + len / 2));
    group.add(b);
  }
}

function roundedRect(w, l, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -l / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + l - r); s.quadraticCurveTo(x + w, y + l, x + w - r, y + l);
  s.lineTo(x + r, y + l); s.quadraticCurveTo(x, y + l, x, y + l - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function buildRectHead(watch) {
  const g = new THREE.Group();
  const W = watch.diameter, Lc = watch.length || watch.diameter, h = watch.thickness;
  const metal = caseMaterial(watch);
  const rad = Math.min(W, Lc) * (watch.indices === 'smart' ? 0.24 : 0.12);
  const bevel = Math.min(1.2, h * 0.12);
  const geo = new THREE.ExtrudeGeometry(roundedRect(W - 2 * bevel, Lc - 2 * bevel, rad), {
    depth: h * 0.78 - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 16,
  });
  const body = new THREE.Mesh(geo, metal);
  body.rotation.x = -Math.PI / 2; // extrude toward +Y, shape y → -Z
  body.position.y = bevel;
  g.add(body);

  const topY = h * 0.78;
  const faceW = W * (watch.indices === 'digital' ? 0.86 : 0.8), faceL = Lc * (watch.indices === 'digital' ? 0.8 : 0.8);
  const dial = new THREE.Mesh(new THREE.PlaneGeometry(faceW, faceL), new THREE.MeshStandardMaterial({ map: makeDialTexture(watch, faceW / faceL), roughness: 0.5 }));
  faceUp(dial).position.y = topY + 0.02;
  g.add(dial);
  if (watch.facePhoto) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(W - 2 * bevel, Lc - 2 * bevel), photoMaterial(watch.facePhoto));
    faceUp(face).position.y = topY + 0.05;
    g.add(face);
  }
  const glassShape = roundedRect(faceW + 1, faceL + 1, Math.max(0.5, rad * 0.7));
  const glass = new THREE.Mesh(new THREE.ExtrudeGeometry(glassShape, { depth: h * 0.2, bevelEnabled: true, bevelSize: 0.6, bevelThickness: 0.6, bevelSegments: 4 }), crystalMaterial());
  glass.rotation.x = -Math.PI / 2; glass.position.y = topY;
  glass.renderOrder = 2;
  g.add(glass);

  const crownR = Math.min(2.6, 0.25 * h);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(crownR, crownR, 2.6, 20), metal);
  crown.rotation.z = Math.PI / 2;
  crown.position.set(W / 2 + 1, 0.5 * h, 0);
  if (watch.indices !== 'digital') g.add(crown);

  if (!watch.integrated && watch.lugToLug > Lc + 1) addLugs(g, watch, metal, Lc / 2 - 1.5, h);
  return g;
}

/** Where the strap attaches to the head, in head-local coordinates (+Z side). */
function strapAttach(watch) {
  const h = watch.thickness;
  const L2 = watch.lugToLug / 2;
  if (watch.shape === 'round' && !watch.integrated) return { z: L2 - 1.8, y: 0.12 * h + 0.5 };
  if (watch.shape === 'rect' && !watch.integrated && watch.lugToLug > (watch.length || 0) + 1) return { z: L2 - 1.8, y: 0.12 * h + 0.5 };
  return { z: L2 - 1.5, y: 0.25 * h };
}

/**
 * Builds the strap as a ribbon that leaves the lugs, drops tangentially onto the wrist
 * and wraps around the cross-section.
 */
function buildStrap(watch, a, b, headBaseY) {
  const t = watch.strap === 'bracelet' ? 3.6 : watch.strap === 'leather' ? 3.2 : 3.4;
  const w = watch.lugWidth * (watch.integrated ? 0.98 : 1);
  const gap = 0.25 + t / 2;
  const A0 = strapAttach(watch);
  const A = { z: A0.z, y: headBaseY + A0.y };
  // Make sure the attachment point is outside the wrist.
  const sh = surfaceHeight(a, b, A.z);
  if (sh != null && A.y < sh + gap) A.y = sh + gap;

  const ao = a + gap, bo = b + gap;
  const N = 240;
  const pts = [];
  for (let i = 0; i <= N; i++) pts.push(contourPoint(ao, bo, Math.PI / 2 - (i / N) * Math.PI));
  // Outer tangent from A: point that maximises the angle measured from "straight down" toward +Z.
  let best = -1, bestPsi = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const dz = pts[i].z - A.z, dy = pts[i].y - A.y;
    if (dy >= -0.01) continue;
    const psi = Math.atan2(dz, -dy);
    if (psi > bestPsi) { bestPsi = psi; best = i; }
  }
  if (best < 0) best = Math.floor(N / 2);
  const half = [A];
  // Short straight run out of the lugs so the strap doesn't kink at the spring bar.
  const first = pts[best];
  const len0 = Math.hypot(first.z - A.z, first.y - A.y);
  const steps = Math.max(1, Math.round(len0 / 2));
  for (let s = 1; s < steps; s++) half.push({ z: A.z + ((first.z - A.z) * s) / steps, y: A.y + ((first.y - A.y) * s) / steps });
  for (let i = best; i <= N; i++) half.push(pts[i]);
  const path = half.concat(half.slice(0, -1).reverse().map((p) => ({ z: -p.z, y: p.y })));

  const geo = ribbonGeometry(path, w, t);
  let mat;
  const map = makeStrapTexture(watch);
  map.repeat.set(1, 1);
  if (watch.strap === 'bracelet') {
    const m = CASE_MATERIALS[watch.caseColor] || CASE_MATERIALS.steel;
    mat = new THREE.MeshStandardMaterial({ map, color: m.color, metalness: 1, roughness: 0.28 });
  } else if (watch.strap === 'leather') {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.75, metalness: 0 });
  } else {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.85, metalness: 0 });
  }
  const strap = new THREE.Group();
  const mesh = new THREE.Mesh(geo, mat);
  strap.add(mesh);

  // Clasp / buckle under the wrist.
  const bottom = { z: 0, y: -bo };
  if (watch.strap === 'bracelet') {
    const c = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 1.6, 34), mat.clone());
    c.material.map = null;
    c.position.set(0, bottom.y - t / 2 - 0.8, 0);
    strap.add(c);
  } else {
    const metal = caseMaterial(watch);
    const frame = new THREE.Group();
    const bw = w * 0.85, bl = 16;
    for (const [sx, sz, px, pz] of [[bw, 1.6, 0, -bl / 2], [bw, 1.6, 0, bl / 2], [1.6, bl, -bw / 2, 0], [1.6, bl, bw / 2, 0]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(sx, 1.4, sz), metal);
      bar.position.set(px, 0, pz);
      frame.add(bar);
    }
    frame.position.set(0, bottom.y - t / 2 - 0.7, -14);
    strap.add(frame);
  }
  return strap;
}

/** Thick ribbon along a 2D path in the YZ plane, extruded across X. */
function ribbonGeometry(path, width, thick) {
  const n = path.length;
  const normals = path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], c = path[Math.min(n - 1, i + 1)];
    let tz = c.z - a.z, ty = c.y - a.y;
    const l = Math.hypot(tz, ty) || 1; tz /= l; ty /= l;
    let nz = ty, ny = -tz; // perpendicular
    if (nz * p.z + ny * p.y < 0) { nz = -nz; ny = -ny; }
    return { z: nz, y: ny };
  });
  const lens = [0];
  for (let i = 1; i < n; i++) lens.push(lens[i - 1] + Math.hypot(path[i].z - path[i - 1].z, path[i].y - path[i - 1].y));
  const pitch = 9; // mm per texture repeat
  const pos = [], uv = [], idx = [];
  const ring = (i) => {
    const p = path[i], nn = normals[i];
    const out = { z: p.z + nn.z * thick / 2, y: p.y + nn.y * thick / 2 };
    const inn = { z: p.z - nn.z * thick / 2, y: p.y - nn.y * thick / 2 };
    return [
      [-width / 2, out.y, out.z], [width / 2, out.y, out.z],
      [width / 2, inn.y, inn.z], [-width / 2, inn.y, inn.z],
    ];
  };
  // Four separate strips (outer, inner, two sides) so normals stay crisp.
  const strips = [[0, 1], [2, 3], [1, 2], [3, 0]];
  for (const [ca, cb] of strips) {
    const base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const r = ring(i);
      pos.push(...r[ca], ...r[cb]);
      const v = lens[i] / pitch;
      uv.push(0, v, 1, v);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Normals may point inward depending on winding; render both sides.
  return g;
}

/**
 * Full assembly (head + strap) positioned on a wrist with half-width a and half-thickness b.
 * `wrist` = 'left' | 'right' — on a right wrist the head is rotated so the crown faces the elbow.
 */
export function buildWatchAssembly(watch, a, b, wrist = 'left') {
  const root = new THREE.Group();
  const head = watch.shape === 'rect' ? buildRectHead(watch) : buildRoundHead(watch);
  const baseY = b + 0.3;
  head.position.y = baseY;
  if (wrist === 'right') head.rotation.y = Math.PI;
  root.add(head);
  const strap = buildStrap(watch, a, b, baseY);
  root.add(strap);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      if (o.material && !o.material.transparent) o.material.side = THREE.DoubleSide;
    }
  });
  return root;
}

/**
 * Stylised forearm/wrist: a superellipse tube along X whose cross-section at x≈0 is exactly
 * the measured wrist, widening toward the hand and gently toward the elbow, with rounded ends.
 */
export function buildWristGeometry(a, b, { x0 = -120, x1 = 55, openEnd = false } = {}) {
  const NX = 90, NA = 72;
  const pos = [], idx = [];
  for (let i = 0; i <= NX; i++) {
    const x = x0 + ((x1 - x0) * i) / NX;
    let sa = 1, sb = 1;
    if (x < -14) { const u = (-x - 14) / (-x0 - 14); sa = 1 + 0.22 * u * u + 0.05 * u; sb = 1 + 0.3 * u * u + 0.05 * u; }
    if (x > 14 && !openEnd) { const u = (x - 14) / (x1 - 14); sa = 1 + 0.45 * u ** 1.4; sb = 1 - 0.18 * u; }
    // Rounded end caps.
    const capL = 10;
    let cap = 1;
    if (x - x0 < capL) cap = Math.sqrt(Math.max(0, 1 - ((capL - (x - x0)) / capL) ** 2));
    if (!openEnd && x1 - x < capL) cap = Math.sqrt(Math.max(0, 1 - ((capL - (x1 - x)) / capL) ** 2));
    for (let j = 0; j <= NA; j++) {
      const p = contourPoint(a * sa * cap, b * sb * cap, (j / NA) * Math.PI * 2);
      pos.push(x, p.y, p.z);
    }
  }
  for (let i = 0; i < NX; i++) {
    for (let j = 0; j < NA; j++) {
      const a0 = i * (NA + 1) + j, a1 = a0 + 1, b0 = a0 + NA + 1, b1 = b0 + 1;
      idx.push(a0, a1, b0, a1, b1, b0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
