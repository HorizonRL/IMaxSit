import venueData from '../data/imax-venues.json' with { type: 'json' };

// Theater catalogue. Dimensions for named venues are approximate, based on
// publicly reported figures, and the seating layouts are modelled — not
// official seating charts.

export const FORMATS = [
  {
    id: 'gt-70',
    group: 'format',
    name: 'IMAX GT · 70mm Film',
    location: 'Flagship film houses',
    cls: 'gt',
    screenW: 26,
    aspect: 1.43,
    blurb: '15/70 film on a towering 1.43:1 canvas. Steep stadium rake, every seat close.',
  },
  {
    id: 'gt-laser',
    group: 'format',
    name: 'IMAX with Laser · GT',
    location: 'Dual 4K laser, full height',
    cls: 'gt',
    screenW: 28,
    aspect: 1.43,
    blurb: 'Dual 4K laser and 12-channel sound on the full 1.43:1 frame.',
  },
  {
    id: 'laser',
    group: 'format',
    name: 'IMAX with Laser',
    location: 'Commercial large-format',
    cls: 'laser',
    screenW: 22,
    aspect: 1.9,
    blurb: 'Single-laser 1.90:1 expanded-ratio houses in flagship multiplexes.',
  },
  {
    id: 'digital',
    group: 'format',
    name: 'IMAX Digital',
    location: 'Multiplex conversion',
    cls: 'digital',
    screenW: 17,
    aspect: 1.9,
    blurb: 'Dual 2K xenon in a retrofitted multiplex auditorium. Smaller, deeper hall.',
  },
  {
    id: 'dome',
    group: 'format',
    name: 'IMAX Dome',
    location: 'Science centres & planetaria',
    cls: 'dome',
    domeD: 24,
    blurb: 'A tilted hemisphere that wraps past your peripheral vision.',
  },
];

export const VENUES = [
  {
    id: 'lincoln-square',
    group: 'venue',
    name: 'AMC Lincoln Square',
    location: 'New York · USA',
    cls: 'gt',
    screenW: 30,
    screenH: 23,
    capacity: 600,
    blurb: 'Manhattan’s full-height laser house — one of the largest in North America.',
  },
  {
    id: 'melbourne',
    group: 'venue',
    name: 'IMAX Melbourne Museum',
    location: 'Melbourne · Australia',
    cls: 'gt',
    screenW: 32,
    screenH: 23,
    capacity: 460,
    blurb: 'One of the largest cinema screens on Earth, with an exceptionally steep rake.',
  },
  {
    id: 'yongsan',
    group: 'venue',
    name: 'CGV Yongsan IMAX',
    location: 'Seoul · South Korea',
    cls: 'gt',
    screenW: 31,
    screenH: 22.4,
    capacity: 620,
    blurb: 'Seoul’s laser GT house, famous for selling out its centre block in minutes.',
  },
  {
    id: 'bfi',
    group: 'venue',
    name: 'BFI IMAX',
    location: 'London · UK',
    cls: 'gt',
    screenW: 26,
    screenH: 20,
    capacity: 480,
    blurb: 'The glass drum at Waterloo — a full 1.43:1 film and laser house.',
  },
  {
    id: 'tcl',
    group: 'venue',
    name: 'TCL Chinese Theatre',
    location: 'Los Angeles · USA',
    cls: 'laser',
    screenW: 28.7,
    screenH: 14.3,
    capacity: 930,
    fan: 0.2,
    blurb: 'The Hollywood palace converted to IMAX — very wide, very large room.',
  },
  {
    id: 'fleet',
    group: 'venue',
    name: 'Fleet Science Center Dome',
    location: 'San Diego · USA',
    cls: 'dome',
    domeD: 23,
    capacity: 300,
    blurb: 'A classic tilted dome. The first of its kind opened here in 1973.',
  },
];

export const ALL_THEATERS = [...FORMATS, ...VENUES];

/* ---------------------------------------------------------------- worldwide directory */

// Every IMAX screen in the LF Examiner directory (see scripts/import-venues.mjs).
// Where a size is missing we fall back to a typical screen for that format.
const TYPICAL = { gt: [22, 16], laser: [20, 10.5], digital: [18, 9.5], dome: 23 };
const KIND_LABEL = { gt: 'IMAX 1.43', laser: 'IMAX Laser', digital: 'IMAX Digital', dome: 'IMAX Dome' };

export const DIRECTORY = {
  source: venueData.source,
  fetched: venueData.fetched,
  venues: venueData.venues.map((v) => ({
    id: v.i,
    group: 'imax',
    name: v.n,
    city: v.t,
    country: v.c,
    location: `${v.t} · ${v.c}`,
    cls: v.k,
    kind: KIND_LABEL[v.k],
    screenW: v.k === 'dome' ? undefined : v.w || TYPICAL[v.k][0],
    screenH: v.k === 'dome' ? undefined : v.h || TYPICAL[v.k][1],
    domeD: v.k === 'dome' ? v.d || TYPICAL.dome : undefined,
    capacity: v.s,
    opened: v.y,
    estimated: v.k === 'dome' ? !v.d : !v.w,
    best: v.b,
    greatShare: v.g,
  })),
};
for (const v of DIRECTORY.venues) v.rating = venueRating(v);

/**
 * Whole-theatre rating (0-100) for comparing venues: the best seat's geometry,
 * how many seats are great, and the physical scale of the image (seat scores
 * are angular, so a small screen viewed close can look as "ideal" as a giant one).
 */
export function venueRating({ cls, screenW, screenH, domeD, best = 0, greatShare = 0 }) {
  const area = cls === 'dome' ? Math.PI * (domeD / 2) ** 2 : screenW * screenH;
  const scale = Math.min(1, Math.max(0, Math.log(area / 90) / Math.log(650 / 90)));
  return Math.round(0.3 * best + 0.2 * greatShare + 50 * scale);
}

export const COUNTRIES = (() => {
  const m = new Map();
  for (const v of DIRECTORY.venues) m.set(v.country, (m.get(v.country) || 0) + 1);
  return [...m].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
})();

export function venuesIn(country) {
  return DIRECTORY.venues.filter((v) => v.country === country);
}

const BY_ID = new Map([...ALL_THEATERS, ...DIRECTORY.venues].map((t) => [t.id, t]));

export function getTheaterSpec(id) {
  return BY_ID.get(id) || null;
}

export function makeCustomSpec({ cls = 'gt', screenW = 24 } = {}) {
  const aspect = cls === 'gt' ? 1.43 : 1.9;
  return {
    id: 'custom',
    group: 'custom',
    name: 'Custom theatre',
    location: 'Your own configuration',
    cls,
    screenW,
    aspect,
    domeD: cls === 'dome' ? screenW : undefined,
    blurb: 'A theatre generated from your parameters.',
  };
}
