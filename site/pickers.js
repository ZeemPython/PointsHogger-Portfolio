/* Picking places and dates. */
import { D, $, esc, I, ACT, openPop, closePop, placePop, today, addDays, addMonths, monthName, day, medDate, range, gap, place } from './lib.js';
import { SPAN, lastDay } from './rules.js';
import { me } from './store.js';
import { cityFor, nearMiss } from './places.js';

/* ---------- Places: an airport, a whole city or an area. One press picks it, the plus adds more. ---------- */
let P = null;
function sub(t) {
  /* hotels: a plain city name. The note says why it is offered */
  if (P.miss.includes(t)) return 'Did you mean?';
  if (P.stays) return P.stays[t] || (D.CITY[t] ? 'City' : 'Search it as typed');
  if (t.startsWith('a:')) return 'Area';
  if (t.startsWith('c:')) return D.CITY[t.slice(2)].list.map((a) => a.c).join(', ');
  const a = D.BY[t]; return a ? (D.CITY[a.city].list.length > 1 ? t + ', one airport' : t) : 'Airport code';
}
const title = (t) => (P.stays ? t : place(t));
/* hotels take a city, or anything else typed: rooms.aero reads it as words */
function stays(text) {
  const t = text.toLowerCase(), all = Object.keys(D.CITY);
  if (!t) return [...new Set([...Object.keys(P.stays), ...all.filter((c) => D.CITY[c].list.some((a) => a.deal))])].slice(0, 60);
  const rank = (c) => { const n = c.toLowerCase(); return D.CITY[c].list.some((a) => a.c.toLowerCase() === t) ? 0 : n.startsWith(t) ? 1 : n.includes(' ' + t) ? 2 : 9; };
  const said = cityFor(text), hits = [...said, ...all.map((c) => [rank(c), c]).filter((x) => x[0] < 9).sort((a, b) => a[0] - b[0]).map((x) => x[1]).filter((c) => !said.includes(c))].slice(0, 20);
  return hits.some((c) => c.toLowerCase() === t) ? hits : [...hits, text];
}
function find(text) {
  if (P.stays) return stays(text.trim());
  const t = text.trim().toLowerCase(), areas = D.AREAS.filter((z) => z.id !== 'xx').map((z) => 'a:' + z.id);
  if (!t) {
    const start = P.many ? areas : me.where ? [me.where] : [];
    return [...new Set([...P.picked, ...start, ...D.AIRPORTS.filter((a) => a.deal).map((a) => D.cityToken(a.city))])].slice(0, 60);
  }
  const hits = cityFor(t).map((c, i) => [-2 + i / 10, D.cityToken(c)]);
  for (const z of P.many ? areas : []) if (place(z).toLowerCase().includes(t)) hits.push([2, z]);
  /* a typed airport code comes first: SAN is San Diego, before every city starting with "San" */
  for (const c in D.CITY) {
    const n = c.toLowerCase(), l = D.CITY[c].list, code = t.length === 3 && l.some((a) => a.c.toLowerCase() === t);
    const s = n === t ? 0 : code && l.length === 1 ? -1 : n.startsWith(t) ? 1 : n.includes(' ' + t) ? 4 : code ? 1.5 : null;
    if (s !== null) hits.push([s + (l[0].area === 'xx' ? 0.4 : 0) - (l[0].big ? 0.2 : 0), D.cityToken(c)]);
  }
  for (const a of D.AIRPORTS) if (D.CITY[a.city].list.length > 1) {
    const s = a.c.toLowerCase() === t ? -1 : a.n.toLowerCase().includes(t) ? 3 + (a.big ? 0 : 0.5) : null;
    if (s !== null) hits.push([s, a.c]);
  }
  const out = [...new Set(hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]))].slice(0, 30);
  if (!out.length && /^[a-z]{3}$/.test(t)) out.push(t.toUpperCase());
  return out;
}
function list() {
  const typed = $('pk').value.trim(), found = find(typed);
  /* nothing matched: the nearest spellings come first, and none is picked until it is pressed */
  P.miss = typed && !found.filter((t) => !(P.stays && t === typed)).length ? nearMiss(typed).map((c) => (P.stays ? c : D.cityToken(c))) : [];
  const l = [...P.miss, ...found];
  P.at = typed && !P.miss.length ? 0 : -1; P.list = l;
  $('pklist').innerHTML = (P.miss.length ? `<li class="none">No match for “${esc(typed)}”. Did you mean one of these?</li>` : '') + (l.length ? l.map((t, i) => `<li role="option" id="pk${i}" aria-selected="${i === P.at}"><button type="button" tabindex="-1" data-do="pkone" data-t="${esc(t)}"><span class="ic">${t.startsWith('a:') ? I.map : I.pin}</span><span><b>${esc(title(t))}</b><small>${esc(sub(t))}</small></span></button>` +
    (P.many ? `<button type="button" tabindex="-1" class="icon${P.picked.includes(t) ? ' on' : ''}" data-do="pkadd" data-t="${esc(t)}" aria-pressed="${P.picked.includes(t)}" aria-label="${P.picked.includes(t) ? 'Remove' : 'Also search'} ${esc(place(t))}">${P.picked.includes(t) ? I.check : I.plus}</button>` : '') + '</li>').join('')
    : '<li class="none">No match. Try a city or a 3-letter airport code.</li>');
  foot();
}
function foot() { const f = $('pkfoot'); if (f) { f.hidden = P.picked.length < 2 && !P.added; f.querySelector('button').textContent = 'Done' + (P.picked.length ? ', ' + P.picked.length + (P.picked.length > 1 ? ' places' : ' place') : ''); } }
function finish(l) { const p = P; closePop(); p.set(l); }
/* add: you are building a list, so pressing a place adds it to what is there */
export function pickPlaces(from, { label, picked = [], many = false, add = false, stays: offer, set }) {
  P = { picked: picked.slice(), many, set, at: -1, list: [], miss: [], added: add, stays: offer };
  const box = openPop(from, `<div class="pkin">${I.search}<input id="pk" type="text" role="combobox" aria-expanded="true" aria-controls="pklist" aria-label="${esc(label)}" placeholder="${offer ? 'City or area' : 'City or airport'}" autocomplete="off" spellcheck="false" enterkeyhint="done"></div><ul id="pklist" class="pklist" role="listbox"${many ? ' aria-multiselectable="true"' : ''}></ul><div class="pkfoot" id="pkfoot" hidden><button type="button" class="btn" data-do="pkdone">Done</button></div>`, { cls: 'picker', label });
  if (!box) return;
  list(); placePop(); $('pk').focus({ preventScroll: true });
  $('pk').addEventListener('input', list);
  $('pk').addEventListener('keydown', (e) => {
    const li = [...$('pklist').querySelectorAll('[role=option]')];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!li.length) return;
      P.at = (P.at + (e.key === 'ArrowDown' ? 1 : -1) + li.length) % li.length;
      li.forEach((x, i) => x.setAttribute('aria-selected', i === P.at)); li[P.at].scrollIntoView({ block: 'nearest' }); $('pk').setAttribute('aria-activedescendant', 'pk' + P.at);
    } else if (e.key === 'Enter') { e.preventDefault(); if (P.list[P.at]) ACT.pkone({ t: P.list[P.at] }); else if (P.added) finish(P.picked); }
  });
}
ACT.pkone = (d) => finish(P.added && !P.picked.includes(d.t) ? [...P.picked, d.t] : P.added ? P.picked : [d.t]);
ACT.pkadd = (d) => {
  P.picked = P.picked.includes(d.t) ? P.picked.filter((x) => x !== d.t) : [...P.picked, d.t]; P.added = true;
  const top = $('pklist').scrollTop; list(); $('pklist').scrollTop = top;
};
ACT.pkdone = () => finish(P.picked);

