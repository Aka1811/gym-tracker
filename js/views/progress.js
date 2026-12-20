/*
  Progress.
    - One exercise up close: weight (heaviest set each session) and strength
      (estimated 1RM, which counts reps in reserve) as two lines, or volume.
      Then personal bests and every past session.
    - Every exercise you've done as a small chart of the same two lines.
      Tap one to see it up close.
    - Body weight over time, and your progress photos with Compare.
*/
import * as store from '../store.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { lineChart } from '../ui/chart.js';
import { themeButton } from '../ui/theme.js';
import { hydrate } from '../photos.js';
import { nav } from '../nav.js';
import { choosePhotos, openPhoto, compare } from './photoSheets.js';
import { formatShort, todayKey, fromKey } from '../dates.js';
import { fmt, setText, plural, unit } from '../format.js';

let exId = null;
let view = 'lift'; // 'lift' = weight + strength, 'volume'

const weightOf = s => s.top.w || 0;
const strengthOf = s => s.e1rm;
const repsOf = s => Math.max(...s.sets.map(x => x.reps || 0));
// Pull-ups, dips… done without added weight: there's no weight to chart, so reps are the progress
const isBodyweight = hist => hist.every(s => !s.top.w);

// "+7.5 kg in 6 weeks"; { text, up }
function change(hist, pick, u = unit()) {
  if (hist.length < 2) return { text: 'First session', up: null };
  const diff = pick(hist.at(-1)) - pick(hist[0]);
  const weeks = Math.max(1, Math.round((fromKey(hist.at(-1).date) - fromKey(hist[0].date)) / (7 * 864e5)));
  if (Math.abs(diff) < 0.05) return { text: `Same as ${plural(weeks, 'week')} ago`, up: null };
  return { text: `${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff))} ${u} in ${plural(weeks, 'week')}`, up: diff > 0 };
}

const deltaClass = c => (c.up === true ? 'up' : c.up === false ? 'down' : '');

function liftSeries(hist) {
  if (isBodyweight(hist)) return [{ points: hist.map(s => ({ date: s.date, value: repsOf(s) })), cls: 'weight', label: '' }];
  return [
    { points: hist.map(s => ({ date: s.date, value: strengthOf(s) })), cls: 'strength', label: 'Strength' },
    { points: hist.filter(s => s.top.w).map(s => ({ date: s.date, value: weightOf(s) })), cls: 'weight', label: 'Weight' },
  ];
}

