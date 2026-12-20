/*
  "Add exercise" sheet: search the library, filter by muscle, or create a
  new exercise from what you typed. Calls onPick(exerciseId) and closes.
*/
import * as store from '../store.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet } from '../ui/sheet.js';

export function pickExercise({ title = 'Add exercise', onPick }) {
  let query = '';
  let muscle = 'All';

  const listHtml = () => {
    const q = query.trim().toLowerCase();
    const all = store.exercises().filter(e => (muscle === 'All' || e.muscle === muscle) && (!q || e.name.toLowerCase().includes(q)));
    const exact = store.exercises().some(e => e.name.toLowerCase() === q);
    const groups = store.MUSCLES.map(m => [m, all.filter(e => e.muscle === m)]).filter(([, list]) => list.length);
    return String(html`
      ${q && !exact ? html`
        <ul class="list"><li class="row link"><button type="button" class="row-main" data-create>
          <span class="row-title">Create “${query.trim()}”</span>
          <span class="row-meta">New exercise · ${muscle === 'All' ? 'Other' : muscle}</span>
        </button></li></ul>` : ''}
      ${groups.map(([m, list]) => html`
        <p class="form-label">${m}</p>
        <ul class="list">${list.map(e => html`
          <li class="row"><button type="button" class="row-main" data-pick="${e.id}">
            <span class="row-title">${e.name}</span>
          </button></li>`)}</ul>`)}
      ${!groups.length && !q ? html`<p class="form-hint">No exercises here yet.</p>` : ''}`);
  };

  openSheet({
    label: title,
    render: () => String(html`
      <div class="sheet-head">
        <button type="button" class="link-btn" data-close>Cancel</button>
        <h2>${title}</h2>
        <span></span>
      </div>
      <div class="field search-field">${icon.search}<input id="ex-search" type="search" placeholder="Search or type a new name" autocomplete="off" enterkeyhint="done"></div>
      <div class="chips scroll-chips" role="group" aria-label="Muscle group">
        ${['All', ...store.MUSCLES].map(m => html`<button type="button" class="chip" data-muscle="${m}" aria-pressed="${m === muscle}">${m}</button>`)}
      </div>
      <div class="pick-list"></div>`),
    onMount(el, close) {
      const box = el.querySelector('.pick-list');
      const input = el.querySelector('#ex-search');
      const redraw = () => { box.innerHTML = listHtml(); };
      redraw();
      el.querySelector('[data-close]').addEventListener('click', close);
      input.addEventListener('input', () => { query = input.value; redraw(); });
      input.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        (box.querySelector('[data-create]') ?? box.querySelector('[data-pick]'))?.click();
      });
      el.addEventListener('click', e => {
        const chip = e.target.closest('[data-muscle]');
        if (chip) {
          muscle = chip.dataset.muscle;
          el.querySelectorAll('[data-muscle]').forEach(c => c.setAttribute('aria-pressed', String(c === chip)));
          redraw();
          return;
        }
        const pick = e.target.closest('[data-pick]');
        if (pick) { close(); onPick(pick.dataset.pick); return; }
        if (e.target.closest('[data-create]')) {
          const id = store.createExercise(query, muscle === 'All' ? 'Other' : muscle);
          close();
          if (id) onPick(id);
        }
      });
      // Desktop: type right away. Phones: don't pop the keyboard over the list.
      if (matchMedia('(min-width: 700px)').matches) input.focus();
    },
  });
}

// A one-field sheet (replaces window.prompt). Resolves to the text, or null on cancel.
export function promptSheet({ title, value = '', placeholder = '', saveLabel = 'Save', type = 'text' }) {
  return new Promise(resolve => {
    let answer = null;
    openSheet({
      label: title,
      render: () => String(html`
        <form class="prompt-form">
          <div class="sheet-head">
            <button type="button" class="link-btn" data-close>Cancel</button>
            <h2>${title}</h2>
            <button type="submit" class="link-btn strong">${saveLabel}</button>
          </div>
          <div class="field"><input id="prompt-input" type="${type}" value="${value}" placeholder="${placeholder}" autocomplete="off"></div>
        </form>`),
      onMount(el, close) {
        const input = el.querySelector('#prompt-input');
        el.querySelector('[data-close]').addEventListener('click', close);
        el.querySelector('form').addEventListener('submit', e => {
          e.preventDefault();
          answer = input.value;
          close();
        });
        input.focus();
        if (type === 'text') input.select();
      },
      onClose: () => resolve(answer),
    });
  });
}
