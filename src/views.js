import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { WristScene, makeRenderer, photoCamera } from './scene.js';
import { wristFrame, extractHand, pxPerMmFromHand, TOP_PAIRS, getVideoLandmarker, vec } from './analysis.js';

const up = (v) => ({ x: v.x, y: -v.y }); // image (y-down) → y-up

/** Watch composited over one of the user's photos, with draggable measurement handles. */
export class PhotoView {
  constructor(root, kind, onEdit) {
    this.kind = kind;
    this.onEdit = onEdit;
    this.root = root;
    root.innerHTML = '';
    this.stage = document.createElement('div');
    this.stage.className = 'stage';
    this.photo = document.createElement('canvas');
    this.gl = document.createElement('canvas');
    this.handles = document.createElement('canvas');
    this.photo.className = 'layer'; this.gl.className = 'layer'; this.handles.className = 'layer handles';
    this.stage.append(this.photo, this.gl, this.handles);
    root.append(this.stage);
    this.renderer = makeRenderer(this.gl);
    this.ws = new WristScene(this.renderer, { visibleWrist: false });
    this.camera = new THREE.OrthographicCamera();
    this.showHandles = false;
    this.bindDrag();
  }

  setPhoto(canvas, measurement) {
    this.src = canvas;
    this.m = measurement;
    const { width, height } = canvas;
    for (const c of [this.photo, this.gl, this.handles]) { c.width = width; c.height = height; }
    this.photo.getContext('2d').drawImage(canvas, 0, 0);
    this.stage.style.aspectRatio = `${width} / ${height}`;
    this.renderer.setSize(width, height, false);
  }

  /** dims = { width, thickness } in mm (after calibration). */
  update(watch, dims, wrist) {
    if (!this.m) return;
    this.watch = watch; this.dims = dims; this.wrist = wrist;
    this.ws.update(watch, dims.width, dims.thickness, wrist);
    this.render();
  }

  render() {
    if (!this.m || !this.watch) return;
    const f = wristFrame(this.m);
    const d = up(f.d);
    const measuredMm = this.kind === 'top' ? this.dims.width : this.dims.thickness;
    const pxPerMm = f.lengthPx / measuredMm;
    let R, U;
    if (this.kind === 'top') {
      R = new THREE.Vector3(d.x, 0, d.y);
      U = new THREE.Vector3(d.y, 0, -d.x);
    } else {
      // Dorsal direction in the image: from the centre toward the back-of-wrist edge.
      const acrossUp = up(f.across);
      const u = this.m.dorsalSign < 0 ? { x: -acrossUp.x, y: -acrossUp.y } : acrossUp;
      R = new THREE.Vector3(d.x, u.x, 0);
      U = new THREE.Vector3(d.y, u.y, 0);
    }
    photoCamera(this.camera, { R, U, center: f.center, pxPerMm, width: this.gl.width, height: this.gl.height });
    // Key light: from the camera, a little above and to the left in the photo.
    const B = new THREE.Vector3().crossVectors(R, U);
    this.ws.setLightDir(B.clone().multiplyScalar(1).add(U.clone().multiplyScalar(0.6)).add(R.clone().multiplyScalar(-0.3)));
    this.renderer.render(this.ws.scene, this.camera);
    this.drawHandles(f);
  }

  drawHandles(f) {
    const g = this.handles.getContext('2d');
    g.clearRect(0, 0, this.handles.width, this.handles.height);
    if (!this.showHandles) return;
    const s = Math.max(this.handles.width, this.handles.height) / 900;
    const { A, B } = this.m;
    g.lineWidth = 3 * s;
    g.strokeStyle = '#ffd400'; g.setLineDash([10 * s, 8 * s]);
    g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
    g.setLineDash([]);
    // Forearm direction arrow (toward the fingers).
    const c = f.center, tip = vec.add(c, vec.mul(f.d, 70 * s));
    g.strokeStyle = '#4ad6ff';
    g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(tip.x, tip.y); g.stroke();
    const side = vec.mul(vec.perp(f.d), 10 * s), back = vec.mul(f.d, -14 * s);
    g.beginPath(); g.moveTo(tip.x, tip.y); g.lineTo(tip.x + back.x + side.x, tip.y + back.y + side.y);
    g.moveTo(tip.x, tip.y); g.lineTo(tip.x + back.x - side.x, tip.y + back.y - side.y); g.stroke();
    for (const [p, col] of [[A, '#ffd400'], [B, '#ffd400'], [c, '#4ad6ff']]) {
      g.beginPath(); g.arc(p.x, p.y, 12 * s, 0, Math.PI * 2);
      g.fillStyle = col + '55'; g.fill(); g.strokeStyle = col; g.stroke();
    }
    if (this.kind === 'side') {
      const dp = this.m.dorsalSign < 0 ? A : B;
      g.fillStyle = '#ffd400'; g.font = `${16 * s}px system-ui, sans-serif`;
      g.fillText('back of wrist', dp.x + 16 * s, dp.y - 16 * s);
    }
  }

