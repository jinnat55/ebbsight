import stations from '../data/stations.json';
import november from '../data/noaa-nov-2026.json';
import validation from '../data/validation.json';
import { makeStation, sampler, pairExtremes } from './tide.js';
import { SPECIES, uncovered } from './species.js';
import { SITE, REEF_LIMIT_FT, parts, pacific, addDays, clock, dayLabel, dayPlan, sun } from './plan.js';
import { liveOffset, snapshotOffset } from './live.js';
import { createReef } from './scene.js';

const $ = (s) => document.querySelector(s);
const station = makeStation(stations.pillarPoint);
const demo = new URLSearchParams(location.search).has('record'); // frame-stepped rendering for the video
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const params = new URLSearchParams(location.hash.slice(1));
const today = parts(new Date()).key;
// Only real dates inside the 60-day strip; only real times of day.
const validDay = (k) => /^\d{4}-\d{2}-\d{2}$/.test(k ?? '') && !Number.isNaN(Date.parse(k)) && addDays(k, 0) === k && k >= today && k <= addDays(today, 59);
const urlMinute = () => { const t = Number(params.get('t')); return params.has('t') && t >= 0 && t < 1439 ? Math.round(t / 2) * 2 : null; };
const state = {
  first: today,
  day: validDay(params.get('d')) ? params.get('d') : today,
  minute: urlMinute(),
  mode: params.get('o') === 'table' ? 'table' : 'ocean',
  walk: 12,
  offset: snapshotOffset().ft,
  measured: snapshotOffset(),
  manual: false,
  playing: false,
};

// ---------- data per day (cached) ----------
const cache = new Map();
function tableLevel(key) {
  if (!cache.has(key)) cache.set(key, sampler(station, pacific(key, 0), pacific(key, 24 * 60)));
  return cache.get(key);
}
const offsetFor = (mode) => (mode === 'ocean' ? state.offset : 0);
const levelFn = (key, mode) => { const f = tableLevel(key), o = offsetFor(mode); return (d) => f(d) + o; };
const plan = (key, mode) => dayPlan(key, levelFn(key, mode), state.walk);
const ft = (v) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)} ft`;
const gap = (v) => `${Math.abs(v).toFixed(1)} ft ${v < 0 ? 'lower' : 'higher'}`;
const span = (min) => (min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} m` : `${min} min`);
const now = () => pacific(state.day, state.minute);

// ---------- 3D ----------
let reef = null;
try { reef = createReef($('#reef')); } catch (e) { console.warn(e); document.body.classList.add('no-webgl'); }

function resize() {
  if (!reef) return;
  const box = $('#stage').getBoundingClientRect();
  reef.resize(box.width, box.height, demo ? 1 : Math.min(devicePixelRatio, 2));
}

const labelEls = new Map();
for (const sp of SPECIES) {
  const b = document.createElement('button');
  b.className = 'tag'; b.type = 'button'; b.textContent = sp.name;
  b.addEventListener('click', () => card(sp));
  $('#tags').append(b); labelEls.set(sp.key, b);
}
function placeLabels(level) {
  if (!reef) return;
  const box = $('#stage').getBoundingClientRect();
  const narrow = box.width < 700;
  const placed = ['.readout', '.tally'].map((s) => { // keep labels out from under the two boxes
    const r = $(s).getBoundingClientRect();
    return { x: r.x - box.x + r.width / 2, y: r.y - box.y + r.height / 2, w: r.width, h: r.height };
  });
  for (const a of reef.anchors().sort((p, q) => p.sp.ft - q.sp.ft)) {
    const el = labelEls.get(a.sp.key);
    const dry = a.sp.ft > level;
    const lost = !dry && state.mode === 'ocean' && a.sp.ft > level - state.offset; // the table promised it
    const show = a.front && (dry ? !['periwinkle', 'limpet', 'barnacle'].includes(a.sp.key) || !narrow : lost);
    if (!show) { el.hidden = true; continue; }
    el.hidden = false;
    el.classList.toggle('lost', lost);
    el.textContent = lost ? `${a.sp.name}: under water` : a.sp.name;
    const w = el.offsetWidth, h = el.offsetHeight;
    const x = Math.min(box.width - w / 2 - 6, Math.max(w / 2 + 6, a.x));
    const top = narrow ? 112 : 100, bottom = box.height - h - 8;
    const free = (cy) => !placed.some((p) => Math.abs(p.x - x) < (p.w + w) / 2 + 4 && Math.abs(p.y - cy) < ((p.h ?? h) + h) / 2 + 3);
    let y = Math.min(bottom, Math.max(top, a.y));
    for (let k = 1; k < 24 && !free(y); k++) { const c = a.y + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * (h + 3); if (c >= top && c <= bottom) y = c; }
    if (!free(y)) { el.hidden = true; continue; }
    placed.push({ x, y, w });
    el.style.transform = `translate(${Math.round(x - w / 2)}px, ${Math.round(y - h / 2)}px)`;
  }
}

