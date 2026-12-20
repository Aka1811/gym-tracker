/*
  Line charts drawn as SVG: one or more lines over time (e.g. weight and
  strength), with three grid lines, the first and last date, and each line's
  latest value written at its end. mini: just the lines, for small tiles.

  Each chart is drawn at the element's real width, and again whenever that
  width changes (rotating a phone, resizing a window).
*/
import { fromKey } from '../dates.js';
import { esc } from './dom.js';

const observers = new WeakMap();
const short = key => fromKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

function niceStep(range) {
  const raw = range / 3;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) ?? 10 * mag;
}

/*
  series: [{ points: [{ date: 'YYYY-MM-DD', value }] (oldest first), cls: 'weight', label: 'Weight' }]
  A plain array of points is one series.
*/
export function lineChart(svg, series, { unit = '', digits = 1, mini = false } = {}) {
  if (!series.length || !('points' in series[0])) series = [{ points: series, cls: '', label: '' }];
  series = series.filter(s => s.points.length);
  const round = v => String(Math.round(v * 10 ** digits) / 10 ** digits);

  function draw() {
    const W = svg.clientWidth;
    const H = svg.clientHeight || (mini ? 64 : 200);
    if (!W) return;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    if (!series.length) { svg.innerHTML = ''; return; }

    const pad = mini ? { l: 4, r: 6, t: 6, b: 6 } : { l: 40, r: 12, t: 16, b: 26 };
    const all = series.flatMap(s => s.points);
    const xs = all.map(p => fromKey(p.date).getTime());
    const ys = all.map(p => p.value);
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    let y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (y1 - y0 < 1e-9) { y0 -= 1; y1 += 1; }
    const step = niceStep(y1 - y0);
    if (!mini) {
      y0 = Math.floor(y0 / step) * step;
      y1 = Math.ceil(y1 / step) * step;
    }

    const X = t => (x1 === x0 ? (pad.l + W - pad.r) / 2 : pad.l + ((t - x0) / (x1 - x0)) * (W - pad.l - pad.r));
    const Y = v => pad.t + (1 - (v - y0) / (y1 - y0)) * (H - pad.t - pad.b);

    let out = '';
    if (!mini) {
      for (let v = y0; v <= y1 + step / 2; v += step) {
        out += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${Y(v)}" y2="${Y(v)}"/>`;
        out += `<text class="ylab" x="${pad.l - 8}" y="${Y(v) + 4}" text-anchor="end">${esc(round(v))}</text>`;
      }
    }

    const ends = [];
    for (const s of series) {
      const pts = s.points.map(p => [X(fromKey(p.date).getTime()), Y(p.value)]);
      const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
      const g = [];
      if (pts.length > 1) {
        if (series.length === 1 && !mini) {
          const base = H - pad.b;
          g.push(`<path class="area" d="${line}L${pts.at(-1)[0].toFixed(1)},${base}L${pts[0][0].toFixed(1)},${base}Z"/>`);
        }
        g.push(`<path class="line" d="${line}"/>`);
      }
      const r = mini ? 2.5 : pts.length > 40 ? 2 : 3.5;
      g.push(pts.map(([x, y], i) => {
        const last = i === pts.length - 1;
        if (mini && !last) return '';
        const p = s.points[i];
        return `<circle class="dot${last ? ' last' : ''}" cx="${x}" cy="${y}" r="${last && !mini ? 5 : r}"><title>${esc(short(p.date))}: ${esc(round(p.value))} ${esc(unit)}${s.label ? ` (${esc(s.label)})` : ''}</title></circle>`;
      }).join(''));
      out += `<g class="series ${esc(s.cls)}">${g.join('')}</g>`;
      ends.push({ s, x: pts.at(-1)[0], y: pts.at(-1)[1], prevY: pts.length > 1 ? pts.at(-2)[1] : null });
    }

    if (!mini) {
      // Each line's latest value at its end: the top line's label above it, the others below,
      // nudged apart so they never sit on top of each other
      ends.sort((a, b) => a.y - b.y);
      let lastY = -Infinity;
      ends.forEach((e, i) => {
        const value = e.s.points.at(-1).value;
        const text = `${e.s.label ? `${e.s.label} ` : ''}${round(value)} ${unit}`.trim();
        let ty;
        if (ends.length === 1) ty = e.prevY != null && e.prevY < e.y - 4 ? e.y + 20 : e.y - 12;
        else ty = i === 0 ? e.y - 12 : e.y + 20;
        ty = Math.max(ty, lastY + 15);
        ty = Math.min(Math.max(12, ty), H - pad.b - 4);
        lastY = ty;
        const anchor = e.x > W - 90 ? 'end' : 'middle';
        out += `<text class="vlab ${esc(e.s.cls)}" x="${anchor === 'end' ? e.x - 6 : e.x}" y="${ty}" text-anchor="${anchor}">${esc(text)}</text>`;
      });

      const firstDate = all.reduce((a, p) => (p.date < a ? p.date : a), all[0].date);
      const lastDate = all.reduce((a, p) => (p.date > a ? p.date : a), all[0].date);
      out += `<text class="xlab" x="${pad.l}" y="${H - 6}">${esc(short(firstDate))}</text>`;
      if (lastDate !== firstDate) out += `<text class="xlab" x="${W - pad.r}" y="${H - 6}" text-anchor="end">${esc(short(lastDate))}</text>`;
    }
    svg.innerHTML = out;
  }

  observers.get(svg)?.disconnect();
  const ro = new ResizeObserver(draw);
  ro.observe(svg);
  observers.set(svg, ro);
  draw();
}
