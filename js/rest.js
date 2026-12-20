/*
  Rest timer: a pill at the top of the screen that counts down after you
  tick a set. −15 / +15 adjust it, tapping Skip (or ticking the next set) ends it.
  At zero it buzzes (Android) and plays a short beep.
*/
import { buzz } from './ui/dom.js';

let endAt = 0;
let total = 0;
let timer = null;
let el = null;
let audio = null;

const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function ensureEl() {
  if (el) return el;
  el = document.createElement('div');
  el.id = 'rest';
  el.setAttribute('role', 'timer');
  el.setAttribute('aria-live', 'off');
  el.innerHTML = `
    <span class="rest-bar" aria-hidden="true"></span>
    <span class="rest-lbl">Rest</span>
    <strong class="rest-t">0:00</strong>
    <button type="button" data-d="-15" aria-label="15 seconds less">−15</button>
    <button type="button" data-d="15" aria-label="15 seconds more">+15</button>
    <button type="button" data-skip>Skip</button>`;
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('skip' in b.dataset) return stopRest();
    endAt += Number(b.dataset.d) * 1000;
    total = Math.max(total + Number(b.dataset.d), 1);
    tick();
  });
  document.body.append(el);
  return el;
}

function beep() {
  try {
    if (!audio) return;
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.5);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + 0.55);
  } catch {}
}

function tick() {
  const left = Math.ceil((endAt - Date.now()) / 1000);
  if (left <= 0) {
    stopRest();
    buzz([180, 80, 180]);
    beep();
    return;
  }
  el.querySelector('.rest-t').textContent = mmss(left);
  el.querySelector('.rest-bar').style.transform = `scaleX(${Math.min(1, left / total)})`;
}

// Call from a click (a tap on ✓): browsers only allow sound that a tap started
export function startRest(seconds) {
  if (!seconds) return;
  try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch {}
  ensureEl();
  total = seconds;
  endAt = Date.now() + seconds * 1000;
  el.classList.add('on');
  clearInterval(timer);
  timer = setInterval(tick, 250);
  tick();
}

export function stopRest() {
  clearInterval(timer);
  timer = null;
  el?.classList.remove('on');
}
