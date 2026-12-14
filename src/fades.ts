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
