// Builds src/data/imax-venues.json from a saved copy of the LF Examiner
// theatre directory (https://lfexaminer.com/theaters/).
//   curl -sL https://lfexaminer.com/theaters/ -o lfe.html
//   node scripts/import-venues.mjs lfe.html
import fs from 'node:fs';

const [, , input, output = 'src/data/imax-venues.json'] = process.argv;
if (!input) {
  console.error('usage: node scripts/import-venues.mjs <lfexaminer.html> [out.json]');
  process.exit(1);
}

const decode = (s) =>
  s.replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&#8217;|&rsquo;/g, '’')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#[0-9]+;/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const UPPER = new Set(['USA', 'UK', 'UAE']);
const country = (c) =>
  UPPER.has(c.toUpperCase()) ? c.toUpperCase()
    : c.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase()).replace('Trinidad', 'Trinidad & Tobago');

const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const html = fs.readFileSync(input, 'utf8');
const venues = [];
const used = new Set();

for (const row of html.split(/<tr[^>]*>/).slice(1)) {
  const c = [...row.matchAll(/<td class="column-(\d+)"[^>]*>([\s\S]*?)<\/td>/g)].map((m) => decode(m[2]));
  if (c.length < 14) continue;
  const [, ctry, city, state, org, proj, , fmt, , flatDome, seats, size, opened, type] = c;
  if (proj !== 'IMAX' || !org) continue;

  const dome = flatDome.startsWith('D');
  // Sizes read "H x W ft./ H x W m." for flat screens and "D ft./ D m." for domes.
  const metric = size.split('/')[1] || '';
  const nums = (metric.match(/[0-9.]+/g) || []).map(Number).filter((n) => n > 0);

  const v = { n: org, c: country(ctry), t: [city, state].filter(Boolean).join(', ') };
  if (dome) {
    v.k = 'dome';
    if (nums[0] >= 10 && nums[0] <= 40) v.d = nums[0];
  } else {
    const [h, w] = nums;
    const film = /^(15|10|8)70/.test(fmt);
    const laser = /DL/.test(fmt);
    if (w >= 6 && w <= 45 && h >= 4 && h <= 35) {
      v.w = w;
      v.h = h;
    }
    const tall = v.w ? v.w / v.h < 1.62 : film;
    v.k = tall ? 'gt' : laser ? 'laser' : 'digital';
    if (film) v.f = 1;
    if (laser) v.l = 1;
  }
  const s = parseInt(seats, 10);
  if (s >= 40 && s <= 1500) v.s = s;
  const y = parseInt(opened, 10);
  if (y > 1900) v.y = y;
  if (type === 'N' || type === 'C') v.m = 1; // museum / science centre

  let id = slug(`${v.n}-${city}`);
  for (let i = 2; used.has(id); i++) id = slug(`${v.n}-${city}-${i}`);
  used.add(id);
  v.i = id;
  venues.push(v);
}

venues.sort((a, b) => a.c.localeCompare(b.c) || a.t.localeCompare(b.t) || a.n.localeCompare(b.n));
fs.mkdirSync(output.replace(/[^/\\]+$/, ''), { recursive: true });
fs.writeFileSync(output, JSON.stringify({ source: 'lfexaminer.com/theaters', fetched: new Date().toISOString().slice(0, 10), venues }));
const countries = new Set(venues.map((v) => v.c));
console.log(`${venues.length} IMAX venues in ${countries.size} countries -> ${output}`);
console.log('without size:', venues.filter((v) => !(v.w || v.d)).length);
