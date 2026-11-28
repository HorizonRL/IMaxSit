// Procedural screen imagery (no external assets). Draws into a canvas sized to
// the screen's aspect ratio, letterboxing to the chosen content ratio.

function rand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Feature frame: a planet horizon at sunrise, in deep space. */
function drawFeature(ctx, x, y, w, h, dome) {
  const r = rand(7);
  const sky = ctx.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, '#02030a');
  sky.addColorStop(0.55, '#060a1f');
  sky.addColorStop(1, '#0c1840');
  ctx.fillStyle = sky;
  ctx.fillRect(x, y, w, h);

  // Nebula clouds
  for (let i = 0; i < 26; i++) {
    const cx = x + r() * w;
    const cy = y + r() * h * 0.6;
    const rad = (0.08 + r() * 0.22) * w;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    const hue = 210 + r() * 90;
    g.addColorStop(0, `hsla(${hue}, 80%, 55%, ${0.05 + r() * 0.07})`);
    g.addColorStop(1, 'hsla(0,0%,0%,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }
  // Stars
  for (let i = 0; i < 1400; i++) {
    const sx = x + r() * w;
    const sy = y + r() * h * 0.78;
    const m = r();
    ctx.fillStyle = `rgba(255,${235 + m * 20},${215 + m * 40},${0.25 + m * 0.75})`;
    const s = m > 0.985 ? 2.6 : m > 0.9 ? 1.6 : 1;
    ctx.fillRect(sx, sy, s, s);
  }

  // Planet limb
  const pr = w * (dome ? 0.9 : 1.25);
  const pcx = x + w * 0.5;
  const planetCy = y + h * (dome ? 0.84 : 0.78) + pr;
  const pg = ctx.createRadialGradient(pcx, planetCy - pr * 0.95, pr * 0.1, pcx, planetCy, pr);
  pg.addColorStop(0, '#2f6fd6');
  pg.addColorStop(0.55, '#123a86');
  pg.addColorStop(1, '#020818');
  // Atmosphere glow
  const atm = ctx.createRadialGradient(pcx, planetCy, pr * 0.985, pcx, planetCy, pr * 1.06);
  atm.addColorStop(0, 'rgba(120,190,255,0.95)');
  atm.addColorStop(0.35, 'rgba(70,140,255,0.35)');
  atm.addColorStop(1, 'rgba(40,80,200,0)');
  ctx.fillStyle = atm;
  ctx.beginPath();
  ctx.arc(pcx, planetCy, pr * 1.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(pcx, planetCy, pr, 0, Math.PI * 2);
  ctx.fill();
  // Cloud bands on the planet
  ctx.save();
  ctx.beginPath();
  ctx.arc(pcx, planetCy, pr, 0, Math.PI * 2);
  ctx.clip();
  for (let i = 0; i < 120; i++) {
    const a = -Math.PI / 2 + (r() - 0.5) * 0.9;
    const d = pr * (0.86 + r() * 0.13);
    const cx = pcx + Math.cos(a) * d;
    const cy = planetCy + Math.sin(a) * d;
    ctx.fillStyle = `rgba(230,240,255,${0.05 + r() * 0.12})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, w * (0.02 + r() * 0.08), h * (0.004 + r() * 0.01), a + Math.PI / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Sunrise on the limb
  const sx = x + w * 0.62;
  const sy = planetCy - Math.sqrt(Math.max(0, pr * pr - (sx - pcx) ** 2)) - 2;
  const sun = ctx.createRadialGradient(sx, sy, 0, sx, sy, w * 0.42);
  sun.addColorStop(0, 'rgba(255,255,250,1)');
  sun.addColorStop(0.03, 'rgba(255,240,205,0.95)');
  sun.addColorStop(0.12, 'rgba(255,190,120,0.35)');
  sun.addColorStop(0.4, 'rgba(255,140,80,0.08)');
  sun.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = sun;
  ctx.fillRect(x, y, w, h);
  // Horizontal anamorphic streak
  const streak = ctx.createLinearGradient(x, sy, x + w, sy);
  streak.addColorStop(0, 'rgba(120,170,255,0)');
  streak.addColorStop(0.62, 'rgba(200,225,255,0.55)');
  streak.addColorStop(1, 'rgba(120,170,255,0)');
  ctx.fillStyle = streak;
  ctx.fillRect(x, sy - h * 0.004, w, h * 0.008);
  ctx.globalCompositeOperation = 'source-over';
}

/** Calibration grid — makes keystone and curvature distortion obvious from any seat. */
function drawGrid(ctx, x, y, w, h, dome, label) {
  ctx.fillStyle = '#0b0c10';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = Math.max(1, w / 900);
  if (dome) {
    const cx = x + w / 2, cy = y + h / 2;
    for (let i = 1; i <= 9; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, (i / 9) * (w / 2), 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let a = 0; a < 24; a++) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos((a / 24) * Math.PI * 2) * w / 2, cy + Math.sin((a / 24) * Math.PI * 2) * h / 2);
      ctx.stroke();
    }
  } else {
    const cols = 24;
    const cell = w / cols;
    for (let i = 0; i <= cols; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * cell, y);
      ctx.lineTo(x + i * cell, y + h);
      ctx.stroke();
    }
    for (let j = 0; j <= Math.ceil(h / cell); j++) {
      ctx.beginPath();
      ctx.moveTo(x, y + h / 2 + (j - Math.ceil(h / cell / 2)) * cell);
      ctx.lineTo(x + w, y + h / 2 + (j - Math.ceil(h / cell / 2)) * cell);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(243,217,164,0.9)';
    ctx.lineWidth = Math.max(2, w / 400);
    const cr = Math.min(w, h) * 0.42;
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, cr, 0, Math.PI * 2);
    ctx.stroke();
    for (const [fx, fy] of [[0.12, 0.15], [0.88, 0.15], [0.12, 0.85], [0.88, 0.85]]) {
      ctx.beginPath();
      ctx.arc(x + w * fx, y + h * fy, Math.min(w, h) * 0.08, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = Math.max(2, w / 500);
  ctx.beginPath();
  ctx.moveTo(x + w / 2 - w * 0.03, y + h / 2);
  ctx.lineTo(x + w / 2 + w * 0.03, y + h / 2);
  ctx.moveTo(x + w / 2, y + h / 2 - w * 0.03);
  ctx.lineTo(x + w / 2, y + h / 2 + w * 0.03);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `600 ${Math.round(w / 34)}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h / 2 + w * 0.07);
}

/**
 * @param {{aspect:number, dome:boolean, mode:'feature'|'grid', frame:'native'|'1.90'|'2.39'}} o
 * @returns {{canvas:HTMLCanvasElement, avg:[number,number,number]}}
 */
export function renderScreenContent({ aspect, dome, mode, frame }) {
  const W = 2048;
  const H = dome ? 2048 : Math.round(W / aspect);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  let x = 0, y = 0, w = W, h = H;
  const target = frame === '1.90' ? 1.9 : frame === '2.39' ? 2.39 : null;
  if (!dome && target && target > aspect + 0.01) {
    h = Math.round(W / target);
    y = Math.round((H - h) / 2);
  }
  const label = dome ? 'DOME · FISHEYE' : `${(w / h).toFixed(2)} : 1`;
  if (mode === 'grid') drawGrid(ctx, x, y, w, h, dome, label);
  else drawFeature(ctx, x, y, w, h, dome);

  if (dome) {
    // Mask outside the fisheye disc
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, W / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
  }

  const s = document.createElement('canvas');
  s.width = s.height = 8;
  const sctx = s.getContext('2d');
  sctx.drawImage(c, 0, 0, 8, 8);
  const d = sctx.getImageData(0, 0, 8, 8).data;
  let rr = 0, gg = 0, bb = 0;
  for (let i = 0; i < d.length; i += 4) { rr += d[i]; gg += d[i + 1]; bb += d[i + 2]; }
  const n = d.length / 4;
  return { canvas: c, avg: [rr / n / 255, gg / n / 255, bb / n / 255] };
}
