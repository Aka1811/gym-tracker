/*
  Workout screen.

  No workout running: this week at a glance, "Start empty workout", and your
  routines (tap one to start it).

  A workout running (or a past one opened for editing): one card per
  exercise with a row per set:
    Set | Previous | kg | Reps | RIR | ✓
  "Previous" is the same set last time; its numbers also show greyed out in
  the empty fields, and ticking ✓ on an empty row uses them.
  RIR = reps in reserve: how many more reps you could have done (0 = failure).
*/
import * as store from '../store.js';
import { html, buzz } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { openSheet, confirmSheet } from '../ui/sheet.js';
import { pickExercise, promptSheet } from './picker.js';
import { startRest, stopRest } from '../rest.js';
import { openDay, openExercise } from '../nav.js';
import { todayKey, formatLong, formatShort, addDays, mondayIndex, weekday, DAY_LETTER, relativeDay } from '../dates.js';
import { fmt, setText, volText, durationText, workoutDuration, plural, unit } from '../format.js';
import { themeButton } from '../ui/theme.js';
import { backupNow, backupToast, lastBackupText } from '../backup.js';

// The weekly reminder, same as the Habit Tracker's: Back up (one tap) or Later (3 days)
function backupCard() {
  if (!store.backupDue()) return '';
  const last = lastBackupText();
  return html`
    <section class="card tip-card backup-tip">
      <span class="tip-ic">${icon.shield}</span>
      <div class="tip-text"><strong>Back up your log and photos</strong><span>${last === 'never' ? 'You haven’t saved a copy yet.' : `Your last backup was ${last}.`} Takes one tap.</span></div>
      <div class="tip-btns">
        <button type="button" class="link-btn" data-action="backup-later">Later</button>
        <button type="button" class="btn" data-action="backup-now">Back up</button>
      </div>
    </section>`;
}

let clock = null;

function elapsedText(w) {
  return durationText(Date.now() - w.startedAt) || '0 min';
}

/* ---------- No workout running ---------- */

function idle() {
  const today = todayKey();
  const monday = addDays(today, -mondayIndex(today));
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const all = store.finishedWorkouts();
  const trained = new Set(all.map(w => w.date));
  const n = store.thisWeek().length;
  const streak = store.weekStreak();
  const last = all[0];
  const lastOf = id => all.find(w => w.routineId === id);

  return html`
    <header class="top">
      <div><p class="eyebrow">${formatLong(today)}</p><h1>Workout</h1></div>
      <div class="top-btns">${themeButton()}</div>
    </header>

    ${backupCard()}

    <section class="card start-card">
      <div class="week-strip" aria-label="This week">
        ${week.map(d => html`
          <button type="button" class="wk ${trained.has(d) ? 'on' : ''} ${d === today ? 'today' : ''}" data-action="day" data-day="${d}"
            aria-label="${formatLong(d)}${trained.has(d) ? ', trained' : ''}">
            <span>${DAY_LETTER[weekday(d)]}</span><i>${trained.has(d) ? icon.check : ''}</i>
          </button>`)}
      </div>
      <div class="start-text">
        <p class="big">${n ? `${plural(n, 'workout')} this week` : 'No workouts yet this week'}</p>
        <p class="small">${streak ? `${plural(streak, 'week')} in a row with a workout` : 'Start one to begin your streak'}</p>
      </div>
      <button type="button" class="btn block" data-action="start">${icon.plus} Start empty workout</button>
    </section>

    <h2 class="section-label">Routines <small><a href="#routines">Edit</a></small></h2>
    ${store.routines().length ? html`
      <ul class="list">${store.routines().map(r => {
        const prev = lastOf(r.id);
        return html`
          <li class="row">
            <span class="lead-ic">${icon.dumbbell}</span>
            <button type="button" class="row-main" data-action="start" data-routine="${r.id}">
              <span class="row-title">${r.name}</span>
              <span class="row-meta">${r.items.map(i => store.exName(i.exerciseId)).join(' · ') || 'No exercises yet'}</span>
            </button>
            <span class="row-value">${prev ? relativeShort(prev.date) : ''}</span>
          </li>`;
      })}</ul>` : html`<p class="note">No routines yet. <a href="#routines">Make one</a> to start a workout with your exercises already in it.</p>`}

    ${last ? html`
      <h2 class="section-label">Last workout <small>${relativeShort(last.date)}</small></h2>
      <button type="button" class="card pad last-card" data-action="day" data-day="${last.date}">
        <strong>${last.name}</strong>
        <span class="small">${[workoutDuration(last), plural(store.setCount(last), 'set'), volText(store.volume(last))].filter(Boolean).join(' · ')}</span>
        <span class="small">${last.entries.map(e => store.exName(e.exerciseId, e.name)).join(', ')}</span>
      </button>` : html`
      <div class="empty">
        ${icon.art}
        <p>Log your first workout: start an empty one or pick a routine. Every set keeps its weight, reps and reps in reserve, and shows up on the calendar.</p>
      </div>`}`;
}

