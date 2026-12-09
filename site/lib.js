/* Small helpers every screen uses: text, icons, pop-ups, tips and the message at the bottom. Dates are in rules.js. */
export { today, addDays, addMonths, gap, day, longDate, medDate, shortDate, monthName, range, parseNum } from './rules.js';
import { medDate, shortDate } from './rules.js';
export const D = window.PointsHoggerData, P = window.PointsHoggerPlanner;
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
export const num = (n) => Math.round(n).toLocaleString('en-US');
export const short = (n) => (n >= 1000 ? Math.round(n / 100) / 10 + 'k' : String(n));
export const plural = (n, w) => num(n) + ' ' + w + (n === 1 ? '' : 's');
export const and = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
export const median = (a) => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : null);
export const uniq = (a) => [...new Set(a)];

export function ago(t) {
  const m = Math.max(0, (Date.now() - t) / 6e4);
  return m < 2 ? 'just now' : m < 60 ? plural(Math.floor(m), 'minute') + ' ago' : m < 1440 ? plural(Math.floor(m / 60), 'hour') + ' ago' : plural(Math.floor(m / 1440), 'day') + ' ago';
}

/* ---------- Nothing here is live: say so, and say when seats.aero last looked ---------- */
/* said wherever a choice is made: the app only gathers what others report */
export const UNSURE = 'Nothing here is confirmed. Check the actual booking for full details.';
/* when sets of facts (transfer rates, bonuses, times, hotel rates) were last checked, and a plain warning for any too old to trust */
export function fresh(keys) {
  const l = keys.map((k) => P.fact(k)), old = l.filter((f) => f.stale);
  return `<p class="mut small fresh${old.length ? ' old' : ''}">${esc(l.map((f) => f.n + ' checked ' + shortDate(f.on)).join('. '))}.${old.length ? ' ' + esc('May be out of date: ' + and(old.map((f) => f.n.toLowerCase() + ' (' + f.age + ' days old)')) + '. Check with your bank before sending points.') : ''}</p>`;
}
export const isOld = (at) => at > 0 && Date.now() - at > 864e5; /* over a day old gets pointed out */
export const checked = (at, word = 'Checked') => (at > 0 ? `<span class="seen${isOld(at) ? ' old' : ''}">${word} ${ago(at)}</span>` : '');
/* the label above a set of results: not live, not confirmed, and no more. How old a price is sits on the price itself
   (a range over all of them, “1 day to 114 days ago”, helped nobody).
   hide: where results can be hidden by age, the days chosen and how many that leaves out. The choice itself sits with
   the filters; the label only speaks up when something is hidden, with a way to bring it back. */
export function notLive(hide) {
  const left = hide?.hidden ? `<div class="hide"><small>${plural(hide.hidden, 'price')} hidden, not checked in ${hide.days} days</small><button type="button" class="btn plain" id="showold" data-do="hideold" data-v="0">Show all</button></div>` : '';
  return `<div class="stale" role="note"><span><b>Not live</b> Not confirmed: check the actual booking before sending points.</span>${tip('fresh')}${left}</div>`;
}
/* “Hide older than”: your own choice, saved with your account */
export const HIDES = [[0, 'Show all'], [7, '7 days'], [14, '14 days'], [30, '30 days']];

const svg = (p) => `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
export const I = Object.fromEntries(Object.entries({
  plane: '<path d="M10.5 20.5 12 15l-5.5 2v-2.2l5.5-4V5.5a1.8 1.8 0 0 1 3.6 0v5.3l5.5 4V17L15.6 15l1.5 5.5-3.3-1.2z" transform="translate(-1.8)"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', track: '<path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/>',
  bed: '<path d="M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.6"/>', wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/>', bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9"/><path d="M10 20h4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', down: '<path d="M5 9l7 7 7-7"/>',
  swap: '<path d="M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M9.9 5L10.3 2.2L13.7 2.2L14.1 5L15.4 5.6L17.7 3.8L20.2 6.3L18.4 8.6L19 9.9L21.8 10.3L21.8 13.7L19 14.1L18.4 15.4L20.2 17.7L17.7 20.2L15.4 18.4L14.1 19L13.7 21.8L10.3 21.8L9.9 19L8.6 18.4L6.3 20.2L3.8 17.7L5.6 15.4L5 14.1L2.2 13.7L2.2 10.3L5 9.9L5.6 8.6L3.8 6.3L6.3 3.8L8.6 5.6z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>', map: '<path d="M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  tour: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5l6 3.5-6 3.5z"/>', filter: '<path d="M4 7h16M7 12h10M10 17h4"/>', refresh: '<path d="M20 11a8 8 0 1 0-2.3 6"/><path d="M20 5v6h-6"/>', pin: '<path d="M12 21s7-6 7-11.5a7 7 0 0 0-14 0C5 15 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
}).map(([k, v]) => [k, svg(v)]));

export const opts = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(t)}</option>`).join('');
/* a row of choices where one is on */
export const seg = (act, list, cur, label) => `<div class="seg" role="group" aria-label="${esc(label)}">${list.map(([v, t]) => `<button type="button" id="${act}-${esc(v)}" data-do="${act}" data-v="${esc(v)}" aria-pressed="${String(v) === String(cur)}">${t}</button>`).join('')}</div>`;