function detail(logged) {
  const hist = store.exerciseHistory(exId);
  const best = hist.reduce((a, s) => (s.e1rm > a.e1rm ? s : a), hist[0]);
  const heaviest = hist.reduce((a, s) => (weightOf(s) > weightOf(a) ? s : a), hist[0]);
  const bigVol = hist.reduce((a, s) => (s.volume > a.volume ? s : a), hist[0]);
  const latest = hist.at(-1);
  const u = unit();
  const cw = change(hist, weightOf);
  const cs = change(hist, strengthOf);
  const cv = change(hist, s => s.volume);
  const bodyweight = isBodyweight(hist);
  const cr = change(hist, repsOf, 'reps');
  if (bodyweight) view = 'lift'; // no weight, so no volume to chart

  const liftKpis = bodyweight ? html`
        <div class="kpis">
          <div class="kpi weight">
            <p class="lbl"><i></i>Reps <span>best set, body weight</span></p>
            <p class="kpi-num">${repsOf(latest)} <small>reps</small></p>
            <p class="delta ${deltaClass(cr)}">${cr.text}</p>
          </div>
        </div>` : html`
        <div class="kpis">
          <div class="kpi weight">
            <p class="lbl"><i></i>Weight <span>heaviest set</span></p>
            <p class="kpi-num">${fmt(latest.top.w)} <small>${u}</small></p>
            <p class="delta ${deltaClass(cw)}">${cw.text}</p>
          </div>
          <div class="kpi strength">
            <p class="lbl"><i></i>Strength <span>estimated 1RM</span></p>
            <p class="kpi-num">${fmt(latest.e1rm)} <small>${u}</small></p>
            <p class="delta ${deltaClass(cs)}">${cs.text}</p>
          </div>
        </div>`;

  return html`
    <div class="field select-field">
      <select id="ex-select" aria-label="Exercise">
        ${logged.map(x => html`<option value="${x.id}" ${x.id === exId ? 'selected' : ''}>${x.name} (${x.n})</option>`)}
      </select>
      ${icon.down}
    </div>

    <section class="card pad chart-card" id="detail">
      ${view === 'lift' ? liftKpis : html`
        <div class="kpis">
          <div class="kpi">
            <p class="lbl">Volume <span>last session</span></p>
            <p class="kpi-num">${Math.round(latest.volume).toLocaleString()} <small>${u}</small></p>
            <p class="delta ${deltaClass(cv)}">${cv.text}</p>
          </div>
        </div>`}
      ${bodyweight ? '' : html`
      <div class="segmented" role="group" aria-label="Chart">
        <button type="button" data-action="view" data-v="lift" aria-pressed="${view === 'lift'}">Weight & strength</button>
        <button type="button" data-action="view" data-v="volume" aria-pressed="${view === 'volume'}">Volume</button>
      </div>`}
      <svg class="chart" id="ex-chart" role="img" aria-label="${store.exName(exId)}: ${view === 'lift' ? 'weight and strength' : 'volume'} over time"></svg>
      <p class="form-hint">${view === 'lift' && bodyweight
        ? 'Most reps in one set each session. Add weight to a set (e.g. a dip belt) and it charts weight and strength instead.'
        : view === 'lift'
        ? 'Weight is the heaviest set you lifted. Strength is your estimated one-rep max: weight × (1 + (reps + RIR) ÷ 30), so a set with reps left in reserve counts for more.'
        : 'Weight × reps, added up over every set of that session.'}</p>
    </section>

    <div class="stats">
      ${bodyweight ? html`
      <div class="card stat"><div class="num">${Math.max(...hist.map(repsOf))}</div><div class="lbl">Most reps<br>in one set</div></div>
      <div class="card stat"><div class="num">${latest.sets.reduce((t, x) => t + (x.reps || 0), 0)}</div><div class="lbl">Total reps<br>${formatShort(latest.date)}</div></div>
      <div class="card stat"><div class="num">${hist.length}</div><div class="lbl">Sessions</div></div>` : html`
      <div class="card stat"><div class="num">${fmt(best.e1rm)}<small>${u}</small></div><div class="lbl">Best strength<br>${setText(best.best)}</div></div>
      <div class="card stat"><div class="num">${fmt(heaviest.top.w)}<small>${u}</small></div><div class="lbl">Heaviest set<br>× ${heaviest.top.reps} · ${formatShort(heaviest.date)}</div></div>
      <div class="card stat"><div class="num">${Math.round(bigVol.volume).toLocaleString()}</div><div class="lbl">Best volume<br>${formatShort(bigVol.date)}</div></div>`}
    </div>

    <h2 class="section-label">Sessions <small>${plural(hist.length, 'session')}</small></h2>
    <ul class="list">${[...hist].reverse().slice(0, 12).map(s => html`
      <li class="row sess">
        <div class="row-main static">
          <span class="row-title">${formatShort(s.date)}${s === best ? html` <span class="pr-tag">${icon.trophy} Best</span>` : ''}</span>
          <span class="row-meta">${s.sets.map(setText).join(', ')}</span>
        </div>
        <span class="row-value">${fmt(s.e1rm)} ${u}</span>
      </li>`)}</ul>

    <h2 class="section-label">All exercises <small>tap one to see it above</small></h2>
    <div class="ex-grid">
      ${logged.map(x => {
        const h = store.exerciseHistory(x.id);
        const last = h.at(-1);
        const bwOnly = isBodyweight(h);
        const c = bwOnly ? change(h, repsOf, 'reps') : change(h, strengthOf);
        return html`
          <button type="button" class="card ex-tile ${x.id === exId ? 'sel' : ''}" data-action="pick-ex" data-id="${x.id}" aria-label="${x.name}: see chart">
            <span class="tile-name">${x.name}</span>
            <svg class="chart mini" data-mini="${x.id}" aria-hidden="true"></svg>
            <span class="tile-nums">${bwOnly
              ? html`<span class="weight">${repsOf(last)} reps</span><span>body weight</span>`
              : html`<span class="weight">${fmt(last.top.w)} ${u}</span><span class="strength">${fmt(last.e1rm)} ${u}</span>`}
            </span>
            <span class="tile-delta ${deltaClass(c)}">${h.length > 1 ? `${bwOnly ? 'Reps' : 'Strength'} ${c.text}` : 'First session'}</span>
          </button>`;
      })}
    </div>
    <p class="lead tile-key"><span class="weight">Blue</span> = weight of your heaviest set, <span class="strength">orange</span> = strength (estimated 1RM).</p>`;
}