let opener = null;
function card(sp) {
  if ($('#card').hidden) opener = document.activeElement;
  const level = levelFn(state.day, state.mode)(now());
  const p = plan(state.day, state.mode);
  let minutes = 0;
  if (p.window) { const f = levelFn(state.day, state.mode); for (let t = p.window.start.getTime(); t < p.window.end.getTime(); t += 120e3) if (f(new Date(t)) < sp.ft) minutes += 2; }
  $('#card-zone').textContent = `${sp.zone} tide zone · shows when water is below ${ft(sp.ft)}`;
  $('#card-name').textContent = sp.name;
  $('#card-latin').textContent = sp.latin;
  $('#card-fact').textContent = sp.fact;
  $('#card-now').textContent = sp.ft > level ? 'Out of the water at this time.' : 'Under water at this time.';
  $('#card-visit').textContent = p.window ? `Uncovered for ${span(minutes)} of this day’s visit window.` : 'No daylight visit window on this day.';
  $('#card').hidden = false;
  $('#card-close').focus();
}

// ---------- chart ----------
const CW = 1000, CH = 150;
function chart() {
  const f = tableLevel(state.day), { rise, set } = sun(state.day);
  const t0 = pacific(state.day, 0).getTime();
  const x = (min) => (min / 1440) * CW, y = (v) => CH - 12 - ((v + 2.5) / 11) * (CH - 22);
  const line = (o) => Array.from({ length: 145 }, (_, i) => `${i ? 'L' : 'M'}${x(i * 10).toFixed(1)} ${y(f(new Date(t0 + i * 600e3)) + o).toFixed(1)}`).join('');
  const p = plan(state.day, state.mode);
  const min = (d) => (d.getTime() - t0) / 60e3;
  $('#chart').innerHTML = `
    <rect x="0" y="0" width="${x(min(rise))}" height="${CH}" class="night"/><rect x="${x(min(set))}" y="0" width="${CW - x(min(set))}" height="${CH}" class="night"/>
    ${p.window ? `<rect x="${x(min(p.window.start))}" y="0" width="${x(min(p.window.end) - min(p.window.start))}" height="${CH}" class="window"/>` : ''}
    <line x1="0" x2="${CW}" y1="${y(REEF_LIMIT_FT)}" y2="${y(REEF_LIMIT_FT)}" class="limit"/>
    <path d="${line(0)}" class="curve table"/><path d="${line(state.offset)}" class="curve ocean"/>
    <line x1="${x(min(now()))}" x2="${x(min(now()))}" y1="0" y2="${CH}" class="now"/>`;
}

// ---------- panel ----------
function panel() {
  const table = plan(state.day, 'table'), ocean = plan(state.day, 'ocean');
  const p = state.mode === 'ocean' ? ocean : table;
  const w = p.window;
  $('#day-title').textContent = dayLabel(state.day, { weekday: 'long', month: 'long', day: 'numeric' });
  $('#verdict').textContent = w ? `Reef open ${clock(w.start)} – ${clock(w.end)}` : 'Skip this day';
  $('#verdict').className = w ? (w.minutes >= 60 ? 'go' : 'tight') : 'no';
  $('#leave').textContent = w ? clock(w.leaveLot) : '—';
  $('#back').textContent = w ? clock(w.end) : '—';
  $('#backwhy').textContent = w ? (w.limitedBy === 'daylight' ? 'before the light goes' : 'before the water returns') : '';
  $('#sunset').textContent = clock(p.set);
  const a = table.window?.minutes ?? 0, b = ocean.window?.minutes ?? 0;
  $('#compare').innerHTML = a === b
    ? `Table and ocean agree on this day’s window${a ? `: <b>${span(a)}</b>` : ': none'}.`
    : b > a ? `The tide table promises ${a ? span(a) : 'nothing'}. The ocean gives you more: <b>${span(b)}</b>.`
    : `The tide table promises <s>${a ? span(a) : 'nothing'}</s>. The ocean gives <b>${b ? span(b) : 'nothing'}</b>.`;
  $('#next').hidden = Boolean(w && w.minutes >= 60);
  $('#ics').disabled = !w;
}

