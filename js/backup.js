/*
  Backups: get your log and photos out of the browser, so clearing it can't
  lose anything. Same three ways as the Habit Tracker, best first:
    1. A folder you choose (Chrome / Edge on a computer). After you pick it once,
       "Back up now" writes gym-tracker-YYYY-MM-DD.json straight into it, and
       the app does it by itself once a day while it's allowed to. Put the folder
       in OneDrive / Google Drive / Dropbox and you also have it in the cloud.
    2. Share sheet (phones): "Save to Files", Google Drive, email it to yourself…
    3. A normal download (everything else).
  The file holds every workout, routine, body weight and photo.

  The chosen folder is remembered in IndexedDB (the only place that can keep a
  folder "handle"). It holds no data of yours.
*/
import * as store from './store.js';
import { photoBlob, savePhoto, clearPhotos, preparePhoto, snapshotPhotos, putSnapshot } from './photos.js';
import { todayKey } from './dates.js';

/* ---------- Tiny IndexedDB helper (one key-value table) ---------- */

function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('gym-tracker', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', mode);
      const req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => { open.result.close(); resolve(req?.result); };
      tx.onerror = () => { open.result.close(); reject(tx.error); };
    };
  });
}
const kvGet = key => idb('readonly', s => s.get(key));
const kvSet = (key, value) => idb('readwrite', s => s.put(value, key));
const kvDel = key => idb('readwrite', s => s.delete(key));

/* ---------- The backup file ---------- */

const fileName = () => `gym-tracker-${todayKey()}.json`;

const blobToDataUrl = blob => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

async function makeFile() {
  const state = store.exportState();
  const photos = {};
  for (const p of state.photos) {
    const blob = await photoBlob(p.id);
    if (blob) photos[p.id] = await blobToDataUrl(blob);
  }
  const text = JSON.stringify({ app: 'gym-tracker', version: 1, exportedAt: new Date().toISOString(), state, photos });
  return new File([text], fileName(), { type: 'application/json' });
}

/* ---------- The backup folder ---------- */

export const canUseFolder = () => typeof window.showDirectoryPicker === 'function';

let folder = null; // FileSystemDirectoryHandle, once known
let loaded = false;

export async function getFolder() {
  if (!loaded && canUseFolder()) {
    loaded = true;
    try { folder = (await kvGet('backupFolder')) ?? null; } catch { folder = null; }
  }
  return folder;
}

export async function chooseFolder() {
  const handle = await window.showDirectoryPicker({ id: 'gym-backups', mode: 'readwrite', startIn: 'documents' });
  folder = handle;
  loaded = true;
  await kvSet('backupFolder', handle).catch(() => {});
  return handle;
}

export async function forgetFolder() {
  folder = null;
  await kvDel('backupFolder').catch(() => {});
}

// 'granted' | 'prompt' | 'denied'. Only shows a browser dialog when ask = true (right after a tap).
async function folderPermission(ask) {
  const opts = { mode: 'readwrite' };
  let p = await folder.queryPermission(opts);
  if (p === 'prompt' && ask) p = await folder.requestPermission(opts);
  return p;
}

async function writeToFolder() {
  const file = await makeFile();
  const handle = await folder.getFileHandle(file.name, { create: true });
  const w = await handle.createWritable();
  await w.write(file);
  await w.close();
  return file.name;
}

/* ---------- Backing up ---------- */

/*
  Call from a tap. Returns { where, name } on success, null if you cancelled.
    folder chosen → writes there (asks for permission again if the browser forgot)
    phone         → share sheet
    otherwise     → download
*/
export async function backupNow() {
  if (await getFolder()) {
    if ((await folderPermission(true)) === 'granted') {
      const name = await writeToFolder();
      store.markBackedUp('folder');
      return { where: 'folder', name, folder: folder.name };
    }
  }
  const file = await makeFile();
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Gym Tracker backup' });
      store.markBackedUp('share');
      return { where: 'share' };
    } catch (err) {
      if (err.name === 'AbortError') return null; // closed the share sheet
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  store.markBackedUp('download');
  return { where: 'download', name: file.name };
}

export function backupToast(res) {
  if (res.where === 'folder') return `Backed up to “${res.folder}”`;
  if (res.where === 'share') return 'Backup shared';
  return 'Backup downloaded';
}

/*
  Runs when the app opens: if you picked a folder and the browser still allows
  writing to it (no dialog needed), save today's copy once a day, silently.
*/
export async function autoBackup() {
  try {
    if (!(await getFolder())) return false;
    const last = store.getSettings().lastBackupAt;
    if (last && new Date(last).toDateString() === new Date().toDateString()) return false;
    if ((await folderPermission(false)) !== 'granted') return false;
    await writeToFolder();
    store.markBackedUp('folder');
    return true;
  } catch (err) {
    console.warn('Automatic backup failed', err);
    return false;
  }
}

// "3 days ago", "today", "never"
export function lastBackupText() {
  const at = store.getSettings().lastBackupAt;
  if (!at) return 'never';
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

/* ---------- Restoring ---------- */

export async function readBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new Error("This file isn't a Gym Tracker backup"); }
  if (data?.app !== 'gym-tracker' || !data.state) throw new Error("This file isn't a Gym Tracker backup");
  return data;
}

/*
  Replaces everything on this device with the backup. Returns { workouts, photos, undo }:
  undo() puts back exactly what was here before, photos included.
*/
export async function restore(data) {
  const before = { state: store.exportState(), photos: await snapshotPhotos() };
  try {
    await clearPhotos();
    const state = JSON.parse(JSON.stringify(data.state));
    const kept = [];
    for (const p of state.photos ?? []) {
      const url = data.photos?.[p.id];
      if (!url) continue;
      const blob = await (await fetch(url)).blob();
      await savePhoto(p.id, await preparePhoto(blob));
      kept.push(p);
    }
    state.photos = kept;
    store.importState(state);
    return {
      workouts: (state.workouts ?? []).length,
      photos: kept.length,
      undo: () => undoRestore(before),
    };
  } catch (err) {
    await undoRestore(before); // a half-finished restore must not leave you with less than before
    throw err;
  }
}

async function undoRestore(before) {
  await putSnapshot(before.photos);
  store.importState(before.state, { keepDevice: false });
}
