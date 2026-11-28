import { scoreCSS } from './palette.js';

// Top-down plan of the auditorium, seats coloured by score.
export class SeatMap {
  constructor(canvas, { onPick, onHover }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onPick = onPick;
    this.onHover = onHover;
    this.hover = null;
    this.selected = null;
    this.look = null;
    canvas.addEventListener('pointermove', (e) => {
      const s = this._hit(e);
      if (s !== this.hover) {
        this.hover = s;
        this.draw();
      }
      canvas.style.cursor = s ? 'pointer' : 'default';
      this.onHover?.(s, e);
    });
    canvas.addEventListener('pointerleave', () => {
      this.hover = null;
      this.draw();
      this.onHover?.(null);
    });
    canvas.addEventListener('click', (e) => {
      const s = this._hit(e);
      if (s) this.onPick?.(s.id);
    });
    new ResizeObserver(() => this._fit()).observe(canvas);
  }

  set(theater, scores) {
    this.theater = theater;
    this.scores = scores;
    const xs = theater.seats.map((s) => Math.abs(s.x));
    const halfW = Math.max(theater.screen.W / 2 + 1, ...xs) + 0.8;
    const zMin = theater.kind === 'dome' ? theater.screen.center.z - theater.screen.R * 0.95 : -0.5;
    const zMax = Math.max(...theater.seats.map((s) => s.z)) + 1;
    this.bounds = { halfW, zMin, zMax };
    this._fit();
  }

  setSelected(id) {
    this.selected = id;
    this.draw();
  }

  setLook(yaw) {
    this.look = yaw;
    this.draw();
  }

  _fit() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.dpr = dpr;
    this.draw();
  }

  _xf() {
    const { halfW, zMin, zMax } = this.bounds;
    const W = this.canvas.width, H = this.canvas.height;
    const pad = 6 * this.dpr;
    const s = Math.min((W - pad * 2) / (halfW * 2), (H - pad * 2) / (zMax - zMin));
    const ox = W / 2;
    const oy = (H - (zMax - zMin) * s) / 2 - zMin * s;
    return { s, map: (x, z) => [ox + x * s, oy + z * s] };
  }

  _hit(e) {
    if (!this.theater) return null;
    const r = this.canvas.getBoundingClientRect();
    const px = (e.clientX - r.left) * this.dpr;
    const py = (e.clientY - r.top) * this.dpr;
    const { s, map } = this._xf();
    let best = null, bd = Infinity;
    for (const seat of this.theater.seats) {
      const [x, y] = map(seat.x, seat.z);
      const d = Math.hypot(x - px, y - py);
      if (d < bd) { bd = d; best = seat; }
    }
    return bd < Math.max(6 * this.dpr, s * 0.45) ? best : null;
  }

  draw() {
    const { ctx, canvas, theater } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!theater) return;
    const { s, map } = this._xf();
    const dpr = this.dpr;

    // Screen
    ctx.save();
    ctx.lineCap = 'round';
    const scr = theater.screen;
    ctx.beginPath();
    if (scr.kind === 'flat') {
      for (let i = 0; i <= 40; i++) {
        const p = scr.surface(i / 40, 0.5);
        const [x, y] = map(p.x, p.z);
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
    } else {
      const c = scr.center;
      const [cx, cy] = map(c.x, c.z);
      ctx.arc(cx, cy, scr.R * s, Math.PI * 1.05, Math.PI * 1.95);
    }
    ctx.shadowColor = 'rgba(160,190,255,0.9)';
    ctx.shadowBlur = 18 * dpr;
    ctx.strokeStyle = 'rgba(225,235,255,0.95)';
    ctx.lineWidth = 3 * dpr;
    ctx.stroke();
    ctx.restore();

    // Seats
    const r = Math.max(1.6 * dpr, s * 0.24);
    for (const seat of theater.seats) {
      const sc = this.scores.byId.get(seat.id).score;
      const [x, y] = map(seat.x, seat.z);
      ctx.fillStyle = scoreCSS(sc, this.hover && this.hover.id === seat.id ? 1 : 0.92);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Selected + view cone
    const sel = this.selected && theater.seats.find((q) => q.id === this.selected);
    if (sel) {
      const [x, y] = map(sel.x, sel.z);
      if (this.look != null) {
        const len = 46 * dpr;
        const half = 0.5;
        const g = ctx.createRadialGradient(x, y, 0, x, y, len);
        g.addColorStop(0, 'rgba(243,217,164,0.55)');
        g.addColorStop(1, 'rgba(243,217,164,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x, y);
        // yaw 0 looks toward -z (up the canvas)
        const a = -Math.PI / 2 - this.look;
        ctx.arc(x, y, len, a - half, a + half);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#fff8e8';
      ctx.shadowColor = 'rgba(243,217,164,1)';
      ctx.shadowBlur = 14 * dpr;
      ctx.beginPath();
      ctx.arc(x, y, r + 2.5 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    if (this.hover) {
      const [x, y] = map(this.hover.x, this.hover.z);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      ctx.arc(x, y, r + 3 * dpr, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
