// How high is the ocean running right now? Ask the three nearest gauges that actually measure it.
import { measuredOffset, HOUR } from './tide.js';
import snapshot from '../data/sf-dec-2026.json';

const GAUGES = [['9415020', 'Point Reyes'], ['9414290', 'San Francisco'], ['9413450', 'Monterey']];
const API = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';

const stamp = (d) => d.toISOString().slice(0, 16).replaceAll('-', '').replace('T', ' ');
const iso = (s) => new Date(`${s.replace(' ', 'T')}:00Z`);

async function series(station, product, now) {
  const q = new URLSearchParams({ station, product, datum: 'MLLW', units: 'english', time_zone: 'gmt', format: 'json', application: 'ebbsight',
    begin_date: stamp(new Date(now - 40 * HOUR)), end_date: stamp(now) });
  if (product === 'predictions') q.set('interval', 'h'); // measurements come every 6 minutes; we keep the full hours
  const res = await fetch(`${API}?${q}`, { signal: AbortSignal.timeout(8000) });
  const body = await res.json();
  const rows = body.data ?? body.predictions;
  if (!rows) throw new Error(body.error?.message ?? 'no data');
  return rows;
}

async function gauge([id, name], now) {
  const [obs, pred] = await Promise.all([series(id, 'water_level', now), series(id, 'predictions', now)]);
  const predicted = new Map(pred.map((r) => [r.t, parseFloat(r.v)]));
  const samples = obs.filter((r) => r.t.endsWith(':00') && predicted.has(r.t))
    .map((r) => ({ time: iso(r.t), observed: parseFloat(r.v), predicted: predicted.get(r.t) }));
  const off = measuredOffset(samples, now);
  // A gauge that has been silent for half a day says nothing about "now".
  if (!off || now - off.until > 12 * HOUR) throw new Error(`${name}: stale`);
  return { name, ft: off.ft, until: off.until };
}

export function snapshotOffset() {
  const samples = snapshot.rows.map(([t, observed, predicted]) => ({ time: new Date(t), observed: observed ?? NaN, predicted }));
  const until = samples.filter((s) => Number.isFinite(s.observed)).at(-1).time;
  const off = measuredOffset(samples, until);
  return { live: false, ft: off.ft, until, gauges: [{ name: 'San Francisco', ft: off.ft }] };
}

export async function liveOffset(now = new Date()) {
  const got = (await Promise.allSettled(GAUGES.map((g) => gauge(g, now)))).filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (!got.length) return snapshotOffset();
  const sorted = got.map((g) => g.ft).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { live: true, ft: median, until: new Date(Math.max(...got.map((g) => g.until))), gauges: got };
}
