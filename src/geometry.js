// Wrist cross-section model.
// A wrist is flatter on top than an ellipse, so we use a superellipse
//   |z/a|^n + |y/b|^n = 1   (n ≈ 2.3)
// with a = half width (across the wrist), b = half thickness (back-of-wrist to palm side).
// Coordinate convention used across the app (millimetres):
//   +X along the forearm toward the hand, +Y out of the back of the wrist, +Z across the wrist.

export const SUPER_N = 2.3;

/** Point on the cross-section for angle phi (phi = PI/2 is the top of the wrist). Returns {z, y}. */
export function contourPoint(a, b, phi, n = SUPER_N) {
  const c = Math.cos(phi), s = Math.sin(phi);
  const e = 2 / n;
  return { z: a * Math.sign(c) * Math.abs(c) ** e, y: b * Math.sign(s) * Math.abs(s) ** e };
}

/** Height of the top surface at lateral offset z (or null if outside the wrist). */
export function surfaceHeight(a, b, z, n = SUPER_N) {
  const t = Math.abs(z / a);
  if (t >= 1) return null;
  return b * (1 - t ** n) ** (1 / n);
}

/** Perimeter of the cross-section (mm), numerically. */
export function circumference(a, b, n = SUPER_N) {
  let p = 0, prev = contourPoint(a, b, 0, n);
  const N = 720;
  for (let i = 1; i <= N; i++) {
    const q = contourPoint(a, b, (i / N) * Math.PI * 2, n);
    p += Math.hypot(q.z - prev.z, q.y - prev.y);
    prev = q;
  }
  return p;
}

/** Width of the "usable" top of the wrist: where the surface is flatter than `maxSlopeDeg`. */
export function flatTopWidth(a, b, maxSlopeDeg = 35, n = SUPER_N) {
  const lim = Math.tan((maxSlopeDeg * Math.PI) / 180);
  let z = 0;
  for (let i = 1; i < 500; i++) {
    const z1 = (i / 500) * a * 0.999;
    const y0 = surfaceHeight(a, b, z1 - 0.01 * a, n), y1 = surfaceHeight(a, b, z1, n);
    if (y0 == null || y1 == null) break;
    if (Math.abs((y1 - y0) / (0.01 * a)) > lim) break;
    z = z1;
  }
  return 2 * z;
}

/** Typical thickness/width ratio of a wrist; used when no side photo is supplied. */
export const DEFAULT_THICKNESS_RATIO = 0.7;

/** Scale width/thickness so the cross-section has the requested circumference. */
export function fitToCircumference(widthMm, thickMm, targetCirc) {
  const c = circumference(widthMm / 2, thickMm / 2);
  const k = targetCirc / c;
  return { width: widthMm * k, thickness: thickMm * k };
}
