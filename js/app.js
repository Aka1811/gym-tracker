/*
  Entry point: picks the screen from the URL hash (#workout, #calendar…),
  draws it, and redraws it whenever the store says data changed.
  Same pattern as the Habit Tracker: one click listener on <main> that looks
  for data-action, so it survives every redraw.
*/
import * as store from './store.js';
import workout from './views/workout.js';
import calendar from './views/calendar.js';
import progress from './views/progress.js';
import routines from './views/routines.js';
import { setupPWA, isInstalled } from './pwa.js';
import { protectStorage } from './storage.js';
import { applyTheme, toggleTheme } from './ui/theme.js';
import { autoBackup } from './backup.js';

const views = { workout, calendar, progress, routines };
const main = document.getElementById('view');
let current = null;

const routeName = () => {
  const name = location.hash.slice(1);
  return views[name] ? name : 'workout';
};

function show() {
  const name = routeName();
  const view = views[name];
  const changed = name !== current;
  if (changed && current) views[current].leave?.();
  current = name;

  view.rerender = () => view.render(main);
  view.render(main);

  if (changed) {
    main.classList.remove('enter');
    void main.offsetWidth; // restart the entrance animation
    main.classList.add('enter');
    window.scrollTo(0, 0);
    document.title = `${view.title} · Gym Tracker`;
    document.querySelectorAll('.tabbar a').forEach(a => {
      if (a.dataset.tab === name) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }
  // A dot on the Workout tab while a workout is running
  document.querySelector('.tabbar a[data-tab="workout"]').classList.toggle('live', !!store.activeWorkout());
}

main.addEventListener('click', e => {
  const target = e.target.closest('[data-action]');
  if (!target || !main.contains(target) || target.disabled) return;
  // The sun/moon button sits on every screen
  if (target.dataset.action === 'theme-toggle') { e.preventDefault(); toggleTheme(); return; }
  const view = views[current];
  const fn = view.actions?.[target.dataset.action];
  if (!fn) return;
  e.preventDefault();
  fn.call(view, target, e);
});
main.addEventListener('keydown', e => views[current].onKeydown?.(e));
main.addEventListener('input', e => views[current].onInput?.(e));
main.addEventListener('change', e => views[current].onChange?.(e));

// Tapping the tab you're already on scrolls back to the top
document.querySelector('.tabbar').addEventListener('click', e => {
  const a = e.target.closest('a');
  if (a?.dataset.tab === current) window.scrollTo({ top: 0, behavior: 'smooth' });
});

window.addEventListener('hashchange', show);

store.subscribe(({ quiet } = {}) => {
  applyTheme();
  if (!quiet) show();
});

window.addEventListener('pagehide', () => views[current]?.leave?.());

// Left open overnight? "Today" changed: redraw on return.
let lastDay = new Date().toDateString();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  applyTheme();
  autoBackup();
  const now = new Date().toDateString();
  if (now !== lastDay) { lastDay = now; show(); }
});
// "By time" switches by itself: check the clock every minute, redraw the sun/moon if it flipped
setInterval(() => {
  const before = document.documentElement.dataset.theme;
  applyTheme();
  if (document.documentElement.dataset.theme !== before) show();
}, 60_000);

applyTheme();
show();
setupPWA();
if (isInstalled()) protectStorage();
autoBackup(); // only does something if you picked a backup folder in Settings
