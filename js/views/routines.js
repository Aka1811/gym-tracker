/*
  Routines: the workouts you repeat (Push, Pull, Legs…), each a list of
  exercises with how many sets. Below: the exercise library, then settings
  (theme, units, rest timer, backup, sample data, install).
*/
import * as store from '../store.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { openSheet, confirmSheet } from '../ui/sheet.js';
import { pickExercise, promptSheet } from './picker.js';
import { backupNow, backupToast, readBackup, restore, canUseFolder, chooseFolder, forgetFolder, getFolder, lastBackupText } from '../backup.js';
import { installState, promptInstall, onInstallChange } from '../pwa.js';
import { storageProtected, protectStorage } from '../storage.js';
import { plural } from '../format.js';
import { themeButton } from '../ui/theme.js';
import { go } from '../nav.js';

const THEMES = [['time', 'By time'], ['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];
const RESTS = [[0, 'Off'], [60, '1 min'], [90, '1:30'], [120, '2 min'], [180, '3 min']];

let showAllExercises = false;
let protectedNow = false;
let folderName = null;
storageProtected().then(v => { protectedNow = v; });
getFolder().then(f => { folderName = f?.name ?? null; });

function backupMeta() {
  const last = lastBackupText();
  if (last === 'never') return 'You haven’t made a backup yet';
  const where = { folder: 'to your folder', share: 'shared', download: 'downloaded' }[store.getSettings().lastBackupWhere] ?? '';
  return `Last backup ${last}${where ? `, ${where}` : ''}`;
}

/* ---------- Routine editor ---------- */

function editRoutine(id) {
  const r = store.routine(id);
  const draft = { name: r.name, items: r.items.map(i => ({ ...i })) };

  const body = () => String(html`
    ${draft.items.length ? html`
      <ul class="list">${draft.items.map((it, i) => html`
        <li class="row r-item">
          <div class="row-main static"><span class="row-title">${store.exName(it.exerciseId)}</span><span class="row-meta">${store.exercise(it.exerciseId)?.muscle ?? ''}</span></div>
          <div class="stepper" role="group" aria-label="Sets">
            <button type="button" data-step="-1" data-i="${i}" aria-label="One set fewer">−</button>
            <span>${plural(it.sets, 'set')}</span>
            <button type="button" data-step="1" data-i="${i}" aria-label="One set more">+</button>
          </div>
          <button type="button" class="icon-btn small" data-up="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>${icon.up}</button>
          <button type="button" class="icon-btn small danger" data-del="${i}" aria-label="Remove">${icon.x}</button>
        </li>`)}</ul>` : html`<p class="form-hint">No exercises yet.</p>`}
    <button type="button" class="btn secondary block add-ex" data-add>${icon.plus} Add exercise</button>`);

  openSheet({
    label: 'Edit routine',
    render: () => String(html`
      <div class="sheet-head">
        <button type="button" class="link-btn" data-close>Cancel</button>
        <h2>Edit routine</h2>
        <button type="button" class="link-btn strong" data-save>Save</button>
      </div>
      <div class="field"><input id="r-name" value="${draft.name}" placeholder="Routine name" autocomplete="off" aria-label="Routine name"></div>
      <div class="r-body"></div>
      <button type="button" class="btn danger block" data-delete>${icon.trash} Delete routine</button>`),
    onMount(el, close) {
      const box = el.querySelector('.r-body');
      const redraw = () => { box.innerHTML = body(); };
      redraw();
      el.querySelector('#r-name').addEventListener('input', e => { draft.name = e.target.value; });
      el.querySelector('[data-close]').addEventListener('click', close);
      el.querySelector('[data-save]').addEventListener('click', () => {
        store.updateRoutine(id, draft);
        close();
        toast('Routine saved');
      });
      el.querySelector('[data-delete]').addEventListener('click', () => {
        close();
        const undo = store.deleteRoutine(id);
        toast(`“${r.name}” deleted`, { action: 'Undo', onAction: undo });
      });
      box.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        if (b.dataset.step) {
          const it = draft.items[b.dataset.i];
          it.sets = Math.max(1, Math.min(12, it.sets + Number(b.dataset.step)));
        } else if (b.dataset.up) {
          const i = Number(b.dataset.up);
          [draft.items[i - 1], draft.items[i]] = [draft.items[i], draft.items[i - 1]];
        } else if (b.dataset.del) {
          draft.items.splice(Number(b.dataset.del), 1);
        } else if ('add' in b.dataset) {
          pickExercise({ onPick: exerciseId => { draft.items.push({ exerciseId, sets: 3 }); redraw(); } });
          return;
        }
        redraw();
      });
    },
  });
}

