// Pure geometry: turns a theater spec into a screen surface, rows and seats.
// Coordinates (metres): x = right (audience view), y = up, z = toward the audience.
// The screen centre sits near z = 0 and faces +z.

export const EYE_HEIGHT = 1.15; // seated eye height above the row floor
const DEG = Math.PI / 180;

const CLASS_DEFAULTS = {
  gt: {
    firstRowK: 0.24, lastRowK: 0.86, riser: 0.42, rowDepth: 1.05, screenBottom: 0.9,
    curvK: 2.2, seatW: 0.6, fan: 0.05, margin: 1.2, sideAisle: 1.1, aisleW: 1.3, aisleK: 0.27, arcK: 2.6,
  },
  laser: {
    firstRowK: 0.3, lastRowK: 1.1, riser: 0.36, rowDepth: 1.05, screenBottom: 1.1,
    curvK: 3, seatW: 0.58, fan: 0.07, margin: 1.2, sideAisle: 1.1, aisleW: 1.2, aisleK: 0.27, arcK: 3,
  },
  digital: {
    firstRowK: 0.32, lastRowK: 1.3, riser: 0.3, rowDepth: 1.0, screenBottom: 1.0,
    curvK: 4, seatW: 0.56, fan: 0.05, margin: 1.0, sideAisle: 1.0, aisleW: 1.1, aisleK: 0.3, arcK: 4,
  },
  dome: {
    tiltDeg: 30, frontK: 0.38, backK: 0.55, riser: 0.55, rowDepth: 1.1, seatW: 0.62,
    sideAisle: 0.8, aisleW: 1.1, aisleK: 0.32,
  },
};

export function rowLabel(i) {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I / O, like most houses
  if (i < letters.length) return letters[i];
  return letters[Math.floor(i / letters.length) - 1] + letters[i % letters.length];
}

export function buildTheater(spec) {
  if (spec.cls === 'dome') return buildDome(spec);
  return buildFlat(spec);
}

/* ---------------------------------------------------------------- flat */

function flatScreen(spec, p) {
  const W = spec.screenW;
  const H = spec.screenH || W / spec.aspect;
  const Rs = W * p.curvK;
  const b = p.screenBottom;
  const surface = (u, v) => {
    const phi = ((u - 0.5) * W) / Rs;
    return { x: Rs * Math.sin(phi), y: b + v * H, z: Rs * (1 - Math.cos(phi)) };
  };
  const normal = (u) => {
    const phi = ((u - 0.5) * W) / Rs;
    return { x: -Math.sin(phi), y: 0, z: Math.cos(phi) };
  };
  return {
    kind: 'flat', W, H, aspect: W / H, bottom: b, curvR: Rs,
    surface, normal, focusUV: [0.5, 0.5], sightUV: 0,
  };
}

function buildFlat(spec) {
  const p = { ...CLASS_DEFAULTS[spec.cls], ...(spec.fan != null ? { fan: spec.fan } : {}) };
  const screen = flatScreen(spec, p);
  const W = screen.W;
  let rowCount = Math.floor(((p.lastRowK - p.firstRowK) * W) / p.rowDepth) + 1;
  let margin = p.margin;

  let result = layoutFlat(spec, p, screen, rowCount, margin);
  // Trim towards the venue's published capacity: narrow the hall first, then remove back rows.
  if (spec.capacity) {
    for (let guard = 0; guard < 80 && result.seats.length > spec.capacity * 1.06; guard++) {
      if (margin > -W * 0.08) margin -= 0.4;
      else if (rowCount > 8) rowCount -= 1;
      else break;
      result = layoutFlat(spec, p, screen, rowCount, margin);
    }
  }
  return result;
}

function layoutFlat(spec, p, screen, rowCount, margin) {
  const W = screen.W;
  const arcR = W * p.arcK;
  const arcCenterZ = -arcR;
  const firstZ = Math.max(4.2, p.firstRowK * W);
  const halfW = (z) => W / 2 + margin + p.fan * z;
  const aisleX = W * p.aisleK;

  const rows = [];
  const seats = [];
  for (let i = 0; i < rowCount; i++) {
    const z = firstZ + i * p.rowDepth;
    const floorY = i * p.riser;
    const r = z - arcCenterZ;
    const label = rowLabel(i);
    const lim = Math.max(halfW(z) - p.sideAisle, aisleX + p.aisleW);
    const blocks = [
      [-lim, -aisleX - p.aisleW / 2],
      [-aisleX + p.aisleW / 2, aisleX - p.aisleW / 2],
      [aisleX + p.aisleW / 2, lim],
    ];
    const rowSeats = placeRow(blocks, r, arcCenterZ, p.seatW, floorY);
    rowSeats.forEach((s, k) => {
      s.id = `${label}${k + 1}`;
      s.row = i;
      s.rowLabel = label;
      s.num = k + 1;
      seats.push(s);
    });
    rows.push({ index: i, label, z, floorY, radius: r, halfW: lim + p.sideAisle, count: rowSeats.length });
  }

  const last = rows[rows.length - 1];
  const backZ = last.z + p.rowDepth / 2 + 1.4;
  const ceilingY = Math.max(screen.bottom + screen.H + 2.2, last.floorY + EYE_HEIGHT + 3.2);
  return {
    spec, kind: 'flat', screen, rows, seats, arcCenterZ,
    rowDepth: p.rowDepth, seatW: p.seatW, riser: p.riser, aisleX, aisleW: p.aisleW,
    hall: { frontZ: -1.2, backZ, ceilingY, halfW: (z) => halfW(Math.max(z, 0)) },
    sweetSpot: { x: 0, z: firstZ + (last.z - firstZ) * 0.62 },
  };
}