function relativeShort(key) {
  const t = todayKey();
  if (key === t) return 'Today';
  if (key === addDays(t, -1)) return 'Yesterday';
  if (key > addDays(t, -7)) return relativeDay(key);
  return formatShort(key);
}

/* ---------- A workout running / being edited ---------- */

function entryCard(w, e, u) {
  const ex = store.exercise(e.exerciseId);
  const prev = store.lastSession(e.exerciseId, { excludeId: w.id, before: w.date })?.sets ?? [];
  const done = store.doneSets(e).length;
  return html`
    <section class="card ex" data-e="${e.id}">
      <div class="ex-head">
        <button type="button" class="ex-name" data-action="ex-menu" data-e="${e.id}">
          <strong>${store.exName(e.exerciseId, e.name)}</strong>
          <span>${ex?.muscle ?? ''}${done ? ` · ${done}/${e.sets.length} done` : ''}</span>
        </button>
        <button type="button" class="icon-btn" data-action="ex-menu" data-e="${e.id}" aria-label="Options for ${store.exName(e.exerciseId, e.name)}">${icon.more}</button>
      </div>
      <div class="set-row set-head" aria-hidden="true">
        <span>Set</span><span class="l">Previous</span><span>${u}</span><span>Reps</span><span title="Reps in reserve">RIR</span><span></span>
      </div>
      ${e.sets.map((s, j) => {
        const p = prev[j];
        const n = j + 1;
        return html`
          <div class="set-row ${s.done ? 'done' : ''}" data-s="${s.id}">
            <button type="button" class="set-n" data-action="remove-set" data-e="${e.id}" data-s="${s.id}" aria-label="Remove set ${n}" title="Remove set">${n}</button>
            <span class="prev">${p ? setText(p) : '–'}</span>
            <input data-f="w" data-e="${e.id}" data-s="${s.id}" inputmode="decimal" autocomplete="off" enterkeyhint="next"
              aria-label="Set ${n} weight (${u})" value="${fmt(s.w)}" placeholder="${p ? fmt(p.w) || '0' : ''}">
            <input data-f="reps" data-e="${e.id}" data-s="${s.id}" inputmode="numeric" autocomplete="off" enterkeyhint="next"
              aria-label="Set ${n} reps" value="${fmt(s.reps, 0)}" placeholder="${p ? fmt(p.reps, 0) : ''}">
            <input data-f="rir" data-e="${e.id}" data-s="${s.id}" inputmode="numeric" autocomplete="off" enterkeyhint="done"
              aria-label="Set ${n} reps in reserve" value="${fmt(s.rir, 0)}" placeholder="${p?.rir != null ? p.rir : ''}">
            <button type="button" class="tick" data-action="tick" data-e="${e.id}" data-s="${s.id}" aria-pressed="${s.done}" aria-label="Set ${n} done">${icon.check}</button>
          </div>`;
      })}
      <button type="button" class="link-btn add-set" data-action="add-set" data-e="${e.id}">${icon.plus} Add set</button>
    </section>`;
}

function active(w) {
  const editing = store.isEditing();
  const u = unit();
  const sets = store.setCount(w);
  return html`
    <header class="top">
      <div>
        <p class="eyebrow">${editing ? `Editing · ${formatShort(w.date)}` : html`In progress · <span id="elapsed">${elapsedText(w)}</span>`}</p>
        <h1><button type="button" class="title-btn" data-action="rename">${w.name}</button></h1>
      </div>
      <div class="top-btns">
        ${themeButton()}
        <button type="button" class="icon-btn" data-action="workout-menu" aria-label="Workout options">${icon.more}</button>
      </div>
    </header>

    ${w.entries.length ? '' : html`<p class="note">Add your first exercise, then log each set: weight, reps and reps in reserve (RIR). Tap ✓ when a set is done.</p>`}
    ${w.entries.map(e => entryCard(w, e, u))}

    <button type="button" class="btn secondary block" data-action="add-ex">${icon.plus} Add exercise</button>

    <label class="form-label" for="w-note">Notes</label>
    <div class="field"><textarea id="w-note" rows="2" placeholder="How it felt, sleep, anything that hurt…">${w.note}</textarea></div>

    <div class="stack-btns">
      <button type="button" class="link-btn danger-link" data-action="discard">${editing ? 'Delete this workout' : 'Cancel workout'}</button>
    </div>

    <div class="finish-bar">
      <div>
        <p class="finish-sum" id="finish-sum">${sets ? `${plural(sets, 'set')} · ${volText(store.volume(w))}` : 'No sets ticked yet'}</p>
        <button type="button" class="btn block" data-action="finish">${icon.check} ${editing ? 'Save changes' : 'Finish workout'}</button>
      </div>
    </div>`;
}