function species(level) {
  const list = uncovered(level);
  $('#count').textContent = list.length;
  $('#total').textContent = SPECIES.length;
  const key = `${list.length}:${state.mode}:${state.offset}:${Math.round(level * 10)}`;
  if (key === species.key) return;
  species.key = key;
  $('#species').replaceChildren(...[...SPECIES].reverse().map((sp) => {
    const dry = sp.ft > level, lost = !dry && state.mode === 'ocean' && sp.ft > level - state.offset;
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button'; b.className = dry ? 'dry' : lost ? 'lost' : 'wet';
    b.innerHTML = `<span>${sp.name}</span><em>${dry ? 'out of the water' : lost ? 'table said yes' : 'covered'}</em>`;
    b.addEventListener('click', () => card(sp));
    li.append(b); return li;
  }));
}

function readout(level) {
  const table = tableLevel(state.day)(now());
  $('#time').textContent = clock(now());
  $('#level').textContent = ft(level);
  $('#level-note').textContent = state.mode === 'ocean' ? `table says ${ft(table)} + ocean ${ft(state.offset)}` : `printed prediction · ocean now runs ${gap(state.offset)}`;
  $('#slider').setAttribute('aria-valuetext', `${clock(now())}, water ${ft(level)}`);
}

function days() {
  $('#days').replaceChildren(...Array.from({ length: 60 }, (_, i) => {
    const key = addDays(state.first, i), p = plan(key, state.mode), m = p.window?.minutes ?? 0;
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.key = key;
    b.className = m >= 60 ? 'go' : m ? 'tight' : 'no';
    b.setAttribute('aria-pressed', String(key === state.day));
    b.innerHTML = `<small>${dayLabel(key, { weekday: 'short' })}</small><b>${dayLabel(key, { month: 'short', day: 'numeric' })}</b><span>${m ? span(m) : 'no window'}</span>`;
    b.addEventListener('click', () => selectDay(key));
    return b;
  }));
}

function showDay() { // scroll only the strip, never the page
  const strip = $('#days'), b = strip.querySelector('[aria-pressed="true"]');
  if (b) strip.scrollTo({ left: b.offsetLeft - strip.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2, behavior: calm || demo ? 'auto' : 'smooth' });
}

function offsetUi() {
  const m = state.measured;
  $('#offset').value = state.offset;
  $('#offset-value').textContent = `${Math.abs(state.offset).toFixed(1)} ft ${state.offset < 0 ? 'below' : 'above'}`;
  const when = `${dayLabel(parts(m.until).key, { month: 'short', day: 'numeric' })}, ${clock(m.until)}`;
  $('#source').textContent = state.manual
    ? 'Your own what-if value. Press “Measured” to go back.'
    : m.live ? `Measured live at ${m.gauges.map((g) => g.name).join(', ')} (NOAA, last 25 h to ${when}).`
      : `Saved NOAA measurement, San Francisco, 25 h to ${when}.${state.liveFailed ? ' Live gauges were not reachable.' : ''}`;
  const far = (Date.parse(state.day) - Date.parse(state.first)) / 864e5 > 7;
  $('#far').hidden = !far;
  const age = Math.floor((Date.now() - m.until) / 864e5);
  $('#stale').hidden = state.manual || m.live || age < 2;
  $('#stale').textContent = `This saved measurement is ${age} days old. It may not describe the ocean today.`;
}