/* ---------- Exercise editor ---------- */

function editExercise(id) {
  const ex = store.exercise(id);
  let muscle = ex.muscle;
  const n = store.timesDone(id);
  openSheet({
    label: 'Edit exercise',
    render: () => String(html`
      <div class="sheet-head">
        <button type="button" class="link-btn" data-close>Cancel</button>
        <h2>Exercise</h2>
        <button type="button" class="link-btn strong" data-save>Save</button>
      </div>
      <div class="field"><input id="x-name" value="${ex.name}" autocomplete="off" aria-label="Exercise name"></div>
      <p class="form-label">Muscle group</p>
      <div class="chips">${store.MUSCLES.map(m => html`<button type="button" class="chip" data-m="${m}" aria-pressed="${m === muscle}">${m}</button>`)}</div>
      <p class="form-hint">${n ? `In ${plural(n, 'workout')}. Deleting it keeps those workouts as they are.` : 'Not used in any workout yet.'}</p>
      <button type="button" class="btn danger block" data-delete>${icon.trash} Delete exercise</button>`),
    onMount(el, close) {
      el.querySelector('[data-close]').addEventListener('click', close);
      el.querySelectorAll('[data-m]').forEach(c => c.addEventListener('click', () => {
        muscle = c.dataset.m;
        el.querySelectorAll('[data-m]').forEach(x => x.setAttribute('aria-pressed', String(x === c)));
      }));
      el.querySelector('[data-save]').addEventListener('click', () => {
        store.updateExercise(id, { name: el.querySelector('#x-name').value, muscle });
        close();
      });
      el.querySelector('[data-delete]').addEventListener('click', async () => {
        const ok = await confirmSheet({ title: `Delete ${ex.name}?`, message: 'It is removed from the library and from your routines. Past workouts keep it.', confirmLabel: 'Delete', danger: true });
        if (!ok) return;
        close();
        store.deleteExercise(id);
        toast(`${ex.name} deleted`);
      });
    },
  });
}

/* ---------- Screen ---------- */