/* ---------- Sheets ---------- */

function exerciseMenu(w, e) {
  const i = w.entries.indexOf(e);
  const name = store.exName(e.exerciseId, e.name);
  openSheet({
    label: name,
    render: () => String(html`
      <div class="sheet-head"><span></span><h2>${name}</h2><button type="button" class="link-btn" data-close>Done</button></div>
      <ul class="list">
        <li class="row"><button type="button" class="row-main" data-do="progress"><span class="row-title">See progress</span><span class="row-meta">Charts and past sessions</span></button></li>
        <li class="row"><button type="button" class="row-main" data-do="swap"><span class="row-title">Replace with another exercise</span></button></li>
        <li class="row"><button type="button" class="row-main" data-do="up" ${i === 0 ? 'disabled' : ''}><span class="row-title">Move up</span></button></li>
        <li class="row"><button type="button" class="row-main" data-do="down" ${i === w.entries.length - 1 ? 'disabled' : ''}><span class="row-title">Move down</span></button></li>
        <li class="row danger"><button type="button" class="row-main" data-do="remove"><span class="row-title">Remove from workout</span></button></li>
      </ul>`),
    onMount(el, close) {
      el.querySelector('[data-close]').addEventListener('click', close);
      el.addEventListener('click', ev => {
        const b = ev.target.closest('[data-do]');
        if (!b || b.disabled) return;
        close();
        const what = b.dataset.do;
        if (what === 'progress') openExercise(e.exerciseId);
        if (what === 'up') store.moveEntry(w.id, e.id, -1);
        if (what === 'down') store.moveEntry(w.id, e.id, 1);
        if (what === 'remove') {
          const undo = store.removeEntry(w.id, e.id);
          toast(`${name} removed`, { action: 'Undo', onAction: undo });
        }
        if (what === 'swap') {
          pickExercise({
            title: 'Replace with',
            onPick: id => store.replaceEntry(w.id, e.id, id),
          });
        }
      });
    },
  });
}

function workoutMenu(w) {
  openSheet({
    label: 'Workout options',
    render: () => String(html`
      <div class="sheet-head"><span></span><h2>Workout</h2><button type="button" class="link-btn" data-close>Done</button></div>
      <p class="form-label">Date</p>
      <div class="field"><input type="date" id="w-date" value="${w.date}" max="${todayKey()}"></div>
      <ul class="list">
        <li class="row"><button type="button" class="row-main" data-do="rename"><span class="row-title">Rename</span></button></li>
        <li class="row"><button type="button" class="row-main" data-do="routine" ${w.entries.length ? '' : 'disabled'}>
          <span class="row-title">Save as a routine</span><span class="row-meta">Start these exercises with one tap next time</span></button></li>
      </ul>`),
    onMount(el, close) {
      el.querySelector('[data-close]').addEventListener('click', close);
      el.querySelector('#w-date').addEventListener('change', ev => {
        if (ev.target.value) store.updateWorkout(w.id, { date: ev.target.value });
      });
      el.addEventListener('click', ev => {
        const b = ev.target.closest('[data-do]');
        if (!b || b.disabled) return;
        close();
        if (b.dataset.do === 'rename') rename(w);
        if (b.dataset.do === 'routine') {
          const r = store.saveAsRoutine(w.id);
          toast(`Saved as routine “${r.name}”`);
        }
      });
    },
  });
}

async function rename(w) {
  const name = await promptSheet({ title: 'Rename workout', value: w.name, placeholder: 'Push day' });
  if (name?.trim()) store.updateWorkout(w.id, { name });
}

/* ---------- The view ---------- */

