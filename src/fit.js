import { circumference, flatTopWidth } from './geometry.js';

/**
 * Rules of thumb used by watch enthusiasts:
 *  - Lug-to-lug should not exceed the flat top of the wrist (otherwise the lugs overhang).
 *  - ~75–90 % of the visible wrist width looks "proportional".
 */
export function assessFit(watch, widthMm, thickMm) {
  const a = widthMm / 2, b = thickMm / 2;
  const circ = circumference(a, b);
  const flat = flatTopWidth(a, b);
  const l2l = watch.lugToLug;
  const coverage = l2l / widthMm;
  const overhang = Math.max(0, l2l - widthMm);
  let verdict, tone;
  if (overhang > 0.5) { verdict = 'Lugs overhang your wrist'; tone = 'bad'; }
  else if (coverage > 0.92) { verdict = 'At the limit — wears big'; tone = 'warn'; }
  else if (coverage >= 0.68) { verdict = 'Great fit'; tone = 'good'; }
  else { verdict = 'Fits — wears small'; tone = 'good'; }

  const notes = [];
  notes.push(`Lug-to-lug ${l2l.toFixed(1)} mm covers ${(coverage * 100).toFixed(0)}% of your ${widthMm.toFixed(1)} mm wrist width.`);
  if (l2l > flat) notes.push(`The lugs reach past the flat top of your wrist (~${flat.toFixed(0)} mm), so they will tilt down onto the sides.`);
  if (overhang > 0.5) notes.push(`About ${(overhang / 2).toFixed(1)} mm of each lug sticks out past the edge of your wrist.`);
  if (watch.thickness >= 14) notes.push(`At ${watch.thickness} mm thick it sits tall and may catch on shirt cuffs.`);
  else if (watch.thickness <= 9) notes.push(`At ${watch.thickness} mm thick it slips easily under a cuff.`);
  const ideal = idealRange(widthMm);
  notes.push(`For your wrist, cases around ${ideal[0]}–${ideal[1]} mm with lug-to-lug ≤ ${Math.floor(widthMm * 0.92)} mm tend to look proportional.`);
  return { verdict, tone, coverage, circ, flat, overhang, notes };
}

function idealRange(widthMm) {
  // Empirical: lug-to-lug ≈ 1.17 × case diameter on typical sport watches.
  const maxL2L = widthMm * 0.92, minL2L = widthMm * 0.7;
  return [Math.round(minL2L / 1.17), Math.round(maxL2L / 1.17)];
}
