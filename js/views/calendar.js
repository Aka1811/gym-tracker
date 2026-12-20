/*
  Calendar: every day you trained is tinted, and a day with a progress photo
  shows that photo in its square. Tap a day to see its workouts (sets,
  weights, reps, RIR), its photos and your body weight, and to add to it.
*/
import * as store from '../store.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { confirmSheet } from '../ui/sheet.js';
import { hydrate } from '../photos.js';
import { nav, go } from '../nav.js';
import { choosePhotos, openPhoto } from './photoSheets.js';
import { todayKey, fromKey, monthGrid, formatMonth, formatLong, relativeDay, addDays } from '../dates.js';
import { fmt, setText, volText, workoutDuration, plural, unit } from '../format.js';
import { themeButton } from '../ui/theme.js';

let sel = todayKey();
let ym = null; // { y, m } of the month on screen

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function dayTitle(key) {
  const t = todayKey();
  if (key === t || key === addDays(t, -1)) return `${relativeDay(key)}, ${fromKey(key).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}`;
  return formatLong(key);
}

function workoutCard(w) {
  const meta = [workoutDuration(w), plural(store.setCount(w), 'set'), volText(store.volume(w))].filter(Boolean).join(' · ');
  return html`
    <article class="wo">
      <div class="wo-head">
        <div class="wo-title"><strong>${w.name}</strong><span class="small">${meta}</span></div>
        <button type="button" class="link-btn" data-action="edit" data-id="${w.id}">Edit</button>
      </div>
      <ul class="wo-ex">${w.entries.map(e => html`
        <li>
          <button type="button" class="wo-ex-name" data-action="exercise" data-ex="${e.exerciseId}">${store.exName(e.exerciseId, e.name)}</button>
          <span class="wo-sets">${e.sets.map(s => html`<span class="set-chip">${setText(s)}</span>`)}</span>
        </li>`)}</ul>
      ${w.note ? html`<p class="wo-note">${w.note}</p>` : ''}
    </article>`;
}

function detail(key) {
  const today = todayKey();
  const ws = store.workoutsOn(key);
  const ps = store.photosOn(key);
  const future = key > today;
  const active = store.activeWorkout();
  return html`
    <section class="card day-card">
      <div class="day-head">
        <h3>${dayTitle(key)}</h3>
        <p class="small">${ws.length || ps.length
          ? [ws.length && plural(ws.length, 'workout'), ps.length && plural(ps.length, 'photo')].filter(Boolean).join(' · ')
          : future ? 'Nothing planned' : 'Rest day'}</p>
      </div>
      ${active && active.date === key ? html`<a class="tip" href="#workout">${icon.timer} Workout in progress: ${active.name}. Tap to continue.</a>` : ''}
      ${ws.map(workoutCard)}

      <div class="day-photos">
        ${ps.map(p => html`<button type="button" class="ph" data-action="photo" data-id="${p.id}" aria-label="Open photo${p.note ? `: ${p.note}` : ''}"><img data-photo="${p.id}" data-thumb alt=""></button>`)}
        ${future ? '' : html`<button type="button" class="ph add" data-action="add-photo">${icon.camera}<span>Add photo</span></button>`}
      </div>

      ${future ? '' : html`
        <div class="day-actions">
          ${key === today && !active ? html`<button type="button" class="btn secondary" data-action="start">${icon.plus} Start a workout</button>`
            : key !== today ? html`<button type="button" class="btn secondary" data-action="log">${icon.plus} Log a workout on this day</button>` : ''}
          <label class="bw-field">
            <span>${icon.scale} Body weight</span>
            <input id="bw" inputmode="decimal" autocomplete="off" value="${fmt(store.weightOn(key))}" placeholder="–" aria-label="Body weight on ${formatLong(key)} (${unit()})">
            <span class="unit">${unit()}</span>
          </label>
        </div>`}
    </section>`;
}

