// Turning numbers into the short text the screens show.
import { getSettings } from './store.js';

export const unit = () => getSettings().unit;

// 82.5 -> "82.5", 80 -> "80", null -> ""
export function fmt(n, digits = 1) {
  if (n == null || n === '') return '';
  const f = 10 ** digits;
  return String(Math.round(n * f) / f);
}

// A set as "80 × 8 @2" (weight × reps @ reps in reserve). No weight = body weight.
export function setText(s) {
  const w = s.w ? fmt(s.w) : 'BW';
  return `${w} × ${s.reps ?? '?'}${s.rir != null ? ` @${s.rir}` : ''}`;
}

// 12345 -> "12,345 kg"
export const volText = v => `${Math.round(v).toLocaleString()} ${unit()}`;

export function durationText(ms) {
  if (!ms || ms < 0) return '';
  const min = Math.max(1, Math.round(ms / 60e3));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}

// How long a workout took ("" for one logged afterwards, which has no start time)
export const workoutDuration = w => (w.startedAt && w.finishedAt ? durationText(w.finishedAt - w.startedAt) : '');

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