  bindDrag() {
    let drag = null;
    const toImg = (e) => {
      const r = this.handles.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * this.handles.width, y: ((e.clientY - r.top) / r.height) * this.handles.height };
    };
    this.handles.addEventListener('pointerdown', (e) => {
      if (!this.showHandles || !this.m) return;
      const p = toImg(e);
      const f = wristFrame(this.m);
      const hit = Math.max(this.handles.width, this.handles.height) * 0.04;
      const cands = [['A', this.m.A], ['B', this.m.B], ['C', f.center]];
      let best = null, bd = hit;
      for (const [k, q] of cands) { const dd = vec.len(vec.sub(p, q)); if (dd < bd) { bd = dd; best = k; } }
      if (!best) return;
      drag = { k: best, last: p };
      this.handles.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    this.handles.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const p = toImg(e);
      const delta = vec.sub(p, drag.last);
      drag.last = p;
      if (drag.k === 'A') this.m.A = vec.add(this.m.A, delta);
      else if (drag.k === 'B') this.m.B = vec.add(this.m.B, delta);
      else { this.m.A = vec.add(this.m.A, delta); this.m.B = vec.add(this.m.B, delta); }
      this.onEdit?.(this.kind);
    });
    const end = () => { drag = null; };
    this.handles.addEventListener('pointerup', end);
    this.handles.addEventListener('pointercancel', end);
  }

  setHandles(on) {
    this.showHandles = on;
    this.handles.style.pointerEvents = on ? 'auto' : 'none';
    this.render();
  }

  snapshot() {
    const c = document.createElement('canvas');
    c.width = this.photo.width; c.height = this.photo.height;
    const g = c.getContext('2d');
    g.drawImage(this.photo, 0, 0); g.drawImage(this.gl, 0, 0);
    return c;
  }
}

/** Free-orbit 3D preview of the watch on a model of the measured wrist. */
export class ThreeDView {
  constructor(root) {
    this.root = root;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'three-canvas';
    root.append(this.canvas);
    this.renderer = makeRenderer(this.canvas);
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.ws = new WristScene(this.renderer, { visibleWrist: true });
    this.camera = new THREE.PerspectiveCamera(30, 1, 1, 2000);
    this.camera.position.set(-90, 260, 240);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(35, 0, 0);
    this.controls.enableDamping = true;
    this.controls.minDistance = 80; this.controls.maxDistance = 800;
    this.ws.setLightDir(new THREE.Vector3(-0.4, 1, 0.7));
    this.anim = null;
    new ResizeObserver(() => this.resize()).observe(root);
    this.resize();
  }

  resize() {
    const w = this.root.clientWidth, h = this.root.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  update(watch, dims, wrist, skin, hand = null) {
    if (skin) this.ws.setSkinColor(skin);
    this.ws.update(watch, dims.width, dims.thickness, wrist, hand);
  }

  preset(name) {
    const t = this.controls.target;
    const pos = {
      top: [0.01, 380, 0.01],
      side: [0, 40, 380],
      wearer: [-125, 260, 240],
      edge: [0, 50, -380],
    }[name];
    this.tween(new THREE.Vector3(...pos).add(new THREE.Vector3(t.x, 0, t.z)));
  }

  tween(to) {
    const from = this.camera.position.clone();
    const t0 = performance.now();
    this.tweenFn = (now) => {
      const k = Math.min(1, (now - t0) / 600), e = 1 - (1 - k) ** 3;
      this.camera.position.lerpVectors(from, to, e);
      if (k >= 1) this.tweenFn = null;
    };
  }

  start() {
    if (this.anim) return;
    const loop = (now) => {
      this.anim = requestAnimationFrame(loop);
      this.tweenFn?.(now);
      this.controls.update();
      this.renderer.render(this.ws.scene, this.camera);
    };
    this.anim = requestAnimationFrame(loop);
  }
  stop() { cancelAnimationFrame(this.anim); this.anim = null; }
}

/** Live AR: tracks the hand in the camera feed and renders the watch on the wrist every frame. */
export class LiveView {
  constructor(root, statusEl) {
    this.root = root;
    this.status = statusEl;
    this.wrap = document.createElement('div');
    this.wrap.className = 'stage live-stage';
    this.video = document.createElement('video');
    this.video.playsInline = true; this.video.muted = true;
    this.video.className = 'layer';
    this.gl = document.createElement('canvas');
    this.gl.className = 'layer';
    this.wrap.append(this.video, this.gl);
    root.append(this.wrap);
    this.renderer = makeRenderer(this.gl);
    this.ws = new WristScene(this.renderer, { visibleWrist: false });
    this.camera = new THREE.OrthographicCamera();
    this.flip = false;
    this.smooth = null;
  }