// ---------- render ----------
let dirty = true;
function update({ list = false } = {}) {
  panel(); chart(); offsetUi();
  if (list) days();
  else for (const b of $('#days').children) b.setAttribute('aria-pressed', String(b.dataset.key === state.day));
  $('#slider').value = state.minute;
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === state.mode));
  history.replaceState(null, '', `${location.pathname}${location.search}#d=${state.day}&t=${state.minute}&o=${state.mode}`);
  frameState();
}
function frameState() {
  const level = levelFn(state.day, state.mode)(now());
  readout(level); species(level);
  if (reef) {
    reef.setLevel(level);
    const { rise, set } = sun(state.day), t = now().getTime();
    const day = Math.min(1, Math.max(0, Math.min(t - rise + 20 * 60e3, set - t + 20 * 60e3) / (40 * 60e3)));
    const warm = Math.min(1, Math.max(0, 1 - Math.min(t - rise, set - t) / (150 * 60e3)));
    reef.setDaylight(day, warm);
  }
  dirty = true;
}

function selectDay(key) {
  state.day = key;
  const p = plan(key, 'table');
  state.minute = minuteOf(p.window ? plan(key, state.mode).low.time : p.low.time);
  update();
}
const minuteOf = (d) => { const p = parts(d); return Math.round((p.h * 60 + p.min) / 2) * 2; };

function setMode(mode) { state.mode = mode; update({ list: true }); }

// ---------- controls ----------
$('#slider').addEventListener('input', (e) => { state.playing = false; playUi(); quiet(true); state.minute = Number(e.target.value); chart(); frameState(); });
$('#slider').addEventListener('change', () => { quiet(false); update(); });
for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => setMode(b.dataset.mode));
$('#offset').addEventListener('input', (e) => { state.offset = Number(e.target.value); state.manual = true; update(); });
$('#offset').addEventListener('change', () => days());
for (const b of document.querySelectorAll('[data-preset]')) b.addEventListener('click', () => {
  const v = b.dataset.preset;
  state.manual = v !== 'measured';
  state.offset = v === 'measured' ? state.measured.ft : v === 'november' ? validation.november.meanFt : 2;
  update({ list: true });
});
$('#walk').addEventListener('change', (e) => { state.walk = e.target.value === '' ? 12 : Math.min(40, Math.max(3, Number(e.target.value))); e.target.value = state.walk; update({ list: true }); });
$('#next').addEventListener('click', () => {
  for (let i = 1; i <= 60; i++) {
    let key = addDays(state.day, i);
    if (key > addDays(state.first, 59)) key = addDays(key, -60); // wrap to the start of the strip
    if ((plan(key, state.mode).window?.minutes ?? 0) >= 60) { selectDay(key); showDay(); return; }
  }
});
function playUi() { $('#play').textContent = state.playing ? '❚❚ Pause' : '▶ Watch the tide'; quiet(state.playing); }
function quiet(on) { $('.readout').setAttribute('aria-live', on ? 'off' : 'polite'); }
$('#play').addEventListener('click', () => {
  state.playing = !state.playing;
  if (state.playing) state.minute = minuteOf(sun(state.day).rise);
  playUi();
});
$('#ics').addEventListener('click', () => {
  const w = plan(state.day, state.mode).window;
  if (!w) return;
  const z = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ebbsight//EN', 'BEGIN:VEVENT', `UID:${state.day}-${state.mode}@ebbsight`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(w.leaveLot)}`, `DTEND:${z(new Date(w.end.getTime() + state.walk * 60e3))}`, `SUMMARY:Tide pools: ${SITE.name}`, `DESCRIPTION:Reef open ${clock(w.start)}-${clock(w.end)}. Head back by ${clock(w.end)} Pacific. Check the surf before you go.`, `LOCATION:${SITE.name}\\, Moss Beach CA`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = `ebbsight-${state.day}.ics`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
function closeCard() { if ($('#card').hidden) return; $('#card').hidden = true; if (opener?.isConnected) opener.focus(); }
$('#card-close').addEventListener('click', closeCard);
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCard(); });
$('#copy').addEventListener('click', async (e) => {
  try { await navigator.clipboard.writeText(location.href); e.target.textContent = 'Link copied'; }
  catch { e.target.textContent = 'Copy the address bar'; }
  setTimeout(() => { e.target.textContent = 'Copy link'; }, 2000);
});

