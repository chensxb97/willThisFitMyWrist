import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { contourPoint } from './geometry.js';

// Hand built from the 21 MediaPipe landmarks, in wrist coordinates
// (+X toward the fingers, +Y back of the hand, +Z across; mm).
// The watch sits at x = 0; landmark 0 (base of the palm) lies a little toward the hand.

// Generic relaxed left hand, palm down, for a 60 mm wide wrist. Thumb on +Z
// (on a left wrist the dial's 12 o'clock points to -Z, the little-finger side).
const GENERIC_LEFT = [
  [0, 0, 0],
  [14, -6, 20], [32, -9, 36], [51, -10, 46], [68, -10, 52], // thumb
  [90, 2, 19], [128, 0, 23], [151, -3, 25], [170, -6, 26], // index
  [95, 3, 0], [138, 1, 0], [164, -2, 0], [185, -5, 0], // middle
  [91, 2, -17], [130, 0, -19], [154, -3, -20], [173, -6, -21], // ring
  [83, 0, -32], [111, -2, -37], [129, -4, -40], [145, -6, -42], // little
].map(([x, y, z]) => new THREE.Vector3(x, y, z));

const FINGERS = [
  [1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20],
];
// Joint radii (mm, for the generic size) along each finger, base → tip.
const RADII = [
  [13, 11, 9.5, 8.5], [10, 9, 8, 7], [10.5, 9.5, 8.3, 7.3], [10, 9, 7.8, 6.9], [9, 7.8, 7, 6.2],
];

/** Generic hand landmarks for a wrist of the given width, mirrored for the right hand. */
export function genericHand(widthMm, wrist = 'left') {
  const k = widthMm / 60;
  const pts = GENERIC_LEFT.map((p) => p.clone().multiplyScalar(k));
  if (wrist === 'right') pts.forEach((p) => { p.z = -p.z; });
  return { points: pts, scale: k };
}

/**
 * The user's own hand from MediaPipe world landmarks (camera-aligned, mm), re-expressed in
 * wrist coordinates. `scale` rescales it to match the calibrated wrist size.
 */
export function handFromWorld(world, wrist, scale = 1) {
  const W = world.map((p) => new THREE.Vector3(p.x, -p.y, -p.z));
  const hx = W[9].clone().sub(W[0]).normalize();
  const nrm = new THREE.Vector3().crossVectors(W[5].clone().sub(W[0]), W[17].clone().sub(W[0])).normalize();
  // For a left hand `nrm` points out of the back of the hand; for a right hand, out of the palm.
  // Fingers flex toward the palm, so if they're bent we can tell which way the palm faces,
  // and therefore which hand the photo shows, without trusting the wrist setting.
  let flex = 0;
  for (const [mcp, tip] of [[5, 8], [9, 12], [13, 16], [17, 20]]) flex += W[tip].clone().sub(W[mcp]).dot(nrm);
  const palmLen0 = W[9].distanceTo(W[0]);
  let leftHand = wrist !== 'right';
  if (Math.abs(flex) > 0.25 * palmLen0) leftHand = flex < 0;
  const dorsal = leftHand ? nrm : nrm.clone().negate();
  const hy = dorsal.sub(hx.clone().multiplyScalar(dorsal.dot(hx))).normalize();
  const hz = new THREE.Vector3().crossVectors(hx, hy);
  // If the photo shows the other hand, mirror it so the thumb sits on the right side for this wrist.
  const mirror = leftHand !== (wrist !== 'right') ? -1 : 1;
  const pts = W.map((p) => {
    const v = p.clone().sub(W[0]);
    return new THREE.Vector3(v.dot(hx), v.dot(hy), mirror * v.dot(hz)).multiplyScalar(scale);
  });
  const palmLen = pts[9].length();
  return { points: pts, scale: palmLen / 95 };
}

function spherePoints(c, r, out, n = 30) {
  // Fibonacci sphere.
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, rr = Math.sqrt(1 - y * y), t = i * 2.39996;
    out.push(new THREE.Vector3(c.x + Math.cos(t) * rr * r, c.y + y * r, c.z + Math.sin(t) * rr * r));
  }
}

/**
 * Builds the hand mesh. `hand.points` are landmark positions relative to landmark 0;
 * they are placed so landmark 0 sits `offsetX` mm toward the fingers from the watch.
 */
export function buildHand(hand, a, b, material, offsetX) {
  const g = new THREE.Group();
  const P = hand.points.map((p) => p.clone().add(new THREE.Vector3(offsetX, 0, 0)));
  const k = hand.scale;

  // Palm: convex hull around the end of the forearm, the knuckles and the base of the thumb.
  const pts = [];
  for (const [x, sa, sb] of [[offsetX - 6, 1, 1], [offsetX + 6, 1.02, 0.95]]) {
    for (let i = 0; i < 32; i++) {
      const c = contourPoint(a * sa, b * sb, (i / 32) * Math.PI * 2);
      pts.push(new THREE.Vector3(x, c.y, c.z));
    }
  }
  FINGERS.forEach((f, i) => spherePoints(P[f[0]], RADII[i][0] * k, pts));
  spherePoints(P[2].clone().lerp(P[1], 0.3), RADII[0][1] * k, pts);
  // Fleshy pad between the knuckles and the wrist, on the palm side.
  const pad = P[0].clone().lerp(P[9], 0.5); pad.y -= 4 * k;
  spherePoints(pad, 15 * k, pts);
  let palm = new ConvexGeometry(pts);
  palm.deleteAttribute('normal');
  palm = mergeVertices(palm, 0.5);
  palm.computeVertexNormals();
  g.add(new THREE.Mesh(palm, material));

  // Fingers: tapered cylinders between joints with spheres at the knuckles.
  const sphere = new THREE.SphereGeometry(1, 20, 14);
  const up = new THREE.Vector3(0, 1, 0);
  FINGERS.forEach((f, fi) => {
    for (let j = 0; j < f.length; j++) {
      const r = RADII[fi][j] * k;
      const s = new THREE.Mesh(sphere, material);
      s.position.copy(P[f[j]]);
      s.scale.setScalar(r);
      g.add(s);
      if (j === f.length - 1) break;
      const p0 = P[f[j]], p1 = P[f[j + 1]];
      const len = p0.distanceTo(p1);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(RADII[fi][j + 1] * k, r, len, 20, 1, true), material);
      cyl.position.copy(p0).lerp(p1, 0.5);
      cyl.quaternion.setFromUnitVectors(up, p1.clone().sub(p0).normalize());
      g.add(cyl);
    }
  });
  g.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = true; } });
  return g;
}
