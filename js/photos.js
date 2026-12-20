/*
  Progress photos: the image files themselves.

  localStorage only holds about 5 MB of text, which a handful of photos would
  fill. IndexedDB is the browser's database for big things like images, so
  every photo is stored there twice:
    "<id>"    the photo, shrunk to at most 1600 px (a phone photo is ~4000 px)
    "<id>:t"  a small 360 px copy for the calendar and the grids
  The date and note of each photo live in the store (store.js), like workouts.

  Screens draw <img data-photo="id"> without a src (drawing is synchronous,
  reading the database is not), then call hydrate() to fill them in.
*/

const DB = 'gym-tracker-photos';
const STORE = 'photos';
let dbPromise = null;

function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function run(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Saving the photo was cancelled'));
  });
}

const getBlob = key => run('readonly', s => s.get(key));

export async function savePhoto(id, { full, thumb }) {
  await run('readwrite', s => { s.put(full, id); return s.put(thumb, `${id}:t`); });
}

export async function deletePhoto(id) {
  forget(id);
  await run('readwrite', s => { s.delete(id); return s.delete(`${id}:t`); });
}

export async function clearPhotos() {
  urls.forEach(u => URL.revokeObjectURL(u));
  urls.clear();
  await run('readwrite', s => s.clear());
}

export const photoBlob = id => getBlob(id);

// Every stored image as [key, blob] pairs: a snapshot, so a restore can be undone
export async function snapshotPhotos() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const out = [];
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (c) { out.push([c.key, c.value]); c.continue(); }
    };
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
  });
}

export async function putSnapshot(pairs) {
  await clearPhotos();
  await run('readwrite', s => { let last; for (const [k, v] of pairs) last = s.put(v, k); return last; });
}

/* ---------- Shrinking a picked file ---------- */

function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("This file isn't an image the browser can open")); };
    img.src = url;
  });
}

function scaled(img, max, quality) {
  const r = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * r));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * r));
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not shrink the photo'))), 'image/jpeg', quality));
}

// File (from <input type=file>) -> { full, thumb } JPEG blobs, ready for savePhoto()
export async function preparePhoto(file) {
  const { img, url } = await loadImage(file);
  try {
    return { full: await scaled(img, 1600, 0.85), thumb: await scaled(img, 360, 0.78) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ---------- Showing photos ---------- */

const urls = new Map(); // key -> object URL, so each photo is read from the database once

function forget(id) {
  for (const key of [id, `${id}:t`]) {
    if (urls.has(key)) { URL.revokeObjectURL(urls.get(key)); urls.delete(key); }
  }
}

export async function photoUrl(id, thumb = false) {
  const key = thumb ? `${id}:t` : id;
  if (urls.has(key)) return urls.get(key);
  const blob = await getBlob(key);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urls.set(key, url);
  return url;
}

// Fills in every <img data-photo="id" [data-thumb]> inside root that has no picture yet
export function hydrate(root) {
  root.querySelectorAll('img[data-photo]:not([src])').forEach(img => {
    const known = urls.get('thumb' in img.dataset ? `${img.dataset.photo}:t` : img.dataset.photo);
    if (known) { img.src = known; return; }
    photoUrl(img.dataset.photo, 'thumb' in img.dataset)
      .then(url => { if (url) img.src = url; else img.classList.add('missing'); })
      .catch(() => img.classList.add('missing'));
  });
}
