/*
  Store: the app's data and every rule about it.

  Views never change data directly. They call an action here (startWorkout,
  toggleSet, finishWorkout…). Each action changes `state`, saves it, and tells
  everyone who subscribed, so the screen can redraw.

  Shape of the data:
    exercises: [{ id, name, muscle }]                 the library
    routines:  [{ id, name, items: [{ exerciseId, sets }] }]
    workouts:  [{
      id, date: 'YYYY-MM-DD', name, routineId,
      startedAt, finishedAt (ms; finishedAt null = still in progress), note,
      entries: [{ id, exerciseId, name, sets: [{ id, w, reps, rir, done }] }]
    }]
    photos:    [{ id, date, note, createdAt }]        the images are in IndexedDB (photos.js)
    weights:   { 'YYYY-MM-DD': body weight }
    editingId: a finished workout opened again for changes
    settings:  { theme, unit: 'kg' | 'lb', rest: seconds (0 = off) }

  Entries copy the exercise name, so renaming or deleting an exercise later
  never rewrites history.
*/

import { loadState, saveState } from './storage.js';
import { todayKey, addDays, fromKey, mondayIndex } from './dates.js';

export const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Glutes', 'Core', 'Other'];

const STARTER = [
  ['Bench press', 'Chest'], ['Incline dumbbell press', 'Chest'], ['Chest fly', 'Chest'],
  ['Overhead press', 'Shoulders'], ['Lateral raise', 'Shoulders'], ['Rear delt fly', 'Shoulders'],
  ['Pull-up', 'Back'], ['Barbell row', 'Back'], ['Lat pulldown', 'Back'], ['Seated cable row', 'Back'],
  ['Biceps curl', 'Arms'], ['Hammer curl', 'Arms'], ['Triceps pushdown', 'Arms'], ['Skull crusher', 'Arms'],
  ['Back squat', 'Legs'], ['Leg press', 'Legs'], ['Romanian deadlift', 'Legs'], ['Deadlift', 'Legs'],
  ['Leg curl', 'Legs'], ['Leg extension', 'Legs'], ['Calf raise', 'Legs'],
  ['Hip thrust', 'Glutes'], ['Bulgarian split squat', 'Glutes'],
  ['Cable crunch', 'Core'], ['Hanging leg raise', 'Core'],
];

const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'exercise';
export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

const listeners = new Set();
let state; // loaded at the very end of this file

function starterRoutines() {
  const r = (name, names) => ({ id: uid(), name, items: names.map(n => ({ exerciseId: slug(n), sets: 3 })) });
  return [
    r('Push', ['Bench press', 'Incline dumbbell press', 'Overhead press', 'Lateral raise', 'Triceps pushdown']),
    r('Pull', ['Pull-up', 'Barbell row', 'Lat pulldown', 'Rear delt fly', 'Biceps curl']),
    r('Legs', ['Back squat', 'Romanian deadlift', 'Leg press', 'Leg curl', 'Calf raise']),
  ];
}

function freshState() {
  return {
    version: 1,
    exercises: STARTER.map(([name, muscle]) => ({ id: slug(name), name, muscle })),
    routines: starterRoutines(),
    workouts: [], photos: [], weights: {}, editingId: null,
    // lastBackupAt / lastBackupWhere / backupSnoozeUntil: see "Backup" below
    settings: { theme: 'time', themeV: 2, unit: 'kg', rest: 120, startedOn: todayKey() },
  };
}