export const airline = (s) => uniq(String(s || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => D.AIRNAME[x] || x));
export function airlines(s) { const l = airline(s); return l.length ? l.slice(0, 2).join(' + ') + (l.length > 2 ? ' + ' + (l.length - 2) + ' more' : '') : 'Airline not listed'; }
export const money = (n) => '$' + num(n);
/* the two airports a price flies between, shown beside it */
/* the phone has its own shorter layout; app.js redraws when the window crosses this width */
export const PHONE = '(max-width:760px)';
export const phone = () => matchMedia(PHONE).matches;
export const plainDate = (d) => medDate(d).replace(/^\w+, /, '');
export const apLine = (o) => (o?.o && o.d ? `<small class="ap">${esc(o.o)} to ${esc(o.d)}</small>` : '');
export const place = (t) => D.name(t);
/* one airport in full, such as "London Heathrow (LHR)" */
export const port = (c) => (D.BY[c] ? D.BY[c].n.replace(' ' + c, '') + ' (' + c + ')' : String(c ?? ''));
export const placesName = (l) => { const n = uniq(l.map(place)); return n.length > 2 ? n.slice(0, 2).join(', ') + ' + ' + (n.length - 2) + ' more' : n.join(', '); };
export const cityOf = (c) => D.BY[c]?.city ?? c;
export const codes = (l) => uniq(l.flatMap(D.expand));
export const routeName = (q) => placesName(q.from) + ' to ' + placesName(q.to);

/* ---------- Presses: every button says what it does with data-do ---------- */
export const ACT = {};
let tt, takeBack;
/* a short note at the bottom. Given a way back, it offers Undo, and stays long enough to press it */
export function toast(s, back) {
  const t = $('toast'); takeBack = back; t.textContent = s;
  if (back) t.insertAdjacentHTML('beforeend', '<button type="button" class="btn" data-do="undo">Undo</button>');
  t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), back ? 8000 : 3200);
}
ACT.undo = () => { const back = takeBack; takeBack = null; $('toast').classList.remove('show'); back?.(); };
/* redraw without losing your place */
export function keep(fn) {
  const id = document.activeElement?.id, open = [...document.querySelectorAll('.more[open]>summary')].map((s) => s.id); fn();
  /* a redraw leaves the folded parts you opened open */
  for (const x of open) { const s = $(x); if (s) s.parentElement.open = true; }
  if (id && document.activeElement?.id !== id) $(id)?.focus({ preventScroll: true });
}

/* ---------- Pop-ups: beside the button on a computer, from the bottom on a phone ---------- */
let pop = null;
export function closePop(back) {
  if (!pop) return;
  const p = pop; pop = null; p.box.remove(); p.shade.remove(); p.from?.setAttribute?.('aria-expanded', 'false');
  if (back) ($(p.id) || p.from)?.focus?.({ preventScroll: true });
  p.done?.();
}
export const popIs = (id) => pop?.id === id;
export function openPop(from, html, { cls = '', label = '', done } = {}) {
  const same = pop && pop.id === from.id; closePop(); if (same) return null;
  const shade = document.createElement('div'); shade.className = 'shade';
  const box = document.createElement('div'); box.className = 'pop ' + cls; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', label); box.innerHTML = html;
  document.body.append(shade, box); from.setAttribute('aria-expanded', 'true');
  pop = { box, shade, from, id: from.id, done }; placePop();
  return box;
}
export function placePop() {
  if (!pop) return;
  const { box } = pop, from = $(pop.id) || pop.from;
  if (innerWidth <= 760) { box.style.cssText = ''; return; }
  const r = from.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
  const below = innerHeight - r.bottom - 16, up = h > below && r.top > below;
  box.style.left = Math.max(12, Math.min(innerWidth - w - 24, r.left)) + scrollX + 'px';
  box.style.top = (up ? Math.max(12, r.top - h - 8) : r.bottom + 8) + scrollY + 'px';
  box.style.maxHeight = Math.max(220, up ? r.top - 20 : below) + 'px';
}
document.addEventListener('pointerdown', (e) => { if (pop && !pop.box.contains(e.target) && !pop.from.contains(e.target) && !$(pop.id)?.contains(e.target)) closePop(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop) closePop(true); });
addEventListener('resize', placePop);

