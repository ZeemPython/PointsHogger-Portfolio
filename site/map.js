/* The map: home in the middle, a line to each place, prices that never sit on top of each other. */
import { esc, short } from './lib.js';
import { LAND } from './world.js';

const my = (a) => (-Math.log(Math.tan(Math.PI / 4 + (a * Math.PI) / 360)) * 180) / Math.PI;
const lon = (o) => (o > 90 ? o - 360 : o); /* the Pacific stays in one piece */
let was = '';
/* pins: {id,name,lat,lon,miles,ok,day}. day: the day with that price, opened when the pin is pressed */
export function drawMap(box, from, pins, on) {
  const W = box.clientWidth, H = box.clientHeight; if (!W || !H) return;
  const small = W < 600, touch = matchMedia('(max-width:760px)').matches, pts = [from, ...pins].map((p) => [lon(p.lon), my(p.lat)]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = Math.min((W - (small ? 70 : 170)) / Math.max(6, x1 - x0), (H - 120) / Math.max(4, y1 - y0), 22);
  const tx = W / 2 - (s * (x0 + x1)) / 2, ty = H / 2 + 12 - (s * (y0 + y1)) / 2, at = (p) => [tx + s * lon(p.lon), ty + s * my(p.lat)];
  const A = at(from), arc = (p) => { const B = at(p), d = Math.hypot(B[0] - A[0], B[1] - A[1]); return `M${A.map(Math.round)}Q${Math.round((A[0] + B[0]) / 2)} ${Math.round((A[1] + B[1]) / 2 - d * 0.2)} ${B.map(Math.round)}`; };
  const used = [[A[0] - 12, A[1] - 12, A[0] + 12, A[1] + 12]], tags = [];
  for (const p of [...pins].sort((a, b) => (b.id === on) - (a.id === on) || a.miles - b.miles)) {
    const [x, y] = at(p), text = (small ? p.code : p.name) + ' ' + short(p.miles), w = text.length * 7.9 + 24, h = 30;
    const spots = [[0, -24], [0, 24], [w / 2 + 12, 0], [-w / 2 - 12, 0], [w / 2, -26], [-w / 2, -26], [w / 2, 26], [-w / 2, 26]].map(([dx, dy]) => ({ dx, dy, b: [x + dx - w / 2, y + dy - h / 2, x + dx + w / 2, y + dy + h / 2] }));
    const free = (gap) => spots.find(({ b }) => !(b[0] < 6 || b[2] > W - 6 || b[1] < 6 || b[3] > H - 6 || used.some((u) => b[0] < u[2] + 3 && b[2] > u[0] - 3 && b[1] < u[3] + gap && b[3] > u[1] - gap)));
    /* on a phone, leave room above and below so one tag's finger area doesn't cover the next tag, unless that would drop a price */
    const spot = (touch && free(8)) || free(3); if (!spot) continue;
    used.push(spot.b); tags.push(`<button type="button" class="tag${p.id === on ? ' on' : ''}${p.ok ? ' ok' : ''}" data-do="place" data-c="${esc(p.id)}" data-day="${esc(p.day || '')}" style="left:${x + spot.dx}px;top:${y + spot.dy}px;width:${w}px" aria-label="${esc(p.name)}, ${short(p.miles)} points">${esc(text)}</button>`);
  }
  const t = `translate(${tx}px,${ty}px) scale(${s})`;
  box.innerHTML = `<svg aria-hidden="true"><g class="land" style="transform:${was || t}"><path d="${LAND}"/><path d="${LAND}" transform="translate(-360)"/></g>` +
    pins.map((p) => `<path pathLength="1" class="arc" d="${arc(p)}"/>`).join('') + pins.map((p) => { const [x, y] = at(p); return `<circle class="dot" cx="${x}" cy="${y}" r="4"/>`; }).join('') +
    `<circle class="home" cx="${A[0]}" cy="${A[1]}" r="7"/></svg>${tags.join('')}` + (tags.length < pins.length ? `<p class="mapnote">${pins.length - tags.length} more places fit when you pick an area.</p>` : '');
  const g = box.querySelector('.land'); g.getBoundingClientRect(); g.style.transform = t; was = t;
}
