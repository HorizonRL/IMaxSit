// Stores each venue's best-seat score and share of great (80+) seats in src/data/imax-venues.json so the
// picker can rank theatres instantly. Re-run after changing the scoring model.
import fs from 'node:fs';
import { DIRECTORY } from '../src/core/theaters.js';
import { buildTheater } from '../src/core/layout.js';
import { scoreTheater } from '../src/core/scoring.js';

const file = new URL('../src/data/imax-venues.json', import.meta.url);
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const stats = new Map(
  DIRECTORY.venues.map((spec) => {
    const { ranked } = scoreTheater(buildTheater(spec));
    const great = ranked.filter((r) => r.score >= 80).length / ranked.length;
    return [spec.id, { b: Math.round(ranked[0].score * 10) / 10, g: Math.round(great * 100) }];
  }),
);
for (const v of data.venues) Object.assign(v, stats.get(v.i));
fs.writeFileSync(file, JSON.stringify(data));
console.log(`scored ${data.venues.length} venues`);