/* ---------- A little life ---------- */
/* a plane that glides while something loads (it carries .spin, so the tests wait for it to go) */
export const glide = () => `<i class="spin glide" aria-hidden="true">${I.plane}</i>`;
/* a short burst of colour when something good happens. Never with reduced motion, never in the way of a press, gone by itself */
export function party(from) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = from?.getBoundingClientRect?.() || { left: innerWidth / 2, top: innerHeight / 3, width: 0, height: 0 }, box = document.createElement('div');
  box.className = 'party'; box.setAttribute('aria-hidden', 'true');
  box.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px`;
  box.innerHTML = Array.from({ length: 28 }, (_, i) => `<i style="--a:${(i * 360) / 28 + Math.random() * 10}deg;--d:${50 + Math.random() * 70}px;--c:${i % 3}"></i>`).join('');
  document.body.append(box);
  let left = 28; box.addEventListener('animationend', () => { if (--left <= 0) box.remove(); });
  setTimeout(() => box.remove(), 1500);
}

/* ---------- Tips for new users ---------- */
const TIPS = {
  top5: ['Your top 5', 'The best prices among the places you picked. They come from saved prices, so looking costs nothing.'],
  days: ['Cheapest days', 'The order counts taxes too, and unconfirmed taxes go last.'],
  tracked: ['Tracked prices', 'Each is the lowest one way price per person, with no filters. The app doesn’t check by itself, and any drop shows under the bell.'],
  deals: ['Cheap flights', 'For each place, the best deal we found, counting points and taxes together. A seat with unconfirmed taxes is picked only when no other will do. Prices are one way, per person. Press a place to see every day.'],
  mine: ['Fits my points', 'Shows only flights your cards and miles can pay for right now.'],
  colour: ['What the colours mean', 'Green is cheaper than usual for this trip, grey is usual, amber is higher.'],
  pay: ['How to pay', 'Banks let you turn card points into airline miles. Once sent, they can’t come back, so check the seat first. “Your Chase points” means your one Chase balance on My points, from all your Chase cards together (the same for every bank). Some banks first make you move points onto one card. Ways with unconfirmed taxes are listed last.'],
  check: ['Is it still there?', 'Seats can go between checks. This asks the airline again before you send any points. It uses up to 2 searches.'],
  fresh: ['Why “not live”?', 'These are seats as seats.aero last saw them. The airline may have sold or repriced them since. Open a flight and press “Check it’s still there” to ask again. Nothing here is confirmed until you see it on the actual booking.'],
  left: ['Searches left', 'seats.aero allows 1,000 searches a day. Repeating a search within half an hour is free.'],
  worth: ['Worth per point', 'Above what a point is worth to you (1.5¢ unless you change it in Settings) is a good use of points. Below it, cash is better.'],
  wide: ['Search wider', 'These find more flights, but run the search again.'],
  perks: ['Cheaper prices', 'Some airlines charge fewer miles to their card holders and members. seats.aero sends those prices too. Turn on only what you really have.'],
  anywhere: ['Anywhere', 'The cheapest nonstop flight from your home airport to every place seats.aero lists, in one search. Places that need a connection aren’t in this list. Press one to see its days and flights.'],
  hotels: ['Hotels', 'Stays you can pay for with hotel points, from rooms.aero. The quality label is our guess from the hotel brand or its cash price, because rooms.aero has no star rating. Press See reviews to read real guest reviews.'],
  bank: ['Bank points', 'Type how many points you have and add your cards. The app then works out which flights they can pay for. Type one total per bank: all your cards from that bank together.'],
  two: ['Two tickets', 'You’d book two separate flights. Leave plenty of time between them: if the first is late, the second airline won’t wait.'],
};
export const tip = (id) => `<button type="button" class="q" id="tip-${id}" data-do="tip" data-id="${id}" aria-label="What is ${esc(TIPS[id][0].toLowerCase())}?">?</button>`;
ACT.tip = (d, b) => openPop(b, `<h3>${esc(TIPS[d.id][0])}</h3><p>${esc(TIPS[d.id][1])}</p>`, { cls: 'tipbox', label: TIPS[d.id][0] });
/* the same “?” for words made on the spot, a line to a paragraph */
export const info = (id, title, lines) => `<button type="button" class="q" id="${id}" data-do="info" data-t="${esc(title)}" data-x="${esc(lines.filter(Boolean).join('\n'))}" aria-label="${esc(title)}">?</button>`;
ACT.info = (d, b) => openPop(b, `<h3>${esc(d.t)}</h3>${d.x.split('\n').map((x) => `<p>${esc(x)}</p>`).join('')}`, { cls: 'tipbox', label: d.t });
