// Tide math. Pure functions, no DOM: used by the app, the tests and the backtest.
import { createTidePredictor } from '@neaps/tide-predictor';

export const M_TO_FT = 3.280839895;
export const HOUR = 3600e3;

/** Astronomical (tide-table) predictor for one NOAA station, in feet above MLLW. */
export function makeStation(station) {
  const predictor = createTidePredictor(station.constituents, { offset: station.mslAboveMllwM });
  return {
    id: station.id,
    name: station.name,
    levelFt(date) {
      // getWaterLevelAtTime snaps to a 10-minute grid, so interpolate between the two neighbouring grid points.
      const grid = 600e3, t0 = Math.floor(date.getTime() / grid) * grid;
      const at = (t) => predictor.getWaterLevelAtTime({ time: new Date(t) }).level * M_TO_FT;
      const f = (date.getTime() - t0) / grid;
      return f ? at(t0) * (1 - f) + at(t0 + grid) * f : at(t0);
    },
    extremes(start, end) {
      return predictor.getExtremesPrediction({ start, end })
        .map((e) => ({ time: e.time, ft: e.level * M_TO_FT, low: !e.high }));
    },
  };
}

export const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Measured offset = average (observed − predicted) over the last 25 hours.
 * 25 h covers a full tidal day, so a small timing error does not bias the result.
 * samples: [{ time: Date, observed: ft, predicted: ft }]
 */
export function measuredOffset(samples, now, windowH = 25) {
  const from = now.getTime() - windowH * HOUR;
  const used = samples.filter((s) => s.time.getTime() > from && s.time <= now
    && Number.isFinite(s.observed) && Number.isFinite(s.predicted));
  if (used.length < 3) return null;
  return { ft: mean(used.map((s) => s.observed - s.predicted)), n: used.length, until: used[used.length - 1].time };
}

/** Pair each measured high/low with the predicted high/low of the same type (within 3 h). */
export function pairExtremes(observed, predicted) {
  const pairs = [];
  for (const [t, v, type] of observed) {
    const ot = Date.parse(t);
    let best = null;
    for (const [pt, pv, ptype] of predicted) {
      const dt = Math.abs(Date.parse(pt) - ot);
      if (ptype === type && dt <= 3 * HOUR && (!best || dt < best.dt)) best = { dt, pv };
    }
    if (best) pairs.push({ time: new Date(ot), observed: v, predicted: best.pv, low: type === 'L', minutesOff: best.dt / 60000 });
  }
  return pairs;
}

/**
 * Backtest the app's one assumption: "the offset measured now still holds N hours later".
 * For every measured low, estimate it using only data that existed `leadH` hours earlier.
 */
export function backtest(pairs, leadH) {
  const table = [];
  const adjusted = [];
  for (const p of pairs.filter((x) => x.low)) {
    const asOf = new Date(p.time.getTime() - leadH * HOUR);
    const off = measuredOffset(pairs, asOf);
    if (!off) continue;
    table.push(Math.abs(p.observed - p.predicted));
    adjusted.push(Math.abs(p.observed - (p.predicted + off.ft)));
  }
  return { leadH, n: table.length, tableMae: mean(table), adjustedMae: mean(adjusted) };
}

/** A day of predictions sampled every 6 minutes, returned as a fast interpolating function. */
export function sampler(station, start, end, stepS = 360) {
  const pts = [];
  for (let t = start.getTime(); t <= end.getTime() + stepS * 1000; t += stepS * 1000) pts.push(station.levelFt(new Date(t)));
  return (date) => {
    const x = Math.min(pts.length - 1.001, Math.max(0, (date.getTime() - start.getTime()) / (stepS * 1000)));
    const i = Math.floor(x);
    return pts[i] + (pts[i + 1] - pts[i]) * (x - i);
  };
}
