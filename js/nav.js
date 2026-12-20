// Jumping between screens with something already picked (a day, an exercise).
export const nav = { day: null, exerciseId: null };

export function go(name) {
  if (location.hash === `#${name}`) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = name;
}

export function openDay(key) { nav.day = key; go('calendar'); }
export function openExercise(id) { nav.exerciseId = id; go('progress'); }
