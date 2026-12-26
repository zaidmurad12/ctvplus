// Smooth black fades for pictures (the slider's look): many stops along a "smootherstep" curve with
// flat ends - a few straight segments read as visible bands on a TV panel.
const smoother = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);

/** Black from `fromAlpha` at `start` to `toAlpha` at `end` (0..1 along the gradient), flat outside. */
export function blackFade(fromAlpha: number, toAlpha: number, start: number, end: number, steps = 14) {
  const colors: string[] = [];
  const locations: number[] = [];
  if (start > 0) {
    colors.push(`rgba(0,0,0,${fromAlpha})`);
    locations.push(0);
  }
  for (let i = 0; i <= steps; i++) {
    const p = i / steps;
    const a = fromAlpha + (toAlpha - fromAlpha) * smoother(p);
    colors.push(`rgba(0,0,0,${a.toFixed(3)})`);
    locations.push(start + (end - start) * p);
  }
  if (end < 1) {
    colors.push(`rgba(0,0,0,${toAlpha})`);
    locations.push(1);
  }
  return { colors, locations };
}

// Home's slider and the spotlight above the rows: black on the text's side, and towards the foot.
// Flat-ended "smootherstep" fades - a few straight segments read as visible steps on a TV panel.
export const SIDE_FADE = [
  "rgba(0,0,0,1)", "rgba(0,0,0,0.997)", "rgba(0,0,0,0.977)", "rgba(0,0,0,0.931)", "rgba(0,0,0,0.855)", "rgba(0,0,0,0.754)",
  "rgba(0,0,0,0.632)", "rgba(0,0,0,0.5)", "rgba(0,0,0,0.368)", "rgba(0,0,0,0.246)", "rgba(0,0,0,0.145)", "rgba(0,0,0,0.069)",
  "rgba(0,0,0,0.023)", "rgba(0,0,0,0.003)", "rgba(0,0,0,0)", "rgba(0,0,0,0)",
];
export const SIDE_FADE_AT = [0, 0.04, 0.08, 0.12, 0.16, 0.2, 0.24, 0.28, 0.32, 0.36, 0.4, 0.44, 0.48, 0.52, 0.56, 1];
export const BOTTOM_FADE = [...SIDE_FADE].reverse();
export const BOTTOM_FADE_AT = [0, 0.4, 0.44, 0.48, 0.52, 0.56, 0.6, 0.64, 0.68, 0.72, 0.76, 0.8, 0.83, 0.86, 0.88, 1];