export default {
  title: 'Progress',

  render(main) {
    if (nav.exerciseId) { exId = nav.exerciseId; nav.exerciseId = null; }
    const logged = store.loggedExercises();
    if (logged.length && !logged.some(x => x.id === exId)) exId = logged[0].id;
    const bw = store.weights();
    const ps = store.photos();
    const u = unit();
    const latestBw = bw.at(-1);

    main.innerHTML = html`
      <header class="top">
        <div><p class="eyebrow">${plural(store.finishedWorkouts().length, 'workout')} logged</p><h1>Progress</h1></div>
        <div class="top-btns">${themeButton()}</div>
      </header>

      ${logged.length ? detail(logged) : html`
        <div class="empty">
          ${icon.art}
          <p>After your first finished workout, every exercise gets a chart here: how the weight you lift and your strength change over time.</p>
          <a class="btn" href="#workout">${icon.dumbbell} Go to Workout</a>
        </div>`}

      <h2 class="section-label">Body weight <small>${latestBw ? `${fmt(latestBw.value)} ${u} · ${formatShort(latestBw.date)}` : ''}</small></h2>
      <section class="card pad">
        ${bw.length > 1 ? html`<svg class="chart small-chart" id="bw-chart" role="img" aria-label="Body weight over time"></svg>` : ''}
        <label class="bw-field">
          <span>${icon.scale} Today</span>
          <input id="bw-today" inputmode="decimal" autocomplete="off" value="${fmt(store.weightOn(todayKey()))}" placeholder="–" aria-label="Body weight today (${u})">
          <span class="unit">${u}</span>
        </label>
        ${bw.length < 2 ? html`<p class="form-hint">Log your weight on a few days and a chart appears here. You can also add it to any day on the calendar.</p>` : ''}
      </section>

      <h2 class="section-label">Progress photos
        <small>${ps.length > 1 ? html`<button type="button" class="link-btn" data-action="compare">${icon.compare} Compare</button>` : ''}</small>
      </h2>
      <div class="strip" role="list">
        <button type="button" class="ph add" data-action="add-photo" role="listitem">${icon.camera}<span>Add today</span></button>
        ${ps.map(p => html`
          <button type="button" class="ph" data-action="photo" data-id="${p.id}" role="listitem" aria-label="Photo from ${formatShort(p.date)}">
            <img data-photo="${p.id}" data-thumb alt="">
            <span class="ph-date">${formatShort(p.date)}</span>
          </button>`)}
      </div>
      ${ps.length ? '' : html`<p class="lead strip-hint">Take a photo every week or two in the same spot and light. They're saved on the calendar day you add them to, and stay on this device.</p>`}`;

    hydrate(main);
    const chart = document.getElementById('ex-chart');
    if (chart) {
      const hist = store.exerciseHistory(exId);
      if (view === 'lift') lineChart(chart, liftSeries(hist), isBodyweight(hist) ? { unit: 'reps', digits: 0 } : { unit: u });
      else lineChart(chart, [{ points: hist.map(s => ({ date: s.date, value: s.volume })), cls: '', label: '' }], { unit: u, digits: 0 });
    }
    main.querySelectorAll('svg[data-mini]').forEach(svg => lineChart(svg, liftSeries(store.exerciseHistory(svg.dataset.mini)), { mini: true }));
    const bwChart = document.getElementById('bw-chart');
    if (bwChart) lineChart(bwChart, bw, { unit: u });
  },

  actions: {
    view(btn) { view = btn.dataset.v; this.rerender(); },
    'pick-ex'(btn) {
      exId = btn.dataset.id;
      this.rerender();
      document.getElementById('ex-select')?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    },
    'add-photo'() { choosePhotos(todayKey()); },
    photo(btn) { openPhoto(btn.dataset.id); },
    compare() { compare(); },
  },

  onChange(e) {
    if (e.target.id === 'ex-select') { exId = e.target.value; this.rerender(); }
  },

  onInput(e) {
    if (e.target.id === 'bw-today') store.setWeight(todayKey(), e.target.value);
  },
};
