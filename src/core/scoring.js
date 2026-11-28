// Seat experience model. Every seat gets five sub-scores (0..1) built from
// real viewing geometry, combined into a 0..100 experience score.

import { clamp } from './layout.js';

const DEG = 180 / Math.PI;

export const WEIGHTS = {
  immersion: 0.32,
  comfort: 0.2,
  centering: 0.2,
  sound: 0.14,
  sightline: 0.14,
};

export const METRIC_LABELS = {
  immersion: 'Immersion',
  comfort: 'Neck comfort',
  centering: 'Centring',
  sound: 'Sound field',
  sightline: 'Clear sightline',
};

const PROFILE = {
  flat: { hTarget: 72, hLow: 26, hHigh: 34, elevIdeal: 8, elevSigma: 13, topLimit: 38 },
  dome: { hTarget: 180, hLow: 55, hHigh: 40, elevIdeal: 24, elevSigma: 15, topLimit: 999 },
};

export const TIERS = [
  { min: 90, name: 'Reference', key: 'reference' },
  { min: 80, name: 'Prime', key: 'prime' },
  { min: 68, name: 'Excellent', key: 'excellent' },
  { min: 52, name: 'Good', key: 'good' },
  { min: 0, name: 'Compromised', key: 'compromised' },
];

export function tierFor(score) {
  return TIERS.find((t) => score >= t.min);
}

const gauss = (x, s) => Math.exp(-((x / s) ** 2));

function angles(eye, p, fwdYaw) {
  const dx = p.x - eye.x;
  const dy = p.y - eye.y;
  const dz = p.z - eye.z;
  let yaw = Math.atan2(dx, -dz) * DEG - fwdYaw;
  yaw = ((yaw + 540) % 360) - 180;
  const pitch = Math.atan2(dy, Math.hypot(dx, dz)) * DEG;
  return { yaw, pitch, dist: Math.hypot(dx, dy, dz) };
}

/** Score one seat. `front` is the nearest seat in the row ahead (or null). */
export function scoreSeat(theater, seat, front) {
  const { screen } = theater;
  const prof = PROFILE[screen.kind];
  const eye = seat.eye;
  const focus = screen.surface(screen.focusUV[0], screen.focusUV[1]);
  const fwdYaw = Math.atan2(focus.x - eye.x, -(focus.z - eye.z)) * DEG;
  const fa = angles(eye, focus, 0);

  // Horizontal / vertical field of view subtended by the screen.
  let yMin = Infinity, yMax = -Infinity, pMin = Infinity, pMax = -Infinity;
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    // Flat: sweep across the image. Dome: sweep the front half of the spring line.
    const hp = screen.kind === 'flat'
      ? screen.surface(u, screen.focusUV[1])
      : screen.surface(0.5 + 0.5 * Math.cos(-Math.PI * u), 0.5 + 0.5 * Math.sin(-Math.PI * u));
    const a = angles(eye, hp, fwdYaw);
    yMin = Math.min(yMin, a.yaw);
    yMax = Math.max(yMax, a.yaw);
    const b = angles(eye, screen.surface(0.5, u), fwdYaw);
    pMin = Math.min(pMin, b.pitch);
    pMax = Math.max(pMax, b.pitch);
  }
  const hFov = yMax - yMin;
  const vFov = pMax - pMin;
  const topElev = pMax;

  // Immersion: how much of your vision the image fills.
  const hDiff = hFov - prof.hTarget;
  let immersion = gauss(hDiff, hDiff < 0 ? prof.hLow : prof.hHigh);
  // Flat screens: a taller image (1.43:1) fills more of your vertical vision too.
  if (screen.kind === "flat") immersion *= 0.72 + 0.28 * gauss(Math.min(0, vFov - 52), 18);

  // Neck comfort: elevation of the image centre and of its top edge.
  const e = fa.pitch - prof.elevIdeal;
  let comfort = gauss(e, e < 0 ? prof.elevSigma * 0.8 : prof.elevSigma);
  if (topElev > prof.topLimit) comfort *= gauss(topElev - prof.topLimit, 14);

  // Centring: head turn away from the seat's facing + geometric skew of the image.
  const seatFacing = -seat.yaw * DEG; // seats face the arc centre
  const neckTurn = Math.abs((((fwdYaw - seatFacing) + 540) % 360) - 180);
  let skew;
  if (screen.kind === 'flat') {
    const nrm = screen.normal(0.5);
    const vx = eye.x - focus.x;
    const vz = eye.z - focus.z;
    skew = Math.acos(clamp((vx * nrm.x + vz * nrm.z) / Math.hypot(vx, vz), -1, 1)) * DEG;
  } else {
    // Dome: distance from the projection centre drives fisheye distortion.
    const c = screen.center;
    skew = (Math.hypot(eye.x - c.x, eye.y - c.y, eye.z - c.z) / screen.R) * 45;
  }
  const centering = 0.45 * gauss(neckTurn, 22) + 0.55 * gauss(skew, 24);

  // Sound: distance from the mix's tuned listening position.
  const ss = theater.sweetSpot;
  const depth = theater.rows[theater.rows.length - 1].z - theater.rows[0].z || 1;
  const dSound = Math.hypot((eye.x - ss.x) * 1.35, eye.z - ss.z);
  const sound = gauss(dSound, Math.max(4.5, depth * 0.55));

  // Sightline C-value: clearance of your line to the image bottom over the eyes ahead.
  let cValue = null;
  let sightline = 1;
  if (front) {
    const u = clamp(0.5 + eye.x / screen.W, 0, 1);
    const T = screen.surface(screen.kind === 'flat' ? u : 0.5, screen.sightUV);
    const t = (eye.z - front.eye.z) / (eye.z - T.z);
    const lineY = eye.y + t * (T.y - eye.y);
    cValue = lineY - front.eye.y;
    sightline = clamp((cValue + 0.03) / 0.15, 0.1, 1);
  }

  const parts = { immersion, comfort, centering, sound, sightline };
  let total = 0;
  for (const k in WEIGHTS) total += WEIGHTS[k] * parts[k];
  const score = Math.round(total * 1000) / 10;

  return {
    id: seat.id,
    score,
    tier: tierFor(score),
    parts,
    stats: {
      hFov,
      vFov,
      focusElev: fa.pitch,
      topElev,
      neckTurn,
      skew,
      distance: fa.dist,
      cValue,
      tvInches: equivalentTv(hFov),
    },
  };
}

/** Diagonal (inches) of a 16:9 TV that fills the same horizontal angle from 2.5 m. */
export function equivalentTv(hFovDeg) {
  const w = 2 * 2.5 * Math.tan(Math.min(hFovDeg, 170) / 2 / DEG);
  return Math.round((w * Math.hypot(1, 9 / 16)) / 0.0254);
}

export function scoreTheater(theater) {
  const byRow = new Map();
  for (const s of theater.seats) {
    if (!byRow.has(s.row)) byRow.set(s.row, []);
    byRow.get(s.row).push(s);
  }
  const results = new Map();
  for (const s of theater.seats) {
    const prev = byRow.get(s.row - 1);
    let front = null;
    if (prev) {
      let best = Infinity;
      for (const f of prev) {
        const d = Math.abs(f.x - s.x);
        if (d < best) { best = d; front = f; }
      }
      if (best > theater.seatW * 1.6) front = null; // nobody directly ahead
    }
    results.set(s.id, scoreSeat(theater, s, front));
  }
  const ranked = [...results.values()].sort((a, b) => b.score - a.score);
  ranked.forEach((r, i) => { r.rank = i + 1; });
  return { byId: results, ranked };
}