/** Places seats along an arc of radius r inside lateral blocks [[x0,x1],...]. */
function placeRow(blocks, r, arcCenterZ, seatW, floorY) {
  const seats = [];
  for (const [x0, x1] of blocks) {
    if (x1 <= x0) continue;
    const s0 = r * Math.asin(clamp(x0 / r, -1, 1));
    const s1 = r * Math.asin(clamp(x1 / r, -1, 1));
    const n = Math.floor((s1 - s0) / seatW);
    if (n < 1) continue;
    const pad = (s1 - s0 - n * seatW) / 2;
    for (let k = 0; k < n; k++) {
      const theta = (s0 + pad + (k + 0.5) * seatW) / r;
      const x = r * Math.sin(theta);
      const z = arcCenterZ + r * Math.cos(theta);
      seats.push({ x, z, floorY, yaw: theta, eye: { x, y: floorY + EYE_HEIGHT, z } });
    }
  }
  return seats;
}

/* ---------------------------------------------------------------- dome */

function buildDome(spec) {
  const p = CLASS_DEFAULTS.dome;
  const R = spec.domeD / 2;
  const t = p.tiltDeg * DEG;
  const frontZ = 3;
  const C = { x: 0, y: 1.2 + R * Math.sin(t), z: frontZ + p.frontK * R };
  const n = { x: 0, y: Math.cos(t), z: -Math.sin(t) }; // dome axis (pole)
  const up = { x: 0, y: Math.sin(t), z: Math.cos(t) }; // image "up" on the dome
  const right = { x: 1, y: 0, z: 0 };

  // Fisheye mapping: image centre = pole, image edge = spring line.
  const surface = (u, v) => {
    const dx = 2 * u - 1;
    const dy = 2 * v - 1;
    const rr = Math.min(1, Math.hypot(dx, dy));
    const a = (rr * Math.PI) / 2;
    const cb = rr > 1e-9 ? dx / Math.hypot(dx, dy) : 0;
    const sb = rr > 1e-9 ? dy / Math.hypot(dx, dy) : 0;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    return {
      x: C.x + R * (ca * n.x + sa * (cb * right.x + sb * up.x)),
      y: C.y + R * (ca * n.y + sa * (cb * right.y + sb * up.y)),
      z: C.z + R * (ca * n.z + sa * (cb * right.z + sb * up.z)),
    };
  };

  const screen = {
    kind: 'dome', R, center: C, tilt: t, axis: n, W: spec.domeD, H: R, aspect: 1,
    surface, focusUV: [0.5, 0.2], sightUV: 0.05, bottom: C.y - R * Math.sin(t),
  };

  const arcCenterZ = C.z - 1.6 * R;
  const rows = [];
  const seats = [];
  for (let i = 0; ; i++) {
    const z = frontZ + i * p.rowDepth;
    if (z > C.z + p.backK * R) break;
    const floorY = i * p.riser;
    const label = rowLabel(i);
    const dyEye = floorY + EYE_HEIGHT - C.y;
    const lim = Math.sqrt(Math.max(0, (0.88 * R) ** 2 - (z - C.z) ** 2 - dyEye ** 2)) - p.sideAisle;
    const aisleX = R * p.aisleK;
    const blocks = [
      [-lim, -aisleX - p.aisleW / 2],
      [-aisleX + p.aisleW / 2, aisleX - p.aisleW / 2],
      [aisleX + p.aisleW / 2, lim],
    ];
    const r = z - arcCenterZ;
    const rowSeats = placeRow(blocks, r, arcCenterZ, p.seatW, floorY);
    rowSeats.forEach((s, k) => {
      s.id = `${label}${k + 1}`;
      s.row = i;
      s.rowLabel = label;
      s.num = k + 1;
      seats.push(s);
    });
    rows.push({ index: i, label, z, floorY, radius: r, halfW: lim + p.sideAisle, count: rowSeats.length });
  }

  const last = rows[rows.length - 1];
  return {
    spec, kind: 'dome', screen, rows, seats, arcCenterZ,
    rowDepth: p.rowDepth, seatW: p.seatW, riser: p.riser, aisleX: R * p.aisleK, aisleW: p.aisleW,
    hall: {
      frontZ: C.z - R, backZ: last.z + p.rowDepth / 2 + 1.2, ceilingY: C.y + R,
      halfW: (z) => Math.sqrt(Math.max(0, R * R - (z - C.z) ** 2)),
    },
    sweetSpot: { x: 0, z: C.z + 0.15 * R },
  };
}

export function clamp(v, a, b) {
  return Math.min(b, Math.max(a, v));
}
