/*
  Progress photos: adding them from a file picker, looking at one, and
  comparing two side by side.
*/
import * as store from '../store.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { openSheet, confirmSheet } from '../ui/sheet.js';
import { preparePhoto, savePhoto, deletePhoto, hydrate } from '../photos.js';
import { protectStorage } from '../storage.js';
import { formatLong, formatShort, fromKey, todayKey } from '../dates.js';
import { plural } from '../format.js';

// A hidden <input type=file> that every "Add photo" button uses. No `capture`,
// so phones offer both the camera and the photo library.
// It stays in the page: some iPhone versions ignore a click on a detached input.
let pickDate = null;
export function choosePhotos(date) {
  let input = document.getElementById('photo-input');
  if (!input) {
    input = document.createElement('input');
    input.type = 'file';
    input.id = 'photo-input';
    input.accept = 'image/*';
    input.multiple = true;
    input.hidden = true;
    input.addEventListener('change', () => {
      const files = [...input.files];
      input.value = ''; // so picking the same file again still fires "change"
      addPhotos(files, pickDate);
    });
    document.body.append(input);
  }
  pickDate = date;
  input.click();
}

export async function addPhotos(files, date) {
  if (!files.length) return;
  toast(files.length > 1 ? `Saving ${files.length} photos…` : 'Saving photo…', { duration: 20000 });
  let saved = 0;
  let error = null;
  for (const file of files) {
    try {
      const id = store.uid();
      await savePhoto(id, await preparePhoto(file));
      store.addPhoto({ id, date });
      saved++;
    } catch (err) {
      console.warn(err);
      error = err;
    }
  }
  if (saved) protectStorage(); // photos are worth keeping: ask the browser not to clear them
  if (error && !saved) toast(error.message || "Couldn't save that photo");
  else toast(`${saved > 1 ? plural(saved, 'photo') : 'Photo'} saved to ${formatShort(date)}${error ? ' (one file could not be read)' : ''}`);
}

export function openPhoto(id) {
  const p = store.photo(id);
  if (!p) return;
  openSheet({
    label: 'Progress photo',
    render: () => String(html`
      <div class="sheet-head"><span></span><h2>${formatLong(p.date)}</h2><button type="button" class="link-btn" data-close>Done</button></div>
      <div class="photo-big"><img data-photo="${p.id}" alt="Progress photo from ${formatLong(p.date)}"></div>
      <p class="form-label">Date</p>
      <div class="field"><input type="date" id="ph-date" value="${p.date}" max="${todayKey()}"></div>
      <p class="form-label">Note</p>
      <div class="field"><input id="ph-note" value="${p.note}" placeholder="Front, relaxed · 78.4 kg" autocomplete="off"></div>
      ${store.photos().length > 1 ? html`<button type="button" class="btn secondary block" data-compare>${icon.compare} Compare with another photo</button>` : ''}
      <button type="button" class="btn danger block" data-delete>${icon.trash} Delete photo</button>`),
    onMount(el, close) {
      hydrate(el);
      el.querySelector('[data-close]').addEventListener('click', close);
      el.querySelector('#ph-note').addEventListener('input', e => store.updatePhoto(id, { note: e.target.value }, { quiet: true }));
      el.querySelector('#ph-date').addEventListener('change', e => {
        if (!e.target.value) return;
        store.updatePhoto(id, { date: e.target.value });
        el.querySelector('.sheet-head h2').textContent = formatLong(e.target.value);
      });
      el.querySelector('[data-compare]')?.addEventListener('click', () => {
        close();
        const others = store.photos().filter(x => x.id !== id);
        // Compare against the oldest photo by default: that's the "before"
        const before = others.at(-1);
        compare(...[p, before].sort((a, b) => a.date.localeCompare(b.date)).map(x => x.id));
      });
      el.querySelector('[data-delete]').addEventListener('click', async () => {
        const ok = await confirmSheet({ title: 'Delete this photo?', message: "It's removed from this device for good.", confirmLabel: 'Delete', danger: true });
        if (!ok) return;
        close();
        store.removePhoto(id);
        deletePhoto(id).catch(err => console.warn(err));
        toast('Photo deleted');
      });
    },
  });
}

// Two photos side by side, each with its own date picker
export function compare(aId, bId) {
  const all = store.photos();
  if (all.length < 2) { toast('Add at least two photos to compare'); return; }
  let a = aId ?? all.at(-1).id;
  let b = bId ?? all[0].id;

  const options = sel => all.map(p => html`<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${formatShort(p.date)}${p.note ? ` · ${p.note}` : ''}</option>`);
  const daysBetween = () => {
    const [x, y] = [store.photo(a), store.photo(b)];
    const d = Math.round(Math.abs(fromKey(y.date) - fromKey(x.date)) / 864e5);
    return d === 0 ? 'Same day' : `${plural(d, 'day')} apart`;
  };

  openSheet({
    label: 'Compare photos',
    render: () => String(html`
      <div class="sheet-head"><span></span><h2>Compare</h2><button type="button" class="link-btn" data-close>Done</button></div>
      <div class="compare">
        <figure><img data-photo="${a}" alt="Earlier photo"><select id="cmp-a" aria-label="Left photo">${options(a)}</select></figure>
        <figure><img data-photo="${b}" alt="Later photo"><select id="cmp-b" aria-label="Right photo">${options(b)}</select></figure>
      </div>
      <p class="form-hint" id="cmp-gap">${daysBetween()}</p>`),
    onMount(el, close) {
      hydrate(el);
      el.querySelector('[data-close]').addEventListener('click', close);
      const swap = (sel, side) => {
        if (side === 'a') a = sel.value; else b = sel.value;
        const img = sel.closest('figure').querySelector('img');
        img.removeAttribute('src');
        img.dataset.photo = sel.value;
        hydrate(el);
        el.querySelector('#cmp-gap').textContent = daysBetween();
      };
      el.querySelector('#cmp-a').addEventListener('change', e => swap(e.target, 'a'));
      el.querySelector('#cmp-b').addEventListener('change', e => swap(e.target, 'b'));
    },
  });
}
