import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildWatchAssembly, buildWristGeometry } from './watchModel.js';
import { buildHand, genericHand } from './handModel.js';

/**
 * A scene containing the wrist (either visible skin, or invisible occluder + shadow catcher
 * for compositing over a photo) with the selected watch strapped on.
 */
export class WristScene {
  constructor(renderer, { visibleWrist = false, skinColor = '#c99a7c' } = {}) {
    this.scene = new THREE.Scene();
    this.visibleWrist = visibleWrist;
    this.skinColor = skinColor;
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x404040, visibleWrist ? 0.6 : 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(30, 120, 60);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const ext = visibleWrist ? 140 : 70;
    Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 500 });
    key.shadow.bias = -0.0005;
    key.shadow.radius = 6;
    this.key = key;
    this.scene.add(key, key.target);

    this.wristGroup = new THREE.Group();
    this.scene.add(this.wristGroup);
    this.watchGroup = null;
  }

  setSkinColor(c) {
    this.skinColor = c;
    if (this.skinMat) this.skinMat.color.set(c);
  }

  /** Light direction in wrist coordinates (used to roughly match a photo's lighting). */
  setLightDir(v) {
    this.key.position.copy(v).normalize().multiplyScalar(150);
  }

  /** `hand` = landmark set from handModel.js (visible scenes only); defaults to a generic hand. */
  update(watch, widthMm, thickMm, wrist, hand = null) {
    const a = widthMm / 2, b = thickMm / 2;
    // Wrist.
    for (const c of [...this.wristGroup.children]) {
      this.wristGroup.remove(c);
      c.traverse((o) => o.geometry?.dispose());
    }
    if (this.visibleWrist) {
      const h = hand || genericHand(widthMm, wrist);
      // The watch sits ~2 cm up the forearm from the base of the palm (landmark 0).
      const offsetX = 0.24 * h.points[9].length();
      this.skinMat ||= new THREE.MeshStandardMaterial({ color: this.skinColor, roughness: 0.62, metalness: 0, side: THREE.DoubleSide });
      const arm = new THREE.Mesh(buildWristGeometry(a, b, { x1: offsetX + 4, openEnd: true }), this.skinMat);
      arm.receiveShadow = true;
      this.wristGroup.add(arm, buildHand(h, a, b, this.skinMat, offsetX));
    } else {
      const geo = buildWristGeometry(a, b);
      // Depth-only occluder (hides the strap behind the wrist) ...
      const occ = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }));
      occ.renderOrder = -1;
      // ... plus a shadow catcher so the watch casts a soft shadow onto the skin in the photo.
      const shadow = new THREE.Mesh(geo, new THREE.ShadowMaterial({ opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }));
      shadow.receiveShadow = true;
      this.wristGroup.add(occ, shadow);
    }
    // Watch.
    if (this.watchGroup) {
      this.scene.remove(this.watchGroup);
      this.watchGroup.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); } });
    }
    this.watchGroup = buildWatchAssembly(watch, a, b, wrist);
    this.scene.add(this.watchGroup);
  }
}

export function makeRenderer(canvas, { alpha = true } = {}) {
  const r = new THREE.WebGLRenderer({ canvas, alpha, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}

/**
 * Orthographic camera that reproduces a photo: a wrist-space vector v lands at image offset
 * s·(v·R, v·U) px from the wrist centre, where R/U are the image right/up axes expressed in
 * wrist coordinates. `center` is in image pixels (y down), `pxPerMm` the photo's scale.
 */
export function photoCamera(cam, { R, U, center, pxPerMm, width, height }) {
  const B = new THREE.Vector3().crossVectors(R, U).normalize();
  const m = new THREE.Matrix4().makeBasis(R.clone().normalize(), U.clone().normalize(), B);
  cam.quaternion.setFromRotationMatrix(m);
  cam.position.copy(B).multiplyScalar(300);
  const cyUp = height - center.y;
  cam.left = -center.x / pxPerMm;
  cam.right = (width - center.x) / pxPerMm;
  cam.top = (height - cyUp) / pxPerMm;
  cam.bottom = -cyUp / pxPerMm;
  cam.near = 1; cam.far = 600;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
}
