/*
  Storage: the ONLY file that knows where the workout log is kept.

  Workouts, routines and settings are small, so they live in localStorage
  (in this browser only). Progress photos are big, so they live in
  IndexedDB instead (see photos.js); here we only keep their date and note.

  try/catch: localStorage can throw (private browsing, storage full, blocked),
  and a corrupted value would make JSON.parse throw. The app should still open.

  Tests set globalThis.__GT_TEST__ before loading the app code: then data is
  kept in memory only and your real log is never touched.
*/

const KEY = 'gym-tracker:v1';
const memory = globalThis.__GT_TEST__ ? new Map() : null;

const read = () => (memory ? memory.get(KEY) ?? null : localStorage.getItem(KEY));
const write = text => (memory ? memory.set(KEY, text) : localStorage.setItem(KEY, text));

export function loadState() {
  try {
    const raw = read();
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.warn('Could not read saved data', err);
    return null;
  }
}

export function saveState(state) {
  try {
    write(JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn('Could not save data', err);
    return false;
  }
}

// Ask the browser not to clear the app's data when space runs low (photos make this matter more).
export async function storageProtected() {
  try { return (await navigator.storage?.persisted?.()) ?? false; } catch { return false; }
}

export async function protectStorage() {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
