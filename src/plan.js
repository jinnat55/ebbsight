// Turns a calendar day into a visit: when the reef is open, when to leave, when to turn back.
import * as SunCalc from 'suncalc';

export const SITE = { name: 'Fitzgerald Marine Reserve', lat: 37.5238, lon: -122.5170, tz: 'America/Los_Angeles' };
export const REEF_LIMIT_FT = 1.0; // the reserve's guidance: explore on tides of 1.0 ft or lower
export const GATE_HOUR = 8;       // county: the reserve opens at 8:00 every day

const fmt = new Intl.DateTimeFormat('en-US', { timeZone: SITE.tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
export function parts(date) {
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, key: `${p.year}-${p.month}-${p.day}` };
}
/** Pacific wall-clock time -> Date (handles the daylight-saving switch). */
export function pacific(key, minutes = 0) {
  const [y, m, d] = key.split('-').map(Number);
  const wanted = Date.UTC(y, m - 1, d, 0, minutes);
  let t = wanted + 8 * 3600e3;
  for (let i = 0; i < 2; i++) {
    const p = parts(new Date(t));
    t += wanted - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  }
  return new Date(t);
}
export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export const clock = (date) => new Intl.DateTimeFormat('en-US', { timeZone: SITE.tz, hour: 'numeric', minute: '2-digit' }).format(date);
export const dayLabel = (key, opts = { weekday: 'short', month: 'short', day: 'numeric' }) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...opts }).format(new Date(`${key}T12:00:00Z`));

export function sun(key) {
  const t = SunCalc.getTimes(pacific(key, 12 * 60), SITE.lat, SITE.lon);
  return { rise: t.sunrise, set: t.sunset };
}

/**
 * level(date) must already include the offset.
 * walkMin: minutes from the parking lot to the reef (the ramp is closed, so the way in is longer).
 */
export function dayPlan(key, level, walkMin = 12) {
  const { rise, set } = sun(key);
  const open = new Date(Math.max(rise.getTime(), pacific(key, GATE_HOUR * 60).getTime()));
  // You must be back up the stairs by sunset, so the reef part ends one walk earlier.
  const first = open.getTime() + walkMin * 60e3;
  const last = set.getTime() - walkMin * 60e3;
  let best = null, run = null, low = null;
  const step = 2 * 60e3;
  for (let t = first; t <= last; t += step) {
    const ft = level(new Date(t));
    if (!low || ft < low.ft) low = { time: new Date(t), ft };
    if (ft <= REEF_LIMIT_FT) {
      run ??= { start: t, end: t };
      run.end = t;
      if (!best || run.end - run.start > best.end - best.start) best = run;
    } else run = null;
  }
  const window = best && best.end - best.start >= 10 * 60e3 ? {
    start: new Date(best.start),
    end: new Date(best.end),
    minutes: Math.round((best.end - best.start) / 60e3),
    leaveLot: new Date(best.start - walkMin * 60e3),
    limitedBy: best.end + step > last ? 'daylight' : 'tide',
  } : null;
  return { key, rise, set, open, low, window };
}
