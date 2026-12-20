/*
  Light / dark theme.

  Settings has four choices: By time (light 07–17, dark the rest), System,
  Light, Dark. The sun/moon button at the top of every screen flips between
  Light and Dark in one tap.
*/
import * as store from '../store.js';
import { icon } from './icons.js';
import { html } from './dom.js';

const timeTheme = (h = new Date().getHours()) => (h >= 7 && h < 17 ? 'light' : 'dark');

// The theme on screen right now: 'light' or 'dark'
export function effectiveTheme() {
  const t = store.getSettings().theme;
  if (t === 'light' || t === 'dark') return t;
  if (t === 'time') return timeTheme();
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme() {
  const theme = store.getSettings().theme;
  const root = document.documentElement;
  const want = theme === 'time' ? timeTheme() : theme === 'light' || theme === 'dark' ? theme : null;
  if (want === (root.dataset.theme ?? null)) return;
  // Fade the switch instead of snapping
  root.classList.add('theme-fade');
  if (want) root.dataset.theme = want;
  else delete root.dataset.theme;
  clearTimeout(applyTheme.t);
  applyTheme.t = setTimeout(() => root.classList.remove('theme-fade'), 700);
}

export function toggleTheme() {
  store.setSetting('theme', effectiveTheme() === 'dark' ? 'light' : 'dark');
}

// The button itself. app.js handles its data-action for every screen.
export function themeButton() {
  const dark = effectiveTheme() === 'dark';
  return html`<button type="button" class="icon-btn theme-btn" data-action="theme-toggle"
    aria-label="${dark ? 'Switch to light mode' : 'Switch to dark mode'}" title="${dark ? 'Light mode' : 'Dark mode'}">${dark ? icon.sun : icon.moon}</button>`;
}
