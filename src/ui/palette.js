// Score → colour ramp: slate → indigo → violet → rose → champagne → ivory.
const STOPS = [
  [0, [42, 47, 69]],
  [35, [52, 58, 120]],
  [55, [104, 88, 196]],
  [70, [190, 132, 196]],
  [82, [236, 178, 160]],
  [91, [243, 217, 164]],
  [100, [255, 248, 228]],
];

export function scoreRGB(score) {
  const s = Math.max(0, Math.min(100, score));
  for (let i = 1; i < STOPS.length; i++) {
    if (s <= STOPS[i][0]) {
      const [a, ca] = STOPS[i - 1];
      const [b, cb] = STOPS[i];
      const t = (s - a) / (b - a);
      return ca.map((c, k) => Math.round(c + (cb[k] - c) * t));
    }
  }
  return STOPS[STOPS.length - 1][1];
}

export function scoreCSS(score, alpha = 1) {
  const [r, g, b] = scoreRGB(score);
  return `rgba(${r},${g},${b},${alpha})`;
}

export const GRADIENT_CSS = `linear-gradient(90deg, ${STOPS.map(([s]) => `${scoreCSS(s)} ${s}%`).join(', ')})`;
