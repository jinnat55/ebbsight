// Reproduces every number in docs/TESTING.md:  node scripts/validate.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { makeStation, pairExtremes, backtest, mean, HOUR } from '../src/tide.js';
const J = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const stations = J('stations.json');
const ref = J('noaa-nov-2026.json');
const sf = makeStation(stations.sanFrancisco);
const out = {};

// 1) Our offline predictions vs NOAA's own published high/low predictions (San Francisco, Nov 2026)
const mine = sf.extremes(new Date('2026-10-31T00:00Z'), new Date('2026-12-02T00:00Z'));
const dh = [], dm = [];
for (const [t, v, type] of ref.sfPredicted) {
  const m = mine.filter((e) => e.low === (type === 'L'))
    .reduce((a, b) => (Math.abs(b.time - Date.parse(t)) < Math.abs(a.time - Date.parse(t)) ? b : a));
  dh.push(Math.abs(m.ft - v)); dm.push(Math.abs(m.time - Date.parse(t)) / 60000);
}
out.engine = { n: dh.length, meanFt: mean(dh), maxFt: Math.max(...dh), meanMin: mean(dm), maxMin: Math.max(...dm) };

// 2) Pillar Point: independent published lows (local time PST) quoted by two third-party pages
const pp = makeStation(stations.pillarPoint);
const published = [['11-22 15:01', -0.699], ['11-23 15:45', -1.276], ['11-24 16:31', -1.638], ['12-21 14:47', -1.040], ['12-22 15:34', -1.562], ['12-23 16:22', -1.855], ['01-19 14:33', -1.043], ['01-20 15:21', -1.456], ['01-21 16:07', -1.634], ['01-22 16:51', -1.559]];
const ph = [], pm = [];
for (const [s, v] of published) {
  const [d, hm] = s.split(' ');
  const year = d.startsWith('01') ? 2027 : 2026;
  const t = Date.parse(`${year}-${d}T${hm}:00-08:00`);
  const m = pp.extremes(new Date(t - 5 * HOUR), new Date(t + 5 * HOUR)).find((e) => e.low);
  ph.push(Math.abs(m.ft - v)); pm.push(Math.abs(m.time - t) / 60000);
}
out.pillarPoint = { n: ph.length, meanFt: mean(ph), maxFt: Math.max(...ph), meanMin: mean(pm), maxMin: Math.max(...pm) };

// 3) How far the real ocean sat from the table, Nov 2026
const pairs = pairExtremes(ref.sfObserved, ref.sfPredicted);
const res = pairs.map((p) => p.observed - p.predicted);
const lows = pairs.filter((p) => p.low);
out.november = { n: res.length, meanFt: mean(res), minFt: Math.min(...res), maxFt: Math.max(...res), nLows: lows.length,
  lowsAboveTable: lows.filter((p) => p.observed > p.predicted).length,
  minusLowsOnPaper: lows.filter((p) => p.predicted < 0).length,
  minusLowsInReality: lows.filter((p) => p.predicted < 0 && p.observed < 0).length };

// 4) Neighbouring gauge: does the offset travel along the coast?
const prStation = makeStation(stations.pointReyes);
const prPred = prStation.extremes(new Date('2026-11-15T00:00Z'), new Date('2026-12-02T00:00Z'))
  .map((e) => [e.time.toISOString(), e.ft, e.low ? 'L' : 'H']);
const prPairs = pairExtremes(ref.pointReyesObserved, prPred);
const sfLate = pairs.filter((p) => p.time >= new Date('2026-11-16T00:00Z'));
out.pointReyes = { n: prPairs.length, meanFt: mean(prPairs.map((p) => p.observed - p.predicted)), sfSameDaysFt: mean(sfLate.map((p) => p.observed - p.predicted)) };

// 5) Backtest of the offset assumption
out.backtest = [24, 72, 168].map((h) => backtest(pairs, h));

writeFileSync(new URL('../data/validation.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
