import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const J = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
// The app imports without file extensions the way esbuild allows, so bundle the pure modules for Node.
const out = await build({ stdin: { contents: "export * from './src/tide.js'; export * from './src/plan.js'; export * from './src/species.js';", resolveDir: new URL('..', import.meta.url).pathname }, bundle: true, format: 'esm', write: false, platform: 'node' });
const lib = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
const stations = J('stations.json');
const ref = J('noaa-nov-2026.json');
const sf = lib.makeStation(stations.sanFrancisco);
const pp = lib.makeStation(stations.pillarPoint);

test('offline engine stays within 0.1 ft and 8 min of every NOAA high/low for November', () => {
  const mine = sf.extremes(new Date('2026-10-31T00:00Z'), new Date('2026-12-02T00:00Z'));
  for (const [t, v, type] of ref.sfPredicted) {
    const same = mine.filter((e) => e.low === (type === 'L'));
    const m = same.reduce((a, b) => (Math.abs(b.time - Date.parse(t)) < Math.abs(a.time - Date.parse(t)) ? b : a));
    assert.ok(Math.abs(m.ft - v) < 0.1, `${t} height ${m.ft} vs ${v}`);
    assert.ok(Math.abs(m.time - Date.parse(t)) < 8 * 60e3, `${t} time`);
  }
});

test('measured offset ignores gaps and old data', () => {
  const now = new Date('2026-12-10T00:00Z');
  const at = (h) => new Date(now - h * 3600e3);
  const samples = [{ time: at(40), observed: 9, predicted: 0 }, { time: at(3), observed: 2, predicted: 1 }, { time: at(2), observed: NaN, predicted: 1 }, { time: at(1), observed: 3, predicted: 2.5 }, { time: at(0), observed: 1, predicted: 0.4 }];
  const off = lib.measuredOffset(samples, now);
  assert.equal(off.n, 3);
  assert.ok(Math.abs(off.ft - 0.7) < 1e-9);
  assert.equal(lib.measuredOffset(samples.slice(0, 2), now), null);
});

test('backtest never looks at the future', () => {
  const pairs = lib.pairExtremes(ref.sfObserved, ref.sfPredicted);
  const cut = new Date('2026-11-15T00:00Z');
  const tampered = pairs.map((p) => (p.time > cut ? { ...p, observed: p.observed + 100 } : p));
  assert.deepEqual(lib.measuredOffset(tampered, cut), lib.measuredOffset(pairs, cut));
  assert.ok(lib.backtest(pairs, 24).adjustedMae < lib.backtest(pairs, 24).tableMae / 4);
});

test('Pacific time conversion survives both daylight-saving switches', () => {
  assert.equal(lib.pacific('2026-12-22', 15 * 60 + 34).toISOString(), '2026-12-22T23:34:00.000Z');
  assert.equal(lib.pacific('2026-07-01', 12 * 60).toISOString(), '2026-07-01T19:00:00.000Z');
  assert.equal(lib.parts(lib.pacific('2027-03-14', 12 * 60)).h, 12);
  assert.equal(lib.parts(lib.pacific('2026-11-01', 12 * 60)).h, 12);
  assert.equal(lib.addDays('2026-12-31', 1), '2027-01-01');
});

test('a higher ocean can only shrink the visit window', () => {
  let key = '2026-12-10';
  for (let i = 0; i < 45; i++, key = lib.addDays(key, 1)) {
    const f = lib.sampler(pp, lib.pacific(key, 0), lib.pacific(key, 1440));
    const [a, b] = [0, 1.2].map((o) => lib.dayPlan(key, (d) => f(d) + o, 12).window?.minutes ?? 0);
    assert.ok(b <= a, key);
  }
});

test('every visit window is daylight, under 1 ft, and leaves time to walk out', () => {
  const f = lib.sampler(pp, lib.pacific('2026-12-22', 0), lib.pacific('2026-12-22', 1440));
  const p = lib.dayPlan('2026-12-22', f, 15);
  assert.ok(p.window);
  assert.ok(p.window.leaveLot >= p.open);
  assert.ok(p.set - p.window.end >= 15 * 60e3);
  for (let t = +p.window.start; t <= +p.window.end; t += 6 * 60e3) assert.ok(f(new Date(t)) <= lib.REEF_LIMIT_FT);
});

test('sampler matches the exact predictor', () => {
  const start = lib.pacific('2026-12-22', 0);
  const f = lib.sampler(pp, start, lib.pacific('2026-12-22', 1440));
  for (let m = 7; m < 1440; m += 97) { const d = new Date(+start + m * 60e3); assert.ok(Math.abs(f(d) - pp.levelFt(d)) < 0.01); }
});

test('species list is monotonic: lower water never hides an animal', () => {
  let prev = 0;
  for (let l = 7; l >= -2; l -= 0.25) { const n = lib.uncovered(l).length; assert.ok(n >= prev); prev = n; }
  assert.equal(prev, lib.SPECIES.length);
});
