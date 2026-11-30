import { circumference, flatTopWidth, DEFAULT_THICKNESS_RATIO } from './geometry.js';

// Sizing guidance used by watch enthusiasts, keyed on wrist circumference:
//   6.0" (152 mm): case 34–38, lug-to-lug ≤ 45
//   6.5" (165 mm): case 36–40, lug-to-lug ≤ 48
//   7.0" (178 mm): case 38–42, lug-to-lug ≤ 50
//   7.5" (191 mm): case 40–44, lug-to-lug ≤ 52
//   8.0" (203 mm): case 42–46, lug-to-lug ≤ 55
// The lug-to-lug limit is then adjusted for the wrist's cross-section: at the same
// circumference a flatter (wider) wrist has more room on top than a rounder one.

/** Width of an "average-shaped" wrist with this circumference. */
function typicalWidth(circ) {
  const c1 = circumference(0.5, DEFAULT_THICKNESS_RATIO / 2); // circumference of a 1 mm wide wrist
  return circ / c1;
}

export function idealFor(widthMm, thickMm) {
  const circ = circumference(widthMm / 2, thickMm / 2);
  const shape = widthMm / typicalWidth(circ); // >1 = flatter than average
  const caseMid = (36 + 0.157 * (circ - 152)) * (1 + (shape - 1) * 0.5);
  const l2lMax = (45 + 0.196 * (circ - 152)) * shape;
  const l2lMin = l2lMax - 7;
  const thickMax = 11 + 0.05 * (circ - 152);
  const lugMid = caseMid * 0.5;
  return {
    circ,
    shape,
    caseDia: [caseMid - 2, caseMid + 2],
    lugToLug: [l2lMin, l2lMax],
    thickness: [0, thickMax],
    lugWidth: [Math.round(lugMid - 1), Math.round(lugMid + 1)],
  };
}

const r1 = (v) => (Math.round(v * 2) / 2).toFixed(1).replace(/\.0$/, '');

export function assessFit(watch, widthMm, thickMm) {
  const ideal = idealFor(widthMm, thickMm);
  const a = widthMm / 2, b = thickMm / 2;
  const flat = flatTopWidth(a, b);
  const l2l = watch.lugToLug;
  const [lo, hi] = ideal.lugToLug;
  const overhang = Math.max(0, l2l - widthMm);

  let verdict, tone, size;
  if (overhang > 0.5 || l2l > hi + 3) { verdict = 'Too big'; tone = 'bad'; size = 'too-big'; }
  else if (l2l > hi) { verdict = 'Slightly big'; tone = 'warn'; size = 'big'; }
  else if (l2l < lo - 4) { verdict = 'Too small'; tone = 'bad'; size = 'too-small'; }
  else if (l2l < lo) { verdict = 'Slightly small'; tone = 'warn'; size = 'small'; }
  else { verdict = 'Ideal fit'; tone = 'good'; size = 'ideal'; }

  // Position on a scale running from "too small" to "too big" (0..1), for the meter.
  const scaleLo = lo - 8, scaleHi = hi + 8;
  const position = Math.min(1, Math.max(0, (l2l - scaleLo) / (scaleHi - scaleLo)));

  const caseW = watch.diameter;
  const rows = [
    row('Case width', caseW, ideal.caseDia, `${r1(ideal.caseDia[0])}–${r1(ideal.caseDia[1])} mm`),
    row('Lug-to-lug', l2l, ideal.lugToLug, `${r1(lo)}–${r1(hi)} mm`),
    row('Thickness', watch.thickness, ideal.thickness, `≤ ${r1(ideal.thickness[1])} mm`),
    row('Lug width', watch.lugWidth, ideal.lugWidth, `${ideal.lugWidth[0]}–${ideal.lugWidth[1]} mm`),
  ];

  const notes = [];
  if (size === 'too-big' || size === 'big') {
    notes.push(`Lug-to-lug is ${r1(l2l - hi)} mm over the ${r1(hi)} mm limit for your wrist.`);
  } else if (size === 'too-small' || size === 'small') {
    notes.push(`Lug-to-lug is ${r1(lo - l2l)} mm under the ideal range, so it will look small on your wrist.`);
  } else {
    notes.push(`Lug-to-lug sits inside the ${r1(lo)}–${r1(hi)} mm range for your wrist.`);
  }
  if (overhang > 0.5) notes.push(`About ${r1(overhang / 2)} mm of each lug sticks out past the edge of your wrist.`);
  else if (l2l > flat) notes.push(`The lugs reach past the flat top of your wrist (about ${r1(flat)} mm), so they tilt down onto the sides.`);
  if (ideal.shape > 1.06) notes.push('Your wrist is flatter than average, so it can carry a slightly longer watch.');
  else if (ideal.shape < 0.94) notes.push('Your wrist is rounder than average, so shorter lug-to-lug sits better.');
  if (watch.thickness > ideal.thickness[1] + 1.5) notes.push(`At ${watch.thickness} mm thick it sits tall for your wrist.`);

  return { verdict, tone, size, position, ideal, rows, notes, overhang, flat, circ: ideal.circ };
}

function row(label, value, [min, max], idealText) {
  let status = 'ok';
  if (value > max + 0.25) status = 'over';
  else if (value < min - 0.25) status = 'under';
  return { label, value, idealText, status };
}