export default {
  title: 'Workout',

  render(main) {
    clearInterval(clock);
    const w = store.currentWorkout();
    main.innerHTML = w ? active(w) : idle();
    if (w && !store.isEditing()) {
      clock = setInterval(() => {
        const el = document.getElementById('elapsed');
        if (el) el.textContent = elapsedText(w);
      }, 15_000);
    }
  },

  leave() { clearInterval(clock); },

  actions: {
    start(btn) {
      store.startWorkout({ routineId: btn.dataset.routine ?? null });
      window.scrollTo(0, 0);
    },
    day(btn) { openDay(btn.dataset.day); },
    async 'backup-now'() {
      toast('Preparing backup…');
      try {
        const res = await backupNow();
        if (res) toast(backupToast(res));
      } catch (err) {
        toast(`Backup failed: ${err.message}`);
      }
    },
    'backup-later'() { store.snoozeBackup(3); },
    rename() { rename(store.currentWorkout()); },
    'workout-menu'() { workoutMenu(store.currentWorkout()); },
    'add-ex'() {
      const w = store.currentWorkout();
      pickExercise({
        onPick: id => {
          store.addEntry(w.id, id);
          requestAnimationFrame(() => document.querySelector('.ex:last-of-type input')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
        },
      });
    },
    'ex-menu'(btn) {
      const w = store.currentWorkout();
      exerciseMenu(w, w.entries.find(e => e.id === btn.dataset.e));
    },
    'add-set'(btn) { store.addSet(store.currentWorkout().id, btn.dataset.e); },
    'remove-set'(btn) {
      const w = store.currentWorkout();
      const undo = store.removeSet(w.id, btn.dataset.e, btn.dataset.s);
      toast('Set removed', { action: 'Undo', onAction: undo });
    },
    tick(btn) {
      const w = store.currentWorkout();
      const { e, s } = btn.dataset;
      const res = store.toggleSet(w.id, e, s);
      if (res.missing) {
        this.rerender();
        const reps = document.querySelector(`input[data-f="reps"][data-s="${s}"]`);
        reps?.focus();
        reps?.closest('.set-row')?.classList.add('shake');
        toast('Type the reps first');
        return;
      }
      if (!res.done) return;
      buzz(10);
      document.querySelector(`.set-row[data-s="${s}"] .tick`)?.classList.add('pop');
      if (!store.isEditing()) startRest(store.getSettings().rest);
      if (res.pr) {
        toast(`New best on ${res.name}: ${setText(res.set)} ${unit()}`, { duration: 6000 });
        document.querySelector(`.set-row[data-s="${s}"]`)?.classList.add('pr');
      }
    },
    async finish() {
      const w = store.currentWorkout();
      const editing = store.isEditing();
      if (!store.hasLoggedSets(w)) {
        const ok = await confirmSheet({
          title: editing ? 'Delete this workout?' : 'Nothing logged yet',
          message: editing ? 'It has no sets with reps.' : 'No set has reps in it. Cancel this workout?',
          confirmLabel: editing ? 'Delete workout' : 'Cancel workout',
          danger: true,
        });
        if (ok) { stopRest(); store.deleteWorkout(w.id); }
        return;
      }
      stopRest();
      const { workout: done } = store.finishWorkout(w.id);
      if (editing) {
        toast('Changes saved');
        openDay(done.date);
      } else {
        toast(`Workout saved · ${plural(store.setCount(done), 'set')}, ${volText(store.volume(done))}`, { action: 'See it', onAction: () => openDay(done.date) });
      }
    },
    async discard() {
      const w = store.currentWorkout();
      const editing = store.isEditing();
      if (store.hasLoggedSets(w)) {
        const ok = await confirmSheet({
          title: editing ? 'Delete this workout?' : 'Cancel this workout?',
          message: editing ? 'It disappears from your calendar and charts.' : 'The sets you logged are thrown away.',
          confirmLabel: editing ? 'Delete' : 'Cancel workout',
          danger: true,
        });
        if (!ok) return;
      }
      stopRest();
      const undo = store.deleteWorkout(w.id);
      toast(editing ? 'Workout deleted' : 'Workout cancelled', { action: 'Undo', onAction: undo });
      if (editing) openDay(w.date);
    },
  },

  onInput(e) {
    const t = e.target;
    const w = store.currentWorkout();
    if (!w) return;
    if (t.dataset.f) store.updateSet(w.id, t.dataset.e, t.dataset.s, t.dataset.f, t.value);
    else if (t.id === 'w-note') store.updateWorkout(w.id, { note: t.value }, { quiet: true });
  },

  // Enter jumps to the next box: weight → reps → RIR → next set's weight
  onKeydown(e) {
    if (e.key !== 'Enter' || !e.target.dataset?.f) return;
    e.preventDefault();
    const inputs = [...document.querySelectorAll('.set-row input')];
    const next = inputs[inputs.indexOf(e.target) + 1];
    if (next) next.focus();
    else e.target.blur();
  },
};