export default {
  title: 'Routines',

  render(main) {
    const s = store.getSettings();
    const exs = store.exercises();
    const groups = store.MUSCLES.map(m => [m, exs.filter(e => e.muscle === m)]).filter(([, l]) => l.length);
    const shown = showAllExercises ? groups : groups.slice(0, 2);
    const install = installState();
    const hasHistory = store.finishedWorkouts().some(w => !w.sample);

    main.innerHTML = html`
      <header class="top"><div><p class="eyebrow">${plural(store.routines().length, 'routine')} · ${plural(exs.length, 'exercise')}</p><h1>Routines</h1></div>
        <div class="top-btns">${themeButton()}</div></header>

      <ul class="list">
        ${store.routines().map((r, i) => html`
          <li class="row">
            <span class="lead-ic">${icon.dumbbell}</span>
            <button type="button" class="row-main" data-action="edit-routine" data-id="${r.id}">
              <span class="row-title">${r.name}</span>
              <span class="row-meta">${r.items.length ? `${plural(r.items.length, 'exercise')} · ${plural(r.items.reduce((t, x) => t + x.sets, 0), 'set')}` : 'Empty'}</span>
            </button>
            <button type="button" class="icon-btn small" data-action="move-routine" data-id="${r.id}" aria-label="Move ${r.name} up" ${i ? '' : 'disabled'}>${icon.up}</button>
          </li>`)}
        <li class="row link"><button type="button" class="row-main" data-action="new-routine"><span class="row-title">${icon.plus} New routine</span></button></li>
      </ul>

      <h2 class="section-label">Exercises <small><button type="button" class="link-btn" data-action="new-exercise">${icon.plus} New</button></small></h2>
      ${shown.map(([m, list]) => html`
        <p class="form-label">${m}</p>
        <ul class="list">${list.map(e => html`
          <li class="row"><button type="button" class="row-main" data-action="edit-exercise" data-id="${e.id}"><span class="row-title">${e.name}</span></button></li>`)}</ul>`)}
      ${groups.length > 2 ? html`<div class="stack-btns"><button type="button" class="link-btn" data-action="all-exercises">${showAllExercises ? 'Show fewer' : `Show all ${exs.length} exercises`}</button></div>` : ''}

      <h2 class="section-label">Settings</h2>
      <p class="form-label">Appearance</p>
      <div class="segmented" role="group" aria-label="Theme">${THEMES.map(([k, l]) => html`<button type="button" data-action="theme" data-v="${k}" aria-pressed="${s.theme === k}">${l}</button>`)}</div>
      <p class="form-label">Weight unit</p>
      <div class="segmented" role="group" aria-label="Weight unit">${['kg', 'lb'].map(k => html`<button type="button" data-action="unit" data-v="${k}" aria-pressed="${s.unit === k}">${k}</button>`)}</div>
      <p class="form-label">Rest timer after each set</p>
      <div class="segmented" role="group" aria-label="Rest timer">${RESTS.map(([k, l]) => html`<button type="button" data-action="rest" data-v="${k}" aria-pressed="${s.rest === k}">${l}</button>`)}</div>

      <h2 class="section-label">Your data</h2>
      <ul class="list">
        <li class="row"><span class="lead-ic">${icon.download}</span><button type="button" class="row-main" data-action="backup">
          <span class="row-title">Back up now</span><span class="row-meta">${backupMeta()}</span></button></li>
        ${canUseFolder() ? html`<li class="row"><span class="lead-ic">${icon.folder}</span><button type="button" class="row-main" data-action="choose-folder">
          <span class="row-title">${folderName ? `Backup folder: ${folderName}` : 'Choose a backup folder'}</span>
          <span class="row-meta">${folderName ? 'A copy goes there by itself once a day. Tap to change.' : 'Saves a copy there by itself once a day. Pick one inside OneDrive for a cloud copy.'}</span></button>
          ${folderName ? html`<button type="button" class="link-btn small-link" data-action="forget-folder">Stop</button>` : ''}</li>` : ''}
        <li class="row"><span class="lead-ic">${icon.upload}</span><button type="button" class="row-main" data-action="restore">
          <span class="row-title">Restore from a backup</span><span class="row-meta">Replaces what's on this device. You can undo right after.</span></button></li>
        ${protectedNow ? '' : html`<li class="row"><span class="lead-ic">${icon.sparkle}</span><button type="button" class="row-main" data-action="protect">
          <span class="row-title">Protect storage</span><span class="row-meta">Ask the browser not to clear your log and photos</span></button></li>`}
        ${store.hasSample() ? html`<li class="row danger"><span class="lead-ic">${icon.trash}</span><button type="button" class="row-main" data-action="remove-sample">
          <span class="row-title">Remove sample history</span></button></li>`
          : hasHistory ? '' : html`<li class="row"><span class="lead-ic">${icon.chart}</span><button type="button" class="row-main" data-action="add-sample">
          <span class="row-title">Try it with sample history</span><span class="row-meta">6 weeks of Push / Pull / Legs, removable later</span></button></li>`}
        ${install === 'prompt' ? html`<li class="row link"><span class="lead-ic">${icon.download}</span><button type="button" class="row-main" data-action="install"><span class="row-title">Install the app</span></button></li>` : ''}
      </ul>
      ${install === 'ios' ? html`<p class="lead install-hint">To install on iPhone: Share button → Add to Home Screen.</p>` : ''}
      <p class="lead data-hint">Everything is saved in this browser on this device only. A weekly backup keeps it safe if the browser is ever cleared: the Workout screen reminds you when one is due. Changing kg ↔ lb relabels your numbers; it doesn't convert them.</p>`;
  },

  actions: {
    'edit-routine'(b) { editRoutine(b.dataset.id); },
    'move-routine'(b) { store.moveRoutine(b.dataset.id, -1); },
    async 'new-routine'() {
      const name = await promptSheet({ title: 'New routine', placeholder: 'Upper body', saveLabel: 'Create' });
      if (name == null) return;
      editRoutine(store.createRoutine(name));
    },
    async 'new-exercise'() {
      const name = await promptSheet({ title: 'New exercise', placeholder: 'Cable lateral raise', saveLabel: 'Next' });
      if (!name?.trim()) return;
      editExercise(store.createExercise(name));
    },
    'edit-exercise'(b) { editExercise(b.dataset.id); },
    'all-exercises'() { showAllExercises = !showAllExercises; this.rerender(); },
    theme(b) { store.setSetting('theme', b.dataset.v); },
    unit(b) { store.setSetting('unit', b.dataset.v); },
    rest(b) { store.setSetting('rest', Number(b.dataset.v)); },
    async backup() {
      toast('Preparing backup…');
      try {
        const res = await backupNow();
        if (res) toast(backupToast(res));
      } catch (err) {
        console.warn(err);
        toast(`Backup failed: ${err.message}`);
      }
    },
    async 'choose-folder'() {
      try {
        const dir = await chooseFolder();
        folderName = dir.name;
        const res = await backupNow(); // first copy right away
        toast(res ? `Saved to “${dir.name}”. A copy goes there once a day.` : `Backups will go to “${dir.name}”`);
      } catch (err) {
        if (err.name !== 'AbortError') toast(`Couldn't use that folder: ${err.message}`);
      }
      this.rerender();
    },
    async 'forget-folder'() {
      await forgetFolder();
      folderName = null;
      toast('Backup folder removed. Your files in it stay.');
      this.rerender();
    },
    restore() {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      input.addEventListener('change', async () => {
        const file = input.files[0];
        if (!file) return;
        let data;
        try { data = await readBackup(file); } catch (err) { toast(err.message || "Couldn't read that file"); return; }
        const n = data.state.workouts?.length ?? 0;
        const ok = await confirmSheet({
          title: 'Replace everything on this device?',
          message: `The backup has ${plural(n, 'workout')} and ${plural((data.state.photos ?? []).length, 'photo')}. What's here now is replaced. You can undo right after.`,
          confirmLabel: 'Restore', danger: true,
        });
        if (!ok) return;
        toast('Restoring…', { duration: 30000 });
        try {
          const res = await restore(data);
          toast(`Restored ${plural(res.workouts, 'workout')} and ${plural(res.photos, 'photo')}`, {
            action: 'Undo',
            duration: 12000,
            onAction: async () => { await res.undo(); toast('Restore undone'); },
          });
        } catch (err) {
          console.warn(err);
          toast("Couldn't restore that backup. Nothing was changed.");
        }
      });
      input.click();
    },
    async protect() {
      protectedNow = await protectStorage();
      toast(protectedNow ? 'Storage protected' : 'The browser said no. Installing the app usually allows it.');
      this.rerender();
    },
    'add-sample'() {
      const n = store.addSample();
      toast(`Added ${plural(n, 'sample workout')}`, { action: 'See calendar', onAction: () => go('calendar') });
    },
    async 'remove-sample'() {
      const ok = await confirmSheet({ title: 'Remove sample history?', message: 'Your own workouts stay.', confirmLabel: 'Remove', danger: true });
      if (ok) { store.removeSample(); toast('Sample history removed'); }
    },
    async install() { await promptInstall(); this.rerender(); },
  },
};

onInstallChange(() => { if (location.hash === '#routines') go('routines'); });