/* ---------- Dates: one day, or the first and last day of a window of days you could fly ---------- */
let C = null;
const PRE = [['30', 'Next 30 days'], ['60', 'Next 2 months'], ['90', 'Next 3 months']];
function month(m) {
  const first = new Date(m + '-01T12:00:00'), count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  let h = '<span></span>'.repeat(first.getDay());
  for (let n = 1; n <= count; n++) {
    const k = m + '-' + String(n).padStart(2, '0'), on = k === C.a || k === C.b, mid = C.a && C.b && k > C.a && k < C.b;
    h += `<button type="button" id="c-${k}" data-do="cday" data-k="${k}" class="${on ? 'on' : mid ? 'mid' : ''}${k === C.a && C.b && C.b !== C.a ? ' a' : ''}${k === C.b && C.b !== C.a ? ' b' : ''}"${k < C.min || k > C.max ? ' disabled' : ''} aria-pressed="${on}" aria-label="${day(k, { month: 'long', day: 'numeric', year: 'numeric' })}">${n}</button>`;
  }
  return `<div class="mo"><h3>${monthName(m)}</h3><div class="wk">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x) => `<span>${x}</span>`).join('')}</div><div class="md">${h}</div></div>`;
}
function dates() {
  const said = !C.a ? 'No day picked yet' : !C.b || C.a === C.b ? medDate(C.a) + ' only' : range(C.a, C.b);
  $('cal').innerHTML = `<div class="calhd"><h3>${C.back ? 'When could you fly back?' : 'When could you leave?'}</h3><p class="mut small">Press one day. If you’re flexible, press the first and last day you could ${C.back ? 'fly back' : 'leave'}.</p></div>` +
    (C.back ? '' : `<div class="pre">${PRE.map(([n, t]) => `<button type="button" class="chip" id="pre-${n}" data-do="cpre" data-n="${n}">${t}</button>`).join('')}</div>`) +
    `<div class="mos">${month(C.m)}${month(addMonths(C.m, 1))}</div><div class="calfoot"><div class="row"><button type="button" class="icon" id="cprev" data-do="cmove" data-n="-1" aria-label="Earlier months"${C.m <= C.min.slice(0, 7) ? ' disabled' : ''}>${I.left}</button>` +
    `<span class="calsaid" role="status"><b>${said}</b>${C.cut ? '<small>A window can be up to 180 days.</small>' : ''}</span><button type="button" class="icon" id="cnext" data-do="cmove" data-n="1" aria-label="Later months"${addMonths(C.m, 1) >= C.max.slice(0, 7) ? ' disabled' : ''}>${I.right}</button></div>` +
    `<button type="button" class="btn" data-do="cdone"${C.a ? '' : ' disabled'}>Done</button></div>`;
}
/* min: the first day that can be pressed. The last is about a year out, as far as airlines sell. */
export function pickDates(from, { d1, d2, back = false, min = today(), set }) {
  const max = lastDay(), still = d2 >= min && d1 <= max, a = still ? (d1 < min ? min : d1) : null;
  let m = (a || min).slice(0, 7); if (m > addMonths(max, -1)) m = addMonths(max, -1);
  C = { a, b: still ? d2 : null, m, min, max, back, set, cut: false };
  if (openPop(from, '<div id="cal"></div>', { cls: 'cal', label: back ? 'Pick return days' : 'Pick departure days' })) { dates(); placePop(); }
}
ACT.cday = (d) => {
  C.cut = false;
  if (!C.a || C.b) { C.a = d.k; C.b = null; }
  else {
    if (d.k < C.a) { C.b = C.a; C.a = d.k; } else C.b = d.k;
    if (gap(C.a, C.b) > SPAN) { C.b = addDays(C.a, SPAN); C.cut = true; }
  }
  dates(); $('c-' + d.k)?.focus({ preventScroll: true });
};
ACT.cpre = (d) => { C.a = addDays(today(), 1); C.b = addDays(today(), +d.n); C.m = C.a.slice(0, 7); C.cut = false; dates(); $('pre-' + d.n).focus({ preventScroll: true }); };
ACT.cmove = (d) => { C.m = addMonths(C.m, +d.n); dates(); };
ACT.cdone = () => { const c = C; closePop(); c.set(c.a, c.b || c.a); };