// Fills in anything missing, so older or hand-edited saves still load.
function migrate(saved) {
  const base = freshState();
  if (!saved || typeof saved !== 'object') return base;
  const list = (v, fallback = []) => (Array.isArray(v) ? v : fallback);
  return {
    ...base,
    ...saved,
    exercises: list(saved.exercises, base.exercises),
    routines: list(saved.routines, base.routines),
    workouts: list(saved.workouts),
    photos: list(saved.photos),
    weights: saved.weights && typeof saved.weights === 'object' ? saved.weights : {},
    settings: { ...base.settings, ...saved.settings },
  };
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// quiet: save without redrawing (used while typing, so the keyboard stays open)
function commit({ quiet = false } = {}) {
  saveState(state);
  listeners.forEach(fn => fn({ quiet }));
}

/* ---------- Numbers ---------- */

// "82,5" or "82.5" -> 82.5; blank -> null
export function num(value) {
  if (value === '' || value == null) return null;
  const n = parseFloat(String(value).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/*
  Estimated one-rep max. Epley's formula (w × (1 + reps/30)) counts the reps
  you did; adding reps in reserve counts the reps you *could* have done, so a
  set of 5 with 2 left in the tank is treated like a 7-rep max.
*/
export function e1rm(w, reps, rir = 0) {
  if (!w || !reps) return 0;
  const r = reps + (rir || 0);
  return r <= 1 ? w : w * (1 + r / 30);
}

export const doneSets = entry => entry.sets.filter(s => s.done && s.reps);
export const setE1rm = s => e1rm(s.w, s.reps, s.rir);
export const entryVolume = entry => doneSets(entry).reduce((t, s) => t + (s.w || 0) * s.reps, 0);
export const volume = w => w.entries.reduce((t, e) => t + entryVolume(e), 0);
export const setCount = w => w.entries.reduce((t, e) => t + doneSets(e).length, 0);

/* ---------- Reading ---------- */

export const getSettings = () => state.settings;
export const exercises = () => [...state.exercises].sort((a, b) => a.name.localeCompare(b.name));
export const exercise = id => state.exercises.find(e => e.id === id);
export const exName = (id, fallback) => exercise(id)?.name ?? fallback ?? 'Exercise';
export const routines = () => state.routines;
export const routine = id => state.routines.find(r => r.id === id);
export const workout = id => state.workouts.find(w => w.id === id);
export const activeWorkout = () => state.workouts.find(w => !w.finishedAt);
export const currentWorkout = () => (state.editingId && workout(state.editingId)) || activeWorkout() || null;
export const isEditing = () => !!(state.editingId && workout(state.editingId)?.finishedAt);

const newestFirst = (a, b) => b.date.localeCompare(a.date) || (b.finishedAt ?? 0) - (a.finishedAt ?? 0);
export const finishedWorkouts = () => state.workouts.filter(w => w.finishedAt).sort(newestFirst);
export const workoutsOn = key => finishedWorkouts().filter(w => w.date === key);

// The last finished session of an exercise, before `before` (a day key), skipping one workout
export function lastSession(exerciseId, { excludeId = null, before = '9999-12-31' } = {}) {
  for (const w of finishedWorkouts()) {
    if (w.id === excludeId || w.date > before) continue;
    const e = w.entries.find(x => x.exerciseId === exerciseId && doneSets(x).length);
    if (e) return { workout: w, sets: doneSets(e) };
  }
  return null;
}

// Every session of an exercise, oldest first: the numbers behind the Progress charts
export function exerciseHistory(exerciseId) {
  const out = [];
  for (const w of finishedWorkouts().reverse()) {
    for (const e of w.entries) {
      if (e.exerciseId !== exerciseId) continue;
      const sets = doneSets(e);
      if (!sets.length) continue;
      const best = sets.reduce((a, s) => (setE1rm(s) > setE1rm(a) ? s : a));
      const top = sets.reduce((a, s) => ((s.w || 0) > (a.w || 0) || ((s.w || 0) === (a.w || 0) && s.reps > a.reps) ? s : a));
      out.push({ date: w.date, workoutId: w.id, sets, best, top, e1rm: setE1rm(best), volume: entryVolume(e) });
    }
  }
  return out;
}

// Exercises you've actually done, most frequent first
export function loggedExercises() {
  const count = new Map();
  for (const w of finishedWorkouts()) {
    for (const e of w.entries) if (doneSets(e).length) count.set(e.exerciseId, (count.get(e.exerciseId) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, n, name: exName(id, findName(id)) }));
}
function findName(id) {
  for (const w of state.workouts) for (const e of w.entries) if (e.exerciseId === id) return e.name;
  return null;
}

// Best estimated 1RM of an exercise in every finished workout except one
function bestE1rm(exerciseId, excludeId) {
  let best = 0;
  for (const w of state.workouts) {
    if (!w.finishedAt || w.id === excludeId) continue;
    for (const e of w.entries) if (e.exerciseId === exerciseId) for (const s of doneSets(e)) best = Math.max(best, setE1rm(s));
  }
  return best;
}

// Weeks in a row (Monday–Sunday) with at least one workout. This week counts once it has one.
const weekOf = key => addDays(key, -mondayIndex(key));
export function weekStreak() {
  const weeks = new Set(finishedWorkouts().map(w => weekOf(w.date)));
  let wk = weekOf(todayKey());
  if (!weeks.has(wk)) wk = addDays(wk, -7);
  let n = 0;
  while (weeks.has(wk)) { n++; wk = addDays(wk, -7); }
  return n;
}
export const thisWeek = () => {
  const start = weekOf(todayKey());
  return finishedWorkouts().filter(w => w.date >= start && w.date <= addDays(start, 6));
};

/* ---------- Workouts ---------- */

function newSet() { return { id: uid(), w: null, reps: null, rir: null, done: false }; }

function makeEntry(exerciseId, count, date) {
  const last = lastSession(exerciseId, { before: date });
  const n = Math.max(1, count ?? last?.sets.length ?? 3);
  return { id: uid(), exerciseId, name: exName(exerciseId), sets: Array.from({ length: n }, newSet) };
}

function defaultName() {
  const h = new Date().getHours();
  return h < 12 ? 'Morning workout' : h < 17 ? 'Afternoon workout' : 'Evening workout';
}

/*
  past: log a workout for an earlier day. It's saved as finished straight
  away (at noon that day) and opened for editing.
*/
export function startWorkout({ routineId = null, date = todayKey(), past = false } = {}) {
  const active = activeWorkout();
  if (active && !past) return active;
  const r = routine(routineId);
  const w = {
    id: uid(), date, name: r?.name ?? (past ? 'Workout' : defaultName()), routineId: r?.id ?? null,
    startedAt: past ? null : Date.now(), finishedAt: past ? fromKey(date).getTime() + 12 * 3600e3 : null, note: '',
    entries: r ? r.items.filter(i => exercise(i.exerciseId)).map(i => makeEntry(i.exerciseId, i.sets, date)) : [],
  };
  state.workouts.push(w);
  if (past) state.editingId = w.id;
  commit();
  return w;
}

function findSet(wid, eid, sid) {
  const w = workout(wid);
  const e = w?.entries.find(x => x.id === eid);
  const s = e?.sets.find(x => x.id === sid);
  return { w, e, s };
}

export function addEntry(wid, exerciseId) {
  const w = workout(wid);
  if (!w) return;
  w.entries.push(makeEntry(exerciseId, null, w.date));
  commit();
}

// Returns an undo function
export function removeEntry(wid, eid) {
  const w = workout(wid);
  const i = w.entries.findIndex(e => e.id === eid);
  if (i < 0) return () => {};
  const [gone] = w.entries.splice(i, 1);
  commit();
  return () => { w.entries.splice(i, 0, gone); commit(); };
}

// Swap the exercise but keep the number of sets (any typed numbers are cleared)
export function replaceEntry(wid, eid, exerciseId) {
  const w = workout(wid);
  const i = w?.entries.findIndex(e => e.id === eid) ?? -1;
  if (i < 0) return;
  w.entries[i] = makeEntry(exerciseId, w.entries[i].sets.length, w.date);
  commit();
}

export function moveEntry(wid, eid, dir) {
  const w = workout(wid);
  const i = w.entries.findIndex(e => e.id === eid);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= w.entries.length) return;
  [w.entries[i], w.entries[j]] = [w.entries[j], w.entries[i]];
  commit();
}

export function addSet(wid, eid) {
  const { e } = findSet(wid, eid);
  if (!e) return;
  e.sets.push(newSet());
  commit();
}

export function removeSet(wid, eid, sid) {
  const { e, s } = findSet(wid, eid, sid);
  if (!s) return () => {};
  const i = e.sets.indexOf(s);
  e.sets.splice(i, 1);
  commit();
  return () => { e.sets.splice(i, 0, s); commit(); };
}

export function updateSet(wid, eid, sid, field, value) {
  const { s } = findSet(wid, eid, sid);
  if (!s || !['w', 'reps', 'rir'].includes(field)) return;
  let v = num(value);
  if (v != null && field !== 'w') v = Math.round(v);
  if (field === 'rir' && v != null) v = Math.min(v, 10);
  s[field] = v;
  // Clearing the reps of a ticked set un-ticks it: a set without reps isn't a set
  if (field === 'reps' && v == null && s.done) { s.done = false; commit(); return; }
  commit({ quiet: true });
}

/*
  Ticking a set. Blank weight/reps are filled from the same set last session
  (the grey numbers), or from the set above. Reps in reserve are never guessed.
  Returns { done, missing, pr }.
*/
export function toggleSet(wid, eid, sid) {
  const { w, e, s } = findSet(wid, eid, sid);
  if (!s) return { done: false };
  if (s.done) { s.done = false; commit(); return { done: false }; }

  const i = e.sets.indexOf(s);
  const prev = lastSession(e.exerciseId, { excludeId: w.id, before: w.date })?.sets ?? [];
  const above = e.sets[i - 1];
  const src = prev[i] ?? (above?.reps ? above : prev[prev.length - 1]);
  if (s.w == null && src?.w != null) s.w = src.w;
  if (s.reps == null && src?.reps) s.reps = src.reps;
  if (!s.reps) { commit({ quiet: true }); return { done: false, missing: true }; }

  s.done = true;
  const before = bestE1rm(e.exerciseId, w.id);
  // A PR only counts against earlier sets, and against sets ticked earlier today
  const today = e.sets.filter(x => x !== s && x.done && x.reps).reduce((m, x) => Math.max(m, setE1rm(x)), 0);
  const pr = before > 0 && setE1rm(s) > Math.max(before, today) + 0.01;
  commit();
  return { done: true, pr, set: s, name: e.name };
}

export const hasLoggedSets = w => w.entries.some(e => e.sets.some(s => s.reps));

// Keeps every set with reps (ticked or not), drops empty ones. Returns { empty } or { workout }.
export function finishWorkout(wid) {
  const w = workout(wid);
  if (!w) return { empty: true };
  if (!hasLoggedSets(w)) return { empty: true };
  for (const e of w.entries) {
    e.sets = e.sets.filter(s => s.reps);
    e.sets.forEach(s => { s.done = true; });
  }
  w.entries = w.entries.filter(e => e.sets.length);
  if (!w.finishedAt) w.finishedAt = Date.now();
  if (state.editingId === wid) state.editingId = null;
  commit();
  return { workout: w };
}

// Deletes a workout (cancel, discard or delete). Returns an undo function.
export function deleteWorkout(wid) {
  const i = state.workouts.findIndex(w => w.id === wid);
  if (i < 0) return () => {};
  const [gone] = state.workouts.splice(i, 1);
  const wasEditing = state.editingId === wid;
  if (wasEditing) state.editingId = null;
  commit();
  return () => { state.workouts.splice(i, 0, gone); if (wasEditing) state.editingId = wid; commit(); };
}

export function editWorkout(wid) {
  if (!workout(wid)) return;
  state.editingId = wid;
  commit();
}

export function updateWorkout(wid, patch, { quiet = false } = {}) {
  const w = workout(wid);
  if (!w) return;
  if (typeof patch.name === 'string') w.name = patch.name.trim() || w.name;
  if (typeof patch.note === 'string') w.note = patch.note;
  if (/^\d{4}-\d\d-\d\d$/.test(patch.date ?? '')) w.date = patch.date;
  commit({ quiet });
}

export function saveAsRoutine(wid) {
  const w = workout(wid);
  const items = w.entries.filter(e => exercise(e.exerciseId)).map(e => ({ exerciseId: e.exerciseId, sets: Math.max(1, e.sets.length) }));
  const r = { id: uid(), name: w.name, items };
  state.routines.push(r);
  w.routineId = r.id;
  commit();
  return r;
}

/* ---------- Exercises and routines ---------- */

export function createExercise(name, muscle = 'Other') {
  const n = name.trim();
  if (!n) return null;
  const same = state.exercises.find(e => e.name.toLowerCase() === n.toLowerCase());
  if (same) return same.id;
  let id = slug(n);
  while (exercise(id)) id = `${slug(n)}-${uid().slice(0, 3)}`;
  state.exercises.push({ id, name: n, muscle: MUSCLES.includes(muscle) ? muscle : 'Other' });
  commit();
  return id;
}

export function updateExercise(id, { name, muscle }) {
  const e = exercise(id);
  if (!e) return;
  if (name?.trim()) e.name = name.trim();
  if (MUSCLES.includes(muscle)) e.muscle = muscle;
  // Keep the copy in an unfinished workout up to date too
  for (const w of state.workouts) if (!w.finishedAt || w.id === state.editingId) for (const x of w.entries) if (x.exerciseId === id) x.name = e.name;
  commit();
}

// Past workouts keep their copy of the name. Routines just lose the exercise.
export function deleteExercise(id) {
  state.exercises = state.exercises.filter(e => e.id !== id);
  state.routines.forEach(r => { r.items = r.items.filter(i => i.exerciseId !== id); });
  commit();
}

export const timesDone = id => finishedWorkouts().filter(w => w.entries.some(e => e.exerciseId === id)).length;

export function createRoutine(name, items = []) {
  const r = { id: uid(), name: name.trim() || 'New routine', items };
  state.routines.push(r);
  commit();
  return r.id;
}

export function updateRoutine(id, { name, items }) {
  const r = routine(id);
  if (!r) return;
  if (name?.trim()) r.name = name.trim();
  if (Array.isArray(items)) r.items = items.map(i => ({ exerciseId: i.exerciseId, sets: Math.max(1, Math.min(12, i.sets | 0)) }));
  commit();
}

export function deleteRoutine(id) {
  const i = state.routines.findIndex(r => r.id === id);
  if (i < 0) return () => {};
  const [gone] = state.routines.splice(i, 1);
  commit();
  return () => { state.routines.splice(i, 0, gone); commit(); };
}

export function moveRoutine(id, dir) {
  const i = state.routines.findIndex(r => r.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= state.routines.length) return;
  [state.routines[i], state.routines[j]] = [state.routines[j], state.routines[i]];
  commit();
}

/* ---------- Photos and body weight ---------- */

export const photos = () => [...state.photos].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
export const photosOn = key => photos().filter(p => p.date === key);
export const photo = id => state.photos.find(p => p.id === id);

export function addPhoto({ id, date, note = '' }) {
  state.photos.push({ id, date, note, createdAt: Date.now() });
  commit();
}

export function updatePhoto(id, patch, { quiet = false } = {}) {
  const p = photo(id);
  if (!p) return;
  if (typeof patch.note === 'string') p.note = patch.note;
  if (/^\d{4}-\d\d-\d\d$/.test(patch.date ?? '')) p.date = patch.date;
  commit({ quiet });
}

export function removePhoto(id) {
  state.photos = state.photos.filter(p => p.id !== id);
  commit();
}

export const weights = () => Object.entries(state.weights).sort((a, b) => a[0].localeCompare(b[0])).map(([date, value]) => ({ date, value }));
export const weightOn = key => state.weights[key] ?? null;

export function setWeight(key, value) {
  const v = num(value);
  if (v == null || v === 0) delete state.weights[key];
  else state.weights[key] = v;
  commit({ quiet: true });
}

/* ---------- Settings, backup, sample data ---------- */

export function setSetting(key, value) {
  state.settings[key] = value;
  commit();
}

export const exportState = () => JSON.parse(JSON.stringify(state));

// Backup bookkeeping belongs to this device, not to the file being restored
const DEVICE_KEYS = ['lastBackupAt', 'lastBackupWhere', 'backupSnoozeUntil', 'startedOn'];

export function importState(data, { keepDevice = true } = {}) {
  const keep = Object.fromEntries(DEVICE_KEYS.filter(k => k in state.settings).map(k => [k, state.settings[k]]));
  state = migrate(data);
  if (keepDevice) Object.assign(state.settings, keep);
  state.editingId = null;
  commit();
}

/* ---------- Backup reminders ---------- */

const DAY_MS = 864e5;
const hasOwnHistory = () => state.workouts.some(w => w.finishedAt && !w.sample) || state.photos.length > 0;

// Time for the weekly "back up your data" card? Only once there's something worth saving.
export function backupDue(at = Date.now()) {
  const s = state.settings;
  if (!hasOwnHistory()) return false;
  if (s.backupSnoozeUntil && at < s.backupSnoozeUntil) return false;
  const since = s.lastBackupAt ?? fromKey(s.startedOn ?? todayKey()).getTime();
  return at - since >= 7 * DAY_MS;
}

// where: 'folder' | 'download' | 'share'
export function markBackedUp(where, at = Date.now()) {
  Object.assign(state.settings, { lastBackupAt: at, lastBackupWhere: where });
  delete state.settings.backupSnoozeUntil;
  commit();
}

export function snoozeBackup(days = 3, at = Date.now()) {
  state.settings.backupSnoozeUntil = at + days * DAY_MS;
  commit();
}

export const hasSample = () => state.workouts.some(w => w.sample);

export function removeSample() {
  state.workouts = state.workouts.filter(w => !w.sample);
  for (const k of state.sampleWeights ?? []) delete state.weights[k];
  delete state.sampleWeights;
  commit();
}

/*
  Six weeks of Push / Pull / Legs (Mon, Wed, Fri) with slowly rising weights,
  so the calendar and charts have something to show. Marked sample: true so
  "Remove sample history" can take exactly these out again.
*/
export function addSample() {
  const base = {
    'bench-press': [60, 8], 'incline-dumbbell-press': [22, 10], 'overhead-press': [37.5, 8], 'lateral-raise': [8, 14], 'triceps-pushdown': [25, 12],
    'pull-up': [0, 7], 'barbell-row': [55, 8], 'lat-pulldown': [50, 10], 'rear-delt-fly': [7, 15], 'biceps-curl': [12, 10],
    'back-squat': [80, 6], 'romanian-deadlift': [70, 8], 'leg-press': [140, 10], 'leg-curl': [35, 12], 'calf-raise': [60, 12],
  };
  const today = todayKey();
  const monday = addDays(today, -mondayIndex(today));
  const rs = state.routines.filter(r => ['Push', 'Pull', 'Legs'].includes(r.name));
  const plan = rs.length === 3 ? rs : starterRoutines();
  const added = [];
  for (let week = 6; week >= 1; week--) {
    [0, 2, 4].forEach((dayOffset, k) => {
      const date = addDays(monday, -7 * week + dayOffset);
      const r = plan[k];
      const step = 6 - week; // 0 … 5: weights creep up each week
      const start = fromKey(date).getTime() + 18 * 3600e3;
      const entries = r.items.filter(i => base[i.exerciseId]).map(i => {
        const [w0, reps] = base[i.exerciseId];
        const inc = w0 >= 50 ? 2.5 : w0 >= 20 ? 1 : w0 > 0 ? 0.5 : 0;
        const w = w0 + inc * step;
        return {
          id: uid(), exerciseId: i.exerciseId, name: exName(i.exerciseId),
          sets: [0, 1, 2].map(j => ({ id: uid(), w, reps: Math.max(1, reps - (j === 2 ? 1 : 0) + (w0 === 0 ? Math.floor(step / 2) : 0)), rir: [3, 2, 1][j], done: true })),
        };
      });
      added.push({ id: uid(), date, name: r.name, routineId: r.id, startedAt: start, finishedAt: start + (55 + k * 5) * 60e3, note: '', entries, sample: true });
    });
  }
  state.workouts.push(...added);
  state.sampleWeights = [];
  for (let d = 42; d >= 0; d -= 3) {
    const key = addDays(today, -d);
    if (state.weights[key] == null) { state.weights[key] = Math.round((78.6 - (42 - d) * 0.03 + ((d * 7) % 5) * 0.12) * 10) / 10; state.sampleWeights.push(key); }
  }
  commit();
  return added.length;
}

// Test hook: start from a clean slate (only used by tests/)
export function _reset(data) { state = migrate(data ?? null); }

state = migrate(loadState());