  update(watch, dims, wrist) {
    this.dims = dims; this.wrist = wrist;
    this.ws.update(watch, dims.width, dims.thickness, wrist);
  }

  async start(facing = 'environment') {
    this.stop();
    this.facing = facing;
    this.say('Starting camera…');
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    this.video.srcObject = this.stream;
    await this.video.play();
    const w = this.video.videoWidth, h = this.video.videoHeight;
    this.gl.width = w; this.gl.height = h;
    this.renderer.setSize(w, h, false);
    this.wrap.style.aspectRatio = `${w} / ${h}`;
    this.wrap.classList.toggle('mirrored', facing === 'user');
    this.say('Loading hand tracker…');
    this.landmarker = await getVideoLandmarker();
    this.say('Show the back of your wrist to the camera');
    this.running = true;
    let lastT = -1;
    const loop = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      if (this.video.currentTime === lastT) return;
      lastT = this.video.currentTime;
      const res = this.landmarker.detectForVideo(this.video, performance.now());
      const hand = extractHand(res, w, h);
      this.frame(hand, w, h);
    };
    loop();
  }

  frame(hand, w, h) {
    if (!hand) {
      this.miss = (this.miss || 0) + 1;
      if (this.miss > 5) { this.renderer.clear(); this.smooth = null; this.say('No hand found — keep your whole hand in view'); }
      return;
    }
    this.miss = 0;
    this.say('');
    const W = hand.world.map((p) => new THREE.Vector3(p.x, -p.y, -p.z));
    const hx = W[9].clone().sub(W[0]).normalize();
    const nrm = new THREE.Vector3().crossVectors(W[5].clone().sub(W[0]), W[17].clone().sub(W[0])).normalize();
    let dorsal = this.wrist === 'right' ? nrm.clone().negate() : nrm.clone();
    if (this.flip) dorsal.negate();
    const hy = dorsal.sub(hx.clone().multiplyScalar(dorsal.dot(hx))).normalize();
    const hz = new THREE.Vector3().crossVectors(hx, hy);
    const R = new THREE.Vector3(hx.x, hy.x, hz.x);
    const U = new THREE.Vector3(hx.y, hy.y, hz.y);

    const L = hand.lm;
    const d = vec.norm(vec.sub(L[9], L[0]));
    const handLen = vec.len(vec.sub(L[9], L[0]));
    const center = vec.sub(L[0], vec.mul(d, 0.24 * handLen));
    const pxPerMm = pxPerMmFromHand(hand, TOP_PAIRS);
    if (!pxPerMm) return;

    const k = 0.45;
    if (!this.smooth) this.smooth = { R, U, center, pxPerMm };
    else {
      const s = this.smooth;
      s.R.lerp(R, k).normalize(); s.U.lerp(U, k);
      s.U.sub(s.R.clone().multiplyScalar(s.U.dot(s.R))).normalize();
      s.center = { x: s.center.x + (center.x - s.center.x) * k, y: s.center.y + (center.y - s.center.y) * k };
      s.pxPerMm += (pxPerMm - s.pxPerMm) * k;
    }
    const s = this.smooth;
    photoCamera(this.camera, { R: s.R, U: s.U, center: s.center, pxPerMm: s.pxPerMm, width: w, height: h });
    const B = new THREE.Vector3().crossVectors(s.R, s.U);
    this.ws.setLightDir(B.clone().add(s.U.clone().multiplyScalar(0.6)));
    this.renderer.render(this.ws.scene, this.camera);
  }

  say(t) { if (this.status) { this.status.textContent = t; this.status.hidden = !t; } }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.smooth = null;
  }
}