export default {
  title: 'Calendar',

  render(main) {
    if (nav.day) { sel = nav.day; ym = null; nav.day = null; }
    if (!ym) { const d = fromKey(sel); ym = { y: d.getFullYear(), m: d.getMonth() }; }
    const { y, m } = ym;
    const today = todayKey();
    const all = store.finishedWorkouts();
    const trained = new Set(all.map(w => w.date));
    const photoOf = new Map();
    for (const p of [...store.photos()].reverse()) photoOf.set(p.date, p.id); // newest photo of each day wins

    const monthKey = `${y}-${String(m + 1).padStart(2, '0')}`;
    const inMonth = all.filter(w => w.date.startsWith(monthKey));
    const photosInMonth = store.photos().filter(p => p.date.startsWith(monthKey)).length;

    main.innerHTML = html`
      <header class="top">
        <div><p class="eyebrow">${plural(all.length, 'workout')} logged</p><h1>Calendar</h1></div>
        <div class="top-btns">${themeButton()}</div>
      </header>

      <div class="stats">
        <div class="card stat"><div class="num">${inMonth.length}</div><div class="lbl">Workouts this month</div></div>
        <div class="card stat"><div class="num">${store.weekStreak()}<small>wk</small></div><div class="lbl">Weekly streak</div></div>
        <div class="card stat"><div class="num">${photosInMonth}</div><div class="lbl">Photos this month</div></div>
      </div>

      <section class="card cal">
        <div class="cal-head">
          <h3>${formatMonth(y, m)}</h3>
          <div class="nav">
            <button type="button" data-action="month" data-d="-1" aria-label="Previous month">${icon.left}</button>
            <button type="button" data-action="month" data-d="1" aria-label="Next month">${icon.right}</button>
          </div>
        </div>
        <div class="cal-grid gcal">
          ${DOW.map(d => html`<span class="cal-dow">${d}</span>`)}
          ${monthGrid(y, m).map(k => {
            if (!k) return html`<span></span>`;
            const ph = photoOf.get(k);
            const cls = [trained.has(k) && 'lift', ph && 'has-photo', k === today && 'today', k === sel && 'sel', k > today && 'future'].filter(Boolean).join(' ');
            return html`
              <button type="button" class="gday ${cls}" data-action="pick" data-day="${k}"
                aria-label="${formatLong(k)}${trained.has(k) ? ', workout' : ''}${ph ? ', photo' : ''}" aria-pressed="${k === sel}">
                ${ph ? html`<img data-photo="${ph}" data-thumb alt="">` : ''}
                <span>${fromKey(k).getDate()}</span>
              </button>`;
          })}
        </div>
        <p class="cal-legend"><i class="lg lift"></i>Workout <i class="lg photo"></i>Progress photo</p>
      </section>

      ${detail(sel)}`;
    hydrate(main);
  },

  actions: {
    month(btn) {
      const d = new Date(ym.y, ym.m + Number(btn.dataset.d), 1);
      ym = { y: d.getFullYear(), m: d.getMonth() };
      this.rerender();
    },
    pick(btn) {
      sel = btn.dataset.day;
      const d = fromKey(sel);
      ym = { y: d.getFullYear(), m: d.getMonth() };
      this.rerender();
      document.querySelector('.day-card')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
    'add-photo'() { choosePhotos(sel); },
    photo(btn) { openPhoto(btn.dataset.id); },
    exercise(btn) { nav.exerciseId = btn.dataset.ex; go('progress'); },
    edit(btn) {
      store.editWorkout(btn.dataset.id);
      go('workout');
    },
    start() {
      store.startWorkout();
      go('workout');
    },
    async log() {
      if (store.isEditing()) {
        const ok = await confirmSheet({ title: 'Finish the other edit first?', message: 'Another past workout is open for editing. Open it now?', confirmLabel: 'Open it' });
        if (ok) go('workout');
        return;
      }
      store.startWorkout({ date: sel, past: true });
      toast(`Logging a workout for ${fromKey(sel).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`);
      go('workout');
    },
  },

  onInput(e) {
    if (e.target.id === 'bw') store.setWeight(sel, e.target.value);
  },
};