let down = null;
$('#reef').addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
$('#reef').addEventListener('pointerup', (e) => {
  if (!reef || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  const r = e.target.getBoundingClientRect(), sp = reef.pick(e.clientX - r.left, e.clientY - r.top);
  if (sp) card(sp);
});
reef?.controls.addEventListener('change', () => { dirty = true; });

// ---------- evidence section ----------
function evidence() {
  const pairs = pairExtremes(november.sfObserved, november.sfPredicted);
  const rows = pairs.filter((p) => p.low && p.predicted < 0);
  const H = 260, x = (i) => 60 + i * ((900) / (rows.length - 1)), y = (v) => 40 + ((1.5 - v) / 3.4) * (H - 80);
  $('#nov-chart').innerHTML = [1, 0, -1].map((v) => `<line x1="40" x2="985" y1="${y(v)}" y2="${y(v)}" class="grid${v === 0 ? ' zero' : ''}"/><text x="34" y="${y(v) + 4}" text-anchor="end">${v > 0 ? '+' : ''}${v}</text>`).join('')
    + rows.map((p, i) => `<line x1="${x(i)}" x2="${x(i)}" y1="${y(p.predicted)}" y2="${y(p.observed)}" class="stem"/><circle cx="${x(i)}" cy="${y(p.predicted)}" r="6" class="promised"/><circle cx="${x(i)}" cy="${y(p.observed)}" r="6" class="real"/>${i % 2 === 0 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">Nov ${p.time.getUTCDate()}</text>` : ''}`).join('');
  const v = validation;
  $('#s-paper').textContent = v.november.minusLowsOnPaper;
  $('#s-real').textContent = v.november.minusLowsInReality;
  $('#s-above').textContent = `${v.november.lowsAboveTable} of ${v.november.nLows}`;
  $('#s-mean').textContent = ft(v.november.meanFt);
  $('#backtest').innerHTML = v.backtest.map((r) => `<tr><td>${r.leadH === 168 ? '1 week' : `${r.leadH / 24} day${r.leadH > 24 ? 's' : ''}`} ahead</td><td>${r.tableMae.toFixed(2)} ft</td><td><b>${r.adjustedMae.toFixed(2)} ft</b></td><td>${r.n}</td></tr>`).join('');
}

// ---------- loop ----------
let last = 0;
function tick(ms) {
  const dt = Math.min(0.1, (ms - last) / 1000); last = ms;
  if (state.playing) {
    state.minute += dt * 75;
    if (state.minute >= minuteOf(sun(state.day).set)) { state.minute = minuteOf(sun(state.day).set); state.playing = false; playUi(); update(); }
    else { state.minute = Math.round(state.minute * 10) / 10; $('#slider').value = state.minute; chart(); frameState(); }
  }
  if (reef && (!calm || dirty)) {
    const shown = reef.render(calm ? 0 : ms / 1000, calm ? 1 : dt);
    placeLabels(shown);
    dirty = false;
  }
  requestAnimationFrame(tick);
}

addEventListener('resize', () => { resize(); dirty = true; });
resize();
if (!validDay(params.get('d'))) {
  // Open on the next day where the table looks good and the ocean disagrees; that is the day to check.
  const days60 = Array.from({ length: 30 }, (_, i) => addDays(today, i));
  const minutes = (k, m) => plan(k, m).window?.minutes ?? 0;
  state.day = days60.find((k) => minutes(k, 'table') >= 120 && minutes(k, 'table') - minutes(k, 'ocean') >= 30 && minutes(k, 'ocean') >= 60)
    ?? days60.find((k) => minutes(k, 'table') >= 60) ?? today;
}
if (state.minute === null) {
  const p = plan(state.day, state.mode);
  state.minute = minuteOf(p.low.time);
}
evidence();
update({ list: true });
showDay();
reef?.snap();

if (demo) {
  // Deterministic hooks for the video recorder.
  window.ebb = {
    state, reef, setMode, selectDay, card,
    set(minute) { state.minute = minute; $('#slider').value = minute; chart(); frameState(); },
    frame(time, dt) { const shown = reef.render(time, dt); placeLabels(shown); return shown; },
    update,
  };
} else {
  requestAnimationFrame(tick);
  const refresh = () => liveOffset().then((m) => {
    if (!m.live && state.measured.live) return; // keep the last good live value
    state.measured = m;
    state.liveFailed = !m.live;
    if (!state.manual) { state.offset = m.ft; update({ list: true }); } else update();
  });
  refresh();
  setInterval(refresh, 30 * 60e3);
}
