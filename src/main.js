import '@fontsource-variable/inter';
import './styles.css';
import { FORMATS, COUNTRIES, DIRECTORY, venuesIn, getTheaterSpec } from './core/theaters.js';
import { buildTheater } from './core/layout.js';
import { scoreTheater } from './core/scoring.js';
import { TheaterView } from './three/scene.js';
import { SeatMap } from './ui/seatmap.js';

const $ = (id) => document.getElementById(id);
const state = { spec: null, theater: null, scores: null, seat: null };

/* ---------------------------------------------------------------- views */

const view = new TheaterView($('stage'), { onSeatPick: (id) => selectSeat(id) });
view.onSeatHover = (seat, e) => showTip(seat, e);
let lastLook = 0;
view.onLook = (look) => {
  const now = performance.now();
  if (now - lastLook > 60) {
    lastLook = now;
    map.setLook(look.yaw);
  }
};

const map = new SeatMap($('seatMap'), {
  onPick: (id) => selectSeat(id),
  onHover: (seat, e) => showTip(seat, e),
});

/* ---------------------------------------------------------------- mode switch */

const seg = $('modeSeg');
const thumb = seg.querySelector('.seg-thumb');
const segButtons = [...seg.querySelectorAll('button')];
function placeThumb() {
  const a = seg.querySelector('button.active');
  thumb.style.width = `${a.offsetWidth}px`;
  thumb.style.transform = `translateX(${a.offsetLeft - segButtons[0].offsetLeft}px)`;
}
segButtons.forEach((b) =>
  b.addEventListener('click', () => {
    segButtons.forEach((x) => x.classList.toggle('active', x === b));
    placeThumb();
    document.body.classList.toggle('overview', b.dataset.mode === 'overview');
    view.setMode(b.dataset.mode);
    if (b.dataset.mode === 'overview') map.setLook(null);
  }),
);
new ResizeObserver(placeThumb).observe(seg);

/* ---------------------------------------------------------------- theatre picker */

const sheet = $('sheet');
const sheetBody = $('sheetBody');
const search = $('sheetSearch');
const picker = $('pickerBtn');
let sheetCountry = null;

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ESC[c]);
const fmtSize = (s) => (s.cls === 'dome' ? `${s.domeD} m dome` : `${+s.screenW.toFixed(1)} × ${+s.screenH.toFixed(1)} m`);
const isActive = (id) => (state.spec && state.spec.id === id ? ' active' : '');

const theatreRow = (v, sub) =>
  `<button class="item${isActive(v.id)}" data-id="${v.id}"><span class="txt"><span class="n">${esc(v.name)}</span><span class="m">${esc(sub)}</span></span><span class="pill" title="Theatre rating">${v.rating}</span></button>`;
const countryRow = (c) =>
  `<button class="item" data-country="${esc(c.name)}"><span class="txt"><span class="n">${esc(c.name)}</span></span><span class="m">${c.count}</span></button>`;
const formatRow = (f) =>
  `<button class="item${isActive(f.id)}" data-id="${f.id}"><span class="txt"><span class="n">${f.name}</span></span><span class="m">${f.cls === 'dome' ? f.domeD : f.screenW} m</span></button>`;
const BACK_ICON = '<svg viewBox="0 0 12 12" width="10" height="10"><path d="M7.5 2.5 4 6l3.5 3.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const CREDIT =
  `<p class="src">Theatre list from <a href="https://${DIRECTORY.source}/" target="_blank" rel="noopener">LF Examiner</a>. ` +
  'Seat layouts and scores are modelled from screen size and capacity, not official seating charts. ' +
  'Not affiliated with or endorsed by IMAX Corporation. IMAX® is a trademark of IMAX Corporation.</p>';

function renderSheet() {
  const q = search.value.trim().toLowerCase();
  let html = '';
  if (q) {
    const countries = COUNTRIES.filter((c) => c.name.toLowerCase().includes(q));
    const hits = DIRECTORY.venues
      .filter((v) => `${v.name} ${v.city} ${v.country}`.toLowerCase().includes(q))
      .sort((a, b) => b.rating - a.rating)
      .slice(0, 60);
    if (countries.length) html += '<h6>Countries</h6>' + countries.map(countryRow).join('');
    if (hits.length) html += '<h6>Theatres</h6>' + hits.map((v) => theatreRow(v, `${v.city} · ${v.country}`)).join('');
    if (!html) html = '<p class="empty">No IMAX theatre matches.</p>';
  } else if (sheetCountry) {
    const list = venuesIn(sheetCountry).sort((a, b) => b.rating - a.rating);
    html = `<button class="back" data-back>${BACK_ICON}${esc(sheetCountry)}<span>${list.length} IMAX · ranked</span></button>` +
      list.map((v) => theatreRow(v, `${v.city} · ${fmtSize(v)}`)).join('');
  } else {
    html = '<h6>Countries</h6>' + COUNTRIES.map(countryRow).join('') +
      '<h6>Generic formats</h6>' + FORMATS.map(formatRow).join('');
  }
  sheetBody.innerHTML = html + CREDIT;
  sheetBody.scrollTop = 0;
}

