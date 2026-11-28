import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_THEATERS, makeCustomSpec } from '../src/core/theaters.js';
import { buildTheater } from '../src/core/layout.js';
import { scoreTheater } from '../src/core/scoring.js';

const built = ALL_THEATERS.map((spec) => {
  const theater = buildTheater(spec);
  return { spec, theater, scores: scoreTheater(theater) };
});

for (const { spec, theater, scores } of built) {
  test(`${spec.name}: builds a sane hall`, () => {
    assert.ok(theater.seats.length > 120, `only ${theater.seats.length} seats`);
    assert.ok(theater.rows.length >= 6);
    const ids = new Set(theater.seats.map((s) => s.id));
    assert.equal(ids.size, theater.seats.length, 'seat ids must be unique');
    if (spec.capacity) {
      assert.ok(theater.seats.length <= spec.capacity * 1.08, `${theater.seats.length} > capacity ${spec.capacity}`);
    }
    for (const s of theater.seats) {
      assert.ok(Number.isFinite(s.x) && Number.isFinite(s.z) && Number.isFinite(s.eye.y));
      assert.ok(s.z > theater.screen.surface(0.5, 0.5).z || theater.kind === 'dome');
    }
  });

  test(`${spec.name}: scores are bounded and ranked`, () => {
    for (const r of scores.byId.values()) {
      assert.ok(r.score >= 0 && r.score <= 100, `score ${r.score}`);
      for (const v of Object.values(r.parts)) assert.ok(v >= 0 && v <= 1);
    }
    for (let i = 1; i < scores.ranked.length; i++) {
      assert.ok(scores.ranked[i - 1].score >= scores.ranked[i].score);
    }
  });

  test(`${spec.name}: best seat is centred and not in the front rows`, () => {
    const best = theater.seats.find((s) => s.id === scores.ranked[0].id);
    const row = theater.rows[best.row];
    assert.ok(Math.abs(best.x) < row.halfW * 0.4, `best seat ${best.id} too far off-centre (x=${best.x.toFixed(1)})`);
    assert.ok(best.row >= 2, `best seat ${best.id} is in row ${best.row}`);
  });

  test(`${spec.name}: front-corner seats rank below the median`, () => {
    const front = theater.seats.filter((s) => s.row === 0);
    const corner = front.reduce((a, b) => (Math.abs(b.x) > Math.abs(a.x) ? b : a));
    const median = scores.ranked[Math.floor(scores.ranked.length / 2)].score;
    assert.ok(scores.byId.get(corner.id).score < median);
  });
}

test('flat halls keep a positive sightline over the head in front (mid-house)', () => {
  for (const { theater, scores } of built.filter((b) => b.theater.kind === 'flat')) {
    const mid = theater.rows[Math.floor(theater.rows.length / 2)];
    const centre = theater.seats.filter((s) => s.row === mid.index).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
    assert.ok(scores.byId.get(centre.id).stats.cValue > 0.03, `${theater.spec.name} C=${scores.byId.get(centre.id).stats.cValue}`);
  }
});

test('dome seats sit inside the dome sphere', () => {
  for (const { theater } of built.filter((b) => b.theater.kind === 'dome')) {
    const { center: c, R } = theater.screen;
    for (const s of theater.seats) {
      assert.ok(Math.hypot(s.eye.x - c.x, s.eye.y - c.y, s.eye.z - c.z) < R, `${s.id} outside dome`);
    }
  }
});

test('larger screens deliver more immersion from the best seat', () => {
  const small = scoreTheater(buildTheater(makeCustomSpec({ cls: 'digital', screenW: 14 })));
  const big = scoreTheater(buildTheater(makeCustomSpec({ cls: 'gt', screenW: 30 })));
  assert.ok(big.ranked[0].score > small.ranked[0].score);
});

/* ---------------------------------------------------------------- worldwide directory */

import { DIRECTORY, COUNTRIES, venuesIn, getTheaterSpec as specById } from '../src/core/theaters.js';

test('directory covers the world with unique ids', () => {
  assert.ok(DIRECTORY.venues.length > 1000);
  assert.ok(COUNTRIES.length > 60);
  assert.equal(new Set(DIRECTORY.venues.map((v) => v.id)).size, DIRECTORY.venues.length);
  assert.equal(new Set(COUNTRIES.map((c) => c.name.toLowerCase())).size, COUNTRIES.length);
  assert.ok(venuesIn('USA').length > 100);
  for (const v of DIRECTORY.venues) assert.equal(specById(v.id), v);
});

test('stored best-seat scores match the current model (re-run scripts/score-venues.mjs)', () => {
  const sample = DIRECTORY.venues.filter((_, i) => i % 97 === 0);
  for (const spec of sample) {
    const t = buildTheater(spec);
    const best = scoreTheater(t).ranked[0].score;
    assert.ok(Math.abs(best - spec.best) < 0.2, `${spec.id}: stored ${spec.best}, now ${best}`);
    assert.ok(t.seats.length >= 30, spec.id);
  }
});

test('theatre rating favours big full-height screens', () => {
  const uk = venuesIn('UK').sort((a, b) => b.rating - a.rating);
  const top = uk.slice(0, 5).map((v) => v.name).join(' | ');
  assert.match(top, /BFI/);
  assert.ok(uk[0].cls === 'gt');
  assert.ok(uk.at(-1).screenW < uk[0].screenW);
});