sheetBody.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  e.stopPropagation();
  if (b.dataset.back != null) {
    sheetCountry = null;
    renderSheet();
  } else if (b.dataset.country) {
    sheetCountry = b.dataset.country;
    search.value = '';
    renderSheet();
  } else {
    toggleSheet(false);
    loadTheater(getTheaterSpec(b.dataset.id));
  }
});
search.addEventListener('input', renderSheet);
search.addEventListener('click', (e) => e.stopPropagation());
search.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') toggleSheet(false);
  if (e.key === 'Enter') sheetBody.querySelector('button.item')?.click();
});

function toggleSheet(open = !sheet.classList.contains('open')) {
  if (open && !sheet.classList.contains('open')) {
    sheetCountry = state.spec?.country || null;
    search.value = '';
    renderSheet();
    if (matchMedia('(pointer: fine)').matches) setTimeout(() => search.focus(), 50);
  }
  sheet.classList.toggle('open', open);
  picker.classList.toggle('open', open);
}
picker.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleSheet();
});

document.addEventListener('click', (e) => {
  if (!sheet.contains(e.target)) toggleSheet(false);
});

const aud = $('audienceBtn');
aud.addEventListener('click', () => {
  const on = aud.classList.toggle('on');
  aud.title = on ? 'Hide audience' : 'Show audience';
  view.setAudience(on);
});

$('bestBtn').addEventListener('click', () => selectSeat(state.scores.ranked[0].id));

/* ---------------------------------------------------------------- load + select */

function loadTheater(spec, seatId) {
  state.spec = spec;
  state.theater = buildTheater(spec);
  state.scores = scoreTheater(state.theater);
  view.load(state.theater, state.scores);
  map.set(state.theater, state.scores);
  $('theaterName').textContent = spec.name;
  $('theaterPlace').textContent = spec.group === 'imax' ? spec.city : '';

  const seat = (seatId && state.theater.seats.find((s) => s.id === seatId)) ||
    state.theater.seats.find((s) => s.id === state.scores.ranked[0].id);
  if (document.body.classList.contains('overview')) view.setMode('overview');
  selectSeat(seat.id, { animate: false });
}

function selectSeat(id, { animate = true } = {}) {
  const seat = state.theater.seats.find((s) => s.id === id);
  if (!seat) return;
  state.seat = seat;
  view.selectSeat(seat, { animate });
  map.setSelected(seat.id);

  const r = state.scores.byId.get(seat.id);
  $('seatTitle').textContent = `Row ${seat.rowLabel}, Seat ${seat.num}`;
  $('seatSub').innerHTML = `<b>${r.tier.name}</b> · #${r.rank} of ${state.theater.seats.length}`;
  $('scoreNum').textContent = Math.round(r.score);
  $('ringFg').style.strokeDashoffset = `${175.9 * (1 - r.score / 100)}`;
  history.replaceState(null, '', `#${state.spec.id}/${seat.id}`);
}

/* ---------------------------------------------------------------- tooltip + hint */

function showTip(seat, e) {
  const tip = $('tooltip');
  if (!seat || !e) {
    tip.classList.remove('show');
    return;
  }
  const r = state.scores.byId.get(seat.id);
  tip.innerHTML = `Row ${seat.rowLabel}, Seat ${seat.num}<span>${Math.round(r.score)}</span>`;
  tip.style.left = `${Math.min(window.innerWidth - 150, e.clientX + 14)}px`;
  tip.style.top = `${e.clientY + 14}px`;
  tip.classList.add('show');
}

$('stage').addEventListener('pointerdown', () => setTimeout(() => $('hint').classList.add('hide'), 2000), { once: true });

/* ---------------------------------------------------------------- start */

const [hId, hSeat] = location.hash.slice(1).split('/');
loadTheater(getTheaterSpec(hId) || getTheaterSpec('gt-laser'), hSeat);
window.addEventListener('hashchange', () => {
  const [id, seat] = location.hash.slice(1).split('/');
  const spec = getTheaterSpec(id);
  if (spec && spec !== state.spec) loadTheater(spec, seat);
  else if (spec && seat && seat !== state.seat?.id) selectSeat(seat);
});
requestAnimationFrame(placeThumb);

window.__sightline = { state, view };
