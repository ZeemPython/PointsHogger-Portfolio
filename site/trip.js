/* One search: compare places, see every day, then every flight on that day and how to pay for it. A round trip does this once for each leg. */
import { D, P, UNSURE, fresh, $, esc, num, short, plural, and, uniq, median, today, addDays, addMonths, gap, day, longDate, medDate, shortDate, monthName, range, ago, isOld, checked, notLive, HIDES, phone, plainDate, popIs, I, opts, seg, airline, airlines, money, placesName, port, apLine, cityOf, codes, routeName, ACT, toast, tip, openPop, closePop, parseNum, party } from './lib.js';
import { S, me, save, home, trip, week, weekOf, many, matching, matchingPlaces, plan, canPay, price, empty, byCity, cities, dests, get, readCalls, seenPrices } from './store.js';
import { perkWords, clock, later, partOfDay, hours, taxWords, plusTax, bookLinks, seatCheck, checkProblem, legsOf, askFor, programs } from './flights.js';
import { isRound, oneWay, passed, sameSearch, returnFrom, canReturn, afterLanding, tooOld, optionOf, tight, transferSaid, STAYS, stayOf, inStay, landed, placeOrder } from './rules.js';
import { U, R, LEGS, GO, redraw, tabNow, openTrip, cabins, pay, form, redoBar, setWide, coach, seen, learnt, howGood, placeSorter, more, cashBox } from './search.js';
import { openDeal, dealPins } from './deals.js';
import { route, ring, slice, legList } from './shapes.js';
import { flag } from './flags.js';
import { cityPic, credits } from './photos.js';
import { drawMap } from './map.js';
const L = window.PointsHoggerLogin;

/* ---------- Legs ---------- */
const picksOf = (t) => ({ leg: LEGS[t.id] || 'out', ...t.picks });
/* picked flights are saved with the tab, so they're still there after a reload and on your other devices */
function setPicks(t, { leg, out, back }) {
  LEGS[t.id] = leg;
  if (out || back) t.picks = { ...(out && { out }), ...(back && { back }) }; else delete t.picks;
  save();
}
/* a cash price you typed is saved with its search, so it is still there next time. The newest 60 are kept */
function setCash(t, k, x) {
  const all = { ...t.cash }; delete all[k]; if (x) all[k] = x;
  t.cash = Object.fromEntries(Object.entries(all).slice(-60));
  for (const p of Object.values(t.picks || {})) if (p.k === k) p.cash = x || null;
  save();
}
/* the places searched, narrowed to one city */
function narrow(q, c) {
  const to = dests(q).filter((x) => cityOf(x) === c), whole = D.cityToken(c);
  /* keep the city's own name when all its airports are in, so a tracked price reads "London" */
  return { ...q, to: codes([whole]).every((x) => to.includes(x)) ? [whole] : to };
}
const latest = (...d) => d.sort().pop();
const outQ = (t) => ({ ...oneWay(t.q), d1: latest(t.q.d1, today()) });
/* where a round trip comes back from: the city of the flight picked, else the one being looked at */
function backCity(t) {
  const x = picksOf(t).out, all = cities(dests(t.q));
  return x ? cityOf(x.d) : R[t.id]?.city || (all.length === 1 ? all[0] : null);
}
function backQ(t) {
  const c = backCity(t); if (!c) return null;
  const q = oneWay(t.q);
  return { ...q, from: narrow(q, c).to, to: q.from, d1: latest(t.q.r1, t.q.d1, today()), d2: t.q.r2 };
}
/* the leg on screen. A one way search is just one leg. null: it isn't known yet where the return starts. */
function view(t) {
  if (!isRound(t.q) || picksOf(t).leg === 'out') return { id: t.id, t, q: outQ(t), back: false };
  const q = backQ(t); if (!q) return null;
  const id = t.id + '~back', key = [q.from, q.to, q.d1, q.d2].join('|');
  if (R[id] && R[id].key !== key) delete R[id];
  return { id, t, q, back: true, key };
}
const cur = () => { const t = tabNow(); return t && !passed(t.q) ? view(t) : null; };
const isMany = (v) => cities(dests(v.q)).length > 1;
const qOf = (v) => (R[v.id]?.city ? narrow(v.q, R[v.id].city) : v.q);
const blank = (x) => ({ date: null, city: null, sort: 'best', view: 'list', ...x });
/* on a return: the outbound flight picked. Days before it lands aren't offered, and points are counted after paying for it. */
const before = (v) => (v.back && picksOf(v.t).out) || null;
const firstDay = (v) => { const x = before(v); return x ? latest(v.q.d1, returnFrom(x)) : v.q.d1; };
/* and on a return, only the days your length of stay allows (it narrows what is loaded, so it costs nothing) */
const onTime = (v, o) => (!before(v) || o.date >= returnFrom(before(v))) && (!v.back || inStay(o.date, v.t.stay, before(v), v.t.q));
const mine = (f) => f.mine && !empty();

/* ---------- Getting the flights ---------- */
async function load(v) {
  const t = v.t, r = (R[v.id] = R[v.id] || blank({ date: v.back ? null : t.date, key: v.key })), run = (r.run = (r.run || 0) + 1);
  if (!v.back) delete t.date;
  r.err = '';
  try {
    if (isMany(v) && !r.city) {
      if (!r.many) { r.busy = true; redraw(true); const got = await many(v.q, 4, undefined, undefined, r.again); if (r.run !== run) return; r.again = false; r.many = got; U.fresh = true; }
    } else if (!r.trip) {
      r.busy = true; redraw(true); const got = await trip(qOf(v), null, r.again); if (r.run !== run) return; r.again = false;
      r.trip = got; r.weeks = {}; U.fresh = true;
    }
  } catch (e) { if (r.run !== run) return; r.err = e.message; }
  r.busy = false;
  if (cur()?.id === v.id) redraw(true);
}
/* the filters that seats.aero can apply, when the answer on screen was cut off. done: it has already been asked with them */
function wider(v, r) {
  const had = isMany(v) && !r.city ? r.many : r.trip, ask = askFor(v.t.f, v.q.cabin);
  return me.live && ask && (had?.more || had?.cut) ? { ask, k: JSON.stringify(ask), done: had.near?.[JSON.stringify(ask)] } : null;
}
/* which flight times fit the filters: the usual week, unless that was cut off and seats.aero has been asked with them */
function weekFor(v, r, date = r.date) {
  const start = weekOf(qOf(v), date).d1, a = wider(v, r), usual = r.weeks?.[start];
  return a?.done && !(Array.isArray(usual) && !usual.cut) ? { start, key: start + ' ' + a.k, ask: a.ask } : { start, key: start };
}
/* on a return: the day you land, while the flight times that decide its price are still to be looked up. Nothing is shown until then,
   so a price never appears and then goes. Only asked for when day prices have something that day, as it uses a search. */
function unchecked(v, r) {
  const x = before(v); if (!x?.arr || !me.live || !r?.trip || (isMany(v) && !r.city)) return null;
  const d = returnFrom(x);
  return r.trip.offers.some((o) => o.date === d) && !Array.isArray(r.weeks[weekFor(v, r, d).key]) ? d : null;
}
async function loadWeek(v) {
  const r = R[v.id]; if (!r?.trip || !me.live || (isMany(v) && !r.city)) return;
  const first = unchecked(v, r), date = first || r.date; if (!date) return;
  const { key, ask } = weekFor(v, r, date), w = r.weeks; if (w[key]) return;
  w[key] = 'busy'; const fresh = r.againWeek; r.againWeek = false; const got = await week(qOf(v), date, ask, fresh).catch((e) => { toast(e.message); return []; });
  w[key] = got; if (R[v.id] === r && r.weeks === w && cur()?.id === v.id) { U[first ? 'fresh' : 'freshList'] = true; redraw(true); }
}
/* live searches wait to be asked for. Sample flights cost nothing */
const waiting = (t) => me.live && !GO.has(t.id);
ACT.showf = () => { GO.add(tabNow().id); U.fresh = true; redraw(true); };
export function opened() {
  const v = cur(); if (!v || waiting(v.t)) return;
  const r = R[v.id];
  if (!r || (!r.busy && !r.err && (isMany(v) && !r.city ? !r.many : !r.trip))) load(v); else loadWeek(v);
}
/* the day prices this leg can offer. On a return, the day you land counts only the flights seen to leave after you.
   While comparing places there are no flight times to look at, so that day is left out. */
function legPrices(v) {
  const r = R[v.id], compare = isMany(v) && !r?.city, list = (compare ? r?.many : r?.trip?.offers) || [], x = before(v);
  if (!x?.arr) return list;
  let found = [];
  if (!compare) {
    const { start, key } = weekFor(v, r, returnFrom(x));
    found = uniq([start, key]).flatMap((k) => (Array.isArray(r.weeks[k]) ? r.weeks[k] : []));
  }
  return afterLanding(list, x, found);
}

/* ---------- Filters ---------- */
const okAir = (air, f) => !f.airs?.length || airline(air).some((a) => f.airs.includes(a));
const old = (o) => tooOld(o.at, S.set.hide);
const okOffer = (o, f, n) => !old(o) && fits(o, f, n);
const fits = (o, f, n) => !(f.stops === 0 && o.stop) && !(f.pts && o.miles > f.pts) && !(f.tax && o.taxes > f.tax) && !(f.progs?.length && !f.progs.includes(o.pid)) && !(o.seats && o.seats < n) && okAir(o.air, f);
const okTime = (when, want) => !(want && when && partOfDay(when) !== want);
/* layover airports and planes come from the flight's own details, so only flights that list them can match */
const okVia = (x, f) => !f.via?.length || (x.via || []).some((c) => f.via.includes(c));
const okCraft = (x, f) => !f.craft?.length || (x.craft || []).some((c) => f.craft.includes(c));
const okFlight = (x, f) => !(f.stops != null && x.stop > f.stops) && okAir(x.air, f) && okTime(x.dep, f.dep) && okTime(x.arr, f.arr) && !(f.max && x.mins > f.max * 60) && okVia(x, f) && okCraft(x, f);
/* departure and arrival times are chosen for each flight of a round trip on its own: the way home keeps its own two */
const legF = (f, back) => (back ? { ...f, dep: f.bdep, arr: f.barr } : f);
const homeward = (t) => isRound(t.q) && picksOf(t).leg === 'back';
const extra = (t) => { const f = legF(t.f, homeward(t)); return ['pts', 'tax', 'dep', 'arr', 'max'].filter((k) => f[k]).length + (f.progs?.length ? 1 : 0) + (f.airs?.length ? 1 : 0) + (f.via?.length ? 1 : 0) + (f.craft?.length ? 1 : 0) + (f.stops === 1 ? 1 : 0) + (t.q.all ? 1 : 0) + (t.q.mix ? 1 : 0); };
const any = (t) => extra(t) || t.f.mine || t.f.stops === 0;
/* filters that need flight times, which day prices don't have */
const timed = (f) => f.dep || f.arr || f.max || f.stops === 1 || f.via?.length || f.craft?.length;
/* four cabins fit one row on a phone with this one shortened */
const cabName = (k, name) => (k === 'premium' && phone() ? 'Premium' : name);
function filters(t) {
  const f = t.f, n = extra(t);
  return `<div class="chips trips"><button type="button" class="chip" id="f-non" data-do="fnon" aria-pressed="${f.stops === 0}">Nonstop</button><button type="button" class="chip" id="f-mine" data-do="fmine" aria-pressed="${!!mine(f)}">Fits my points</button><button type="button" class="chip" id="f-all" data-do="fall" aria-pressed="${n > 0}" aria-haspopup="dialog">${I.filter}All filters${n ? ' (' + n + ')' : ''}</button>${any(t) ? '<button type="button" class="btn plain" id="f-clear" data-do="fclear">Clear</button>' : ''}</div>`;
}
function refilter() { const v = cur(), r = v && R[v.id]; save(); if (r) r.show = 0; redraw(true); }
/* offered, not done by itself, because it costs searches */
function widerNote(v, r) {
  const a = wider(v, r); if (!a) return '';
  if (a.done) return a.done.cut ? '<p class="mut">Even with your filters there are more results than came back. These are the cheapest.</p>' : '';
  return `<div class="near"><p>Only the cheapest results are loaded, so your filters may be missing flights.</p><button type="button" class="btn soft" id="askf" data-do="askfiltered"${r.nearing ? ' disabled' : ''}>${r.nearing ? 'Searching…' : `Search with these filters (${isMany(v) && !r.city ? '1 to 4 searches' : 'up to 2 searches'})`}</button></div>`;
}
ACT.askfiltered = async () => {
  const v = cur(), r = R[v.id], a = wider(v, r); if (!a || r.nearing) return;
  const places = isMany(v) && !r.city, key = places ? 'many' : 'trip', had = r[key];
  r.nearing = true; redraw(true);
  try { const got = await (places ? matchingPlaces : matching)(qOf(v), a.ask, had); if (r[key] === had) r[key] = got; } catch (e) { toast(e.message); }
  r.nearing = false; U.freshList = true; redraw(true);
};
/* the results on screen, for the “not live” label and what it says is hidden */
const onScreen = (v, list) => list.filter((o) => o.cab === v.q.cabin && onTime(v, o) && fits(o, v.t.f, v.q.n));
/* one price per program, day and way of flying it, even where the day you land lists each flight */
const hiddenOld = (v, list) => uniq(onScreen(v, list).filter(old).map((o) => [o.id, o.pid, o.cab, o.stop, o.date].join())).length;
/* foot: a day's flights are listed, so the age goes under them and the first flight stays on a phone's first screen */
function freshness(v, list, foot) {
  const l = onScreen(v, list); if (!me.live) return '';
  return (l.length ? notLive({ days: S.set.hide, hidden: l.filter(old).length }) : '') + (foot ? '' : aged(v));
}
/* an answer saved from an earlier search (any account's): its age, and a way to ask again */
function aged(v) {
  const r = R[v.id], all = isMany(v) && !r.city, w = !all && r.date && r.weeks?.[weekFor(v, r).key], t = Math.min(...[all ? r.many?.saved : r.trip?.saved, w?.saved].filter(Boolean));
  return t < Infinity ? `<p class="mut small aged">From a search ${ago(t)}. <button type="button" class="btn plain" id="anew" data-do="anew">Search again (${all ? '1 to 4 searches' : 'up to 2 searches'})</button></p>` : '';
}
ACT.anew = () => { const v = cur(), r = R[v.id]; R[v.id] = blank({ city: r.city, date: r.date, key: r.key, again: true, againWeek: true }); redraw(true); };
/* the day's lowest price against each day's lowest seen on this route and cabin in the last year. Usual: the middle one */
function verdict(v, r) {
  const q = qOf(v), c = q.cabin, s = me.live && seenPrices(q, c, () => redraw(true)), l = r.trip.offers.filter((o) => o.date === r.date && o.cab === c), m = Math.min(...l.map((o) => o.m0 || o.miles));
  if (!s || !l.length) return '';
  return howGood(s, m, ` for ${esc(routeName(q))} in ${D.CABIN[c].label.toLowerCase()}`);
}
const allOld = () => `Everything found was last checked over ${S.set.hide} days ago. Press “Show all” above to see it.`;
/* the search itself changed, so both legs ask again */
function redo(t) {
  for (const id of [t.id, t.id + '~back']) { const r = R[id]; if (r) R[id] = blank({ city: r.city, date: r.date, key: r.key }); }
  redraw(true);
}
ACT.fnon = () => { const f = tabNow().f; if (f.stops === 0) delete f.stops; else f.stops = 0; refilter(); };
ACT.fmine = () => { const f = tabNow().f; if (empty()) return toast('Add your points first, on the My points page.'); f.mine = !f.mine; refilter(); };
ACT.fclear = () => { const t = tabNow(), wide = t.q.all || t.q.mix; t.f = {}; t.q.all = t.q.mix = false; setWide(t.q); closePop(); save(); if (wide) redo(t); else refilter(); };
function timeChoice(id, way, which, now) {
  const name = way ? way + which + ' time' : which[0].toUpperCase() + which.slice(1) + ' time';
  return `<h3>${name}</h3>${seg(id, [['', 'Any time'], ['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening']], now || '', name)}`;
}
function filterHTML(t) {
  const f = t.f, v = cur(), lf = legF(f, v.back), way = !isRound(t.q) ? '' : v.back ? 'Return ' : 'Outbound ', r = R[v.id], compare = isMany(v) && !r.city, l = (r.trip ? r.trip.offers : r.many || []).filter((o) => o.cab === t.q.cabin);
  /* keep what you ticked on show even if this list doesn't have it, so it can be unticked */
  const progs = uniq([...l.map((o) => o.pid), ...(f.progs || [])]).sort((a, b) => (D.PSHORT[a] < D.PSHORT[b] ? -1 : 1)), airs = uniq([...l.flatMap((o) => airline(o.air)), ...(f.airs || [])]).sort();
  const checks = (k, list, nm) => `<div class="chips">${list.map((x) => `<button type="button" class="chip sm" id="x-${k}-${String(x).replace(/\W+/g, '-')}" data-do="fset" data-k="${k}" data-v="${esc(x)}" aria-pressed="${!!f[k]?.includes(x)}">${esc(nm(x))}</button>`).join('')}</div>`;
  /* a cut-off answer may not mention every program, so offer them all */
  const cut = me.live && (compare ? r.many?.cut : r.trip?.more);
  if (cut) progs.push(...programs().filter((p) => !progs.includes(p))), progs.sort((a, b) => (D.PSHORT[a] < D.PSHORT[b] ? -1 : 1));
  return `<h3>Stops</h3>${seg('fstops', compare ? [['', 'Any'], [0, 'Nonstop']] : [['', 'Any'], [1, '1 or none'], [0, 'Nonstop']], f.stops ?? '', 'Stops')}` +
    (compare ? '<p class="mut small note">More choices, such as departure time, appear once you open a place.</p>' : `${timeChoice('fdep', way, 'departure', lf.dep)}${timeChoice('farr', way, 'arrival', lf.arr)}<p class="mut small note">Morning is 5 AM to noon, afternoon noon to 6 PM, evening 6 PM to 5 AM.</p>`) +
    `<div class="two"><label>Most points<input class="inp" id="fp" inputmode="numeric" placeholder="Any" value="${f.pts ? num(f.pts) : ''}"></label><label>Most taxes<select class="inp" id="ft">${opts([['', 'Any'], ...[25, 50, 100, 250, 500].map((x) => [x, '$' + x])], f.tax || '')}</select></label>` +
    (compare ? '' : `<label>Longest flight time<select class="inp" id="fm">${opts([['', 'Any'], ...[4, 6, 8, 12, 16, 20, 24, 30].map((x) => [x, x + ' hours'])], f.max || '')}</select></label>`) + '</div><p class="mut small note">Points and taxes are per person, for each flight. Flights whose taxes aren’t confirmed still show.</p>' +
    (progs.length ? `<h3>Booked with</h3>${checks('progs', progs, (p) => D.PSHORT[p])}` : '') + layovers(f, v, r, compare, checks) + (airs.length ? `<h3>Airline</h3>${checks('airs', airs, (a) => a)}${cut ? '<p class="mut small note">Only airlines in the results loaded so far are listed.</p>' : ''}` : '') +
    (me.live ? `<h3>Hide older than</h3>${seg('hideold', HIDES, S.set.hide, 'Hide results older than')}` : '') +
    `<h3>Search wider ${tip('wide')}</h3><div class="chips"><button type="button" class="chip sm" data-do="fwide" data-k="all" aria-pressed="${!!t.q.all}">Include high prices</button><button type="button" class="chip sm" data-do="fwide" data-k="mix" aria-pressed="${!!t.q.mix}">Allow a lower cabin for part of the trip</button></div>` +
    '<div class="row foot"><button type="button" class="btn plain" data-do="fclear">Clear all</button><button type="button" class="btn" data-do="fdone">Show flights</button></div>';
}
/* the airports people change planes at, and the planes, on the day being looked at. Not for comparing places: those have no flight times */
function layovers(f, v, r, compare, checks) {
  if (compare) return '';
  const w = r.weeks?.[weekFor(v, r).key], day = (Array.isArray(w) ? w : []).filter((x) => x.date === r.date && x.cab === v.q.cabin);
  const via = uniq([...day.flatMap((x) => x.via || []), ...(f.via || [])]).sort(), craft = uniq([...day.flatMap((x) => x.craft || []), ...(f.craft || [])]).sort();
  return (via.length ? `<h3>Layover in</h3>${checks('via', via, (c) => c)}<p class="mut small note">Picking an airport hides nonstop flights and ones that change planes elsewhere.</p>` : '') +
    (craft.length ? `<h3>Plane</h3>${checks('craft', craft, (c) => c)}<p class="mut small note">Flights that don’t say which plane they use are hidden while one is picked.</p>` : '');
}
ACT.fall = (d, b) => openPop(b, filterHTML(tabNow()), { cls: 'filters', label: 'All filters' });
ACT.fdone = () => closePop(true);
function again(b) {
  const p = document.querySelector('.pop.filters'); if (!p) return;
  const y = p.scrollTop, id = b?.id; p.innerHTML = filterHTML(tabNow()); p.scrollTop = y; refilter(); if (id) $(id)?.focus({ preventScroll: true });
}
/* pressed in the filters, or as “Show all” on the “not live” label */
ACT.hideold = (d, b) => { S.set.hide = +d.v; save(); U.freshList = true; if (b.closest('.pop')) again(b); else redraw(true); };
ACT.fstops = (d, b) => { const f = tabNow().f; if (d.v === '') delete f.stops; else f.stops = +d.v; again(b); };
ACT.fdep = (d, b) => { tabNow().f[cur().back ? 'bdep' : 'dep'] = d.v; again(b); };
ACT.farr = (d, b) => { tabNow().f[cur().back ? 'barr' : 'arr'] = d.v; again(b); };
ACT.fset = (d, b) => { const f = tabNow().f, l = f[d.k] || []; f[d.k] = l.includes(d.v) ? l.filter((x) => x !== d.v) : [...l, d.v]; again(b); };
ACT.fwide = (d) => { const t = tabNow(); t.q[d.k] = !t.q[d.k]; setWide(t.q); closePop(); save(); redo(t); };
export function tripChange(t) {
  if (['stay', 'staymin', 'staymax'].includes(t.id)) { setStay(tabNow(), t); return true; }
  const f = tabNow()?.f, v = cur(), r = v && R[v.id]; if (!r) return false;
  if (t.id === 'fp') { f.pts = parseNum(t.value); t.value = f.pts ? num(f.pts) : ''; } else if (t.id === 'ft') f.tax = +t.value; else if (t.id === 'fm') f.max = +t.value;
  else if (t.id === 'sort') { r.sort = t.value; U.freshList = true; redraw(true); return true; }
  else if (t.id === 'cash') { setCash(v.t, t.dataset.k, parseNum(t.value)); setTimeout(() => redraw(true), 0); return true; }
  else return false;
  refilter(); return true;
}

/* ---------- Prices by day ---------- */
function byDay(list, v) {
  const m = new Map(), out = new Map();
  for (const o of list) { if (!onTime(v, o)) continue; if (!m.has(o.date)) m.set(o.date, []); m.get(o.date).push({ ...o, cur: 'USD' }); }
  for (const [d, l] of m) { const p = plan({ date: d, cash: null, opts: l }, v.q.n, before(v)); if (!mine(v.t.f) || canPay(p)) out.set(d, { date: d, p, v: price(p) }); }
  const mid = median([...out.values()].map((d) => d.v));
  for (const d of out.values()) d.l = out.size < 4 ? 'b' : d.v <= mid * 0.88 ? 'a' : d.v <= mid * 1.1 ? 'b' : 'c';
  return out;
}
const daysOf = (v) => byDay(legPrices(v).filter((o) => o.cab === v.q.cabin && okOffer(o, v.t.f, v.q.n)), v);
/* the day picked for you */
const bestDay = (m) => [...m.values()].sort((a, b) => a.p.rank - b.p.rank)[0]?.date || null;

/* ---------- The page ---------- */
const gone = (t) => {
  const q = t.q, round = isRound(q);
  return `<section class="head"><div><h1>${esc(routeName(q))}</h1></div></section><section class="card empty"><h2>These dates have passed</h2><p class="mut">This search was for ${round ? 'departing ' : ''}${range(q.d1, q.d2)}${round ? ', returning ' + range(q.r1, q.r2) : ''}. Pick new days, then press Search.</p><button type="button" class="btn" id="redate" data-do="redate" data-k="${q.d2 < today() ? 'out' : 'back'}">Pick new dates</button></section>`;
};
/* which airports a search covers, said under its name when a place stands for several */
function covers(q) {
  const from = codes(q.from), to = dests(q), list = (l) => (l.length > 8 ? l.slice(0, 8).join(', ') + ' and more' : l.join(', '));
  const said = cities(to).length > 1 ? from.length > 1 && 'Leaving from ' + list(from) : (from.length > 1 || to.length > 1) && 'Airports: ' + list(from) + ' to ' + list(to);
  return said ? `<p class="mut small">${esc(said)}</p>` : '';
}
export function tripPage(t) {
  t.f = t.f || {};
  if (passed(t.q)) return gone(t);
  const round = isRound(t.q), v = view(t), r = v && R[v.id], compare = v && isMany(v) && !r?.city, q = outQ(t), city = R[t.id]?.city;
  const name = city ? placesName(q.from) + ' to ' + city : routeName(q);
  const tr = v && S.tracks.find((x) => sameSearch(x.q, qOf(v)));
  const label = round ? (v?.back ? 'Track return price' : 'Track outbound price') : 'Track price';
  const h = (r?.city ? `<button type="button" class="btn plain back" id="back" data-do="back">${I.left}All places</button>` : '') + `<section class="head trip"><div><h1${city ? '' : ' class="onmini"'}>${esc(name)}</h1><p class="mut">Prices are per person${round ? ', for one flight' : ''}.</p>${covers(city ? narrow(q, city) : q)}</div>` +
    (tr ? `<a class="btn soft" href="#tracked">${I.check}Tracked</a>` : `<button type="button" class="btn soft" id="trk" data-do="track"${waiting(t) || !r || r.busy || r.err ? ' disabled' : ''}>${I.track}${label}</button>`) + '</section>' + coach('track', !tr && seen('pay') && !S.tracks.length) +
    (round ? legs(t) + stayBox(t) + summary(t) + (v?.back ? returnNote(v) : '') : '');
  if (!v) return h + '<section class="card empty"><h2>Pick where you’re going first</h2><p class="mut">Open a place under Outbound. The return starts from that city.</p><button type="button" class="btn" id="toout" data-do="goleg" data-v="out">See outbound</button></section>';
  if (v.back && firstDay(v) > v.q.d2) return h + `<section class="card empty"><h2>No return days left</h2><p class="mut">Your outbound flight lands ${medDate(returnFrom(before(v)))}, after your last return day, ${medDate(v.q.d2)}. Pick later return days, or another outbound flight.</p><button type="button" class="btn" id="redate" data-do="redate" data-k="back">Pick return days</button></section>`;
  if (waiting(t)) return h + `<section class="card empty"><h2>Flights aren’t loaded</h2><p class="mut">Nothing is searched until you press. Showing them uses ${compare ? '1 to 4' : v.back && before(v) ? 'up to 3' : 'up to 2'} searches.</p><button type="button" class="btn" id="showf" data-do="showf">Show flights</button></section>`;
  if (!r || r.busy || (!r.err && (!(compare ? r.many : r.trip) || unchecked(v, r)))) return h + (compare ? `<div class="card board">${'<div class="sk line"></div>'.repeat(7)}</div>` : `<div class="split"><div class="card sk tall"></div><div class="col">${'<div class="sk line"></div>'.repeat(6)}</div></div>`);
  if (r.err) return h + `<section class="card empty"><h2>Search didn’t work</h2><p class="mut">${esc(r.err)}</p><button type="button" class="btn" id="again" data-do="again">Try again</button></section>`;
  return h + (compare ? board(v, r) : one(v, r));
}
/* ---------- Back and Forward ----------
   Opening a place from the comparison adds a step to the browser's history, so Back (or a phone's back swipe) returns to the comparison.
   A step remembers which search and leg it belongs to; one left over from a search since changed is ignored. */
const searchKey = (t) => JSON.stringify([t.q.from, t.q.to, t.q.d1, t.q.d2, t.q.r1, t.q.r2]);
const stepFor = (v, city, date) => ({ view: v.id, q: searchKey(v.t), city: city || null, date: date || null });
const openCity = (r, city, date) => Object.assign(r, { city, date, trip: null, hops: null, month: null, open: null, show: 0 });
/* shows what a history step remembers. It only changes what is loaded; the caller redraws. true: something changed */
export function goStep(s) {
  const id = s?.view?.replace(/~back$/, ''), t = id && S.tabs.find((x) => x.id === id);
  if (!t || passed(t.q) || s.q !== searchKey(t) || (s.view !== id && !isRound(t.q))) return false;
  const leg = s.view === id ? 'out' : 'back', was = LEGS[id];
  LEGS[id] = leg;
  const v = view(t);
  if (!v || (s.city && !cities(dests(v.q)).includes(s.city))) { LEGS[id] = was; return false; }
  const r = (R[v.id] = R[v.id] || blank({ date: v.back ? null : t.date, key: v.key }));
  if ((r.city || null) !== s.city) { openCity(r, s.city, s.date); r.busy = false; r.err = ''; r.run = (r.run || 0) + 1; }
  return true;
}
addEventListener('popstate', (e) => {
  if (!S || !goStep(e.state)) return;
  /* a change of address redraws by itself; the same page has to be redrawn here */
  if (e.state.view.replace(/~back$/, '') === tabNow()?.id && location.hash === '#s-' + tabNow().id) { closePop(); U.fresh = true; redraw(true); }
});
ACT.back = () => {
  const v = cur(), r = R[v.id], s = history.state;
  /* the same step as the browser's own Back, so Forward still works after it */
  if (s?.city && s.view === v.id && s.city === r.city && s.q === searchKey(v.t)) return history.back();
  r.city = r.trip = r.date = r.hops = r.month = null; U.fresh = true; redraw(true);
};
ACT.again = () => load(cur());
/* a place on the cheap flights page opens a tab; inside a search it opens that place */
ACT.place = (d) => {
  if (!tabNow()) return openDeal(d);
  const v = cur(), s = history.state, here = stepFor(v);
  /* this step is the comparison; add one on top of it for the place */
  if (s?.view && s.view !== v.id) history.pushState(here, ''); else history.replaceState(here, '');
  history.pushState(stepFor(v, d.c, d.day), '');
  openCity(R[v.id], d.c, d.day || null); U.fresh = true; load(v); scrollTo({ top: 0 });
};
ACT.mcabin = (d) => {
  const t = tabNow(); t.q.cabin = d.v; S.q = t.q; save(); form(); redoBar(); U.fresh = true;
  for (const id of [t.id, t.id + '~back']) if (R[id]) Object.assign(R[id], { many: null, busy: false, run: (R[id].run || 0) + 1 });
  redraw(true);
};

/* ---------- Round trip: the two legs, and the whole price ---------- */
const clockOn = (s) => medDate(s.slice(0, 10)) + ', ' + clock(s);
/* departure and arrival in full, each with its day, time and airport */
function ends(x) {
  const end = (label, when, code) => `<li><small>${label}</small><b>${when}</b><span>${esc(port(code))}</span></li>`;
  return `<ul class="ends">${end('Departs', x.dep ? clockOn(x.dep) : medDate(x.date) + ', time not confirmed', x.o)}${end('Arrives', x.arr ? clockOn(x.arr) : 'Day and time not confirmed', x.d)}</ul>` + (x.dep ? '<p class="mut small">Times are local at each airport.</p>' : '');
}
const asFlight = (x) => x && { date: x.date, cash: x.cash, opts: x.opts };
function legs(t) {
  const p = picksOf(t), q = outQ(t), city = backCity(t), r1 = latest(t.q.r1, t.q.d1, today());
  const one = (k, title, route, x, wait) => `<button type="button" id="leg-${k}" data-do="goleg" data-v="${k}" aria-pressed="${p.leg === k}"><small>${title}</small><b>${esc(route)}</b><span>${x ? I.check + 'Picked ' + medDate(x.date) : wait}</span></button>`;
  return `<div class="legs" role="group" aria-label="Which flight you are picking">${one('out', '1. Outbound', placesName(q.from) + ' to ' + (p.out ? cityOf(p.out.d) : R[t.id]?.city || placesName(q.to)), p.out, range(q.d1, q.d2))}${one('back', '2. Return', (city || placesName(q.to)) + ' to ' + placesName(q.from), p.back, range(r1, t.q.r2) + (R[t.id + '~back'] ? '' : '. Opening it uses searches.'))}</div>`;
}
/* round trip by length of stay: nights from landing to flying home */
function stayBox(t) {
  const k = t.stay?.k || '', s = stayOf(t.stay), x = picksOf(t).out, num_ = (id, val) => `<input class="inp" id="${id}" inputmode="numeric" aria-label="${id === 'staymin' ? 'Fewest' : 'Most'} nights" value="${val ?? ''}">`;
  const said = !s ? 'Pick a length of stay to see only the return days that fit. It costs no searches.' : x ? `Return days ${range(...[s.min, s.max].map((d) => addDays(landed(x), d)))}: ${s.min} to ${s.max} nights after you land.` : `${s.min} to ${s.max} nights after you land. Pick an outbound to narrow the days further.`;
  return `<div class="stayl"><label>Stay<select class="inp" id="stay">${opts(STAYS, k)}</select></label>${k === 'own' ? `<span>${num_('staymin', s?.min)} to ${num_('staymax', s?.max)} nights</span>` : ''}<small class="mut">${esc(said)}</small></div>`;
}
function setStay(t, el) {
  if (el.id === 'stay') { const [a, z] = el.value.split('-'); t.stay = el.value === 'own' ? { k: 'own', min: t.stay?.min ?? 3, max: t.stay?.max ?? 7 } : el.value ? { k: el.value, min: +a, max: +z } : undefined; }
  else { const n = Math.min(180, parseNum(el.value)), s = { ...t.stay, k: 'own', [el.id === 'staymin' ? 'min' : 'max']: n }; if (s.max < s.min) s[el.id === 'staymin' ? 'max' : 'min'] = n; t.stay = s; }
  if (!t.stay) delete t.stay;
  save(); U.fresh = true; setTimeout(() => redraw(true), 0);
}
function totalWords(t, n) {
  const m = (x) => x / n, parts = [];
  if (t.miles) parts.push(num(m(t.miles)) + ' points' + (t.unknown === 2 || (t.unknown && !t.taxes) ? ', taxes not confirmed' : ' + ' + (t.approx ? 'about ' : '') + money(m(t.taxes)) + ' taxes' + (t.unknown ? ', plus unconfirmed taxes for one flight' : '')));
  if (t.cash) parts.push(money(m(t.cash)) + ' cash');
  return parts.join(', plus ');
}
function together(pr, n) {
  const t = P.totals(pr.legs), [a, b] = pr.legs, cash = pr.legs.filter((l) => l.p.verdict === 'cash').length;
  const why = (l) => (l.covered ? '' : l.p.best?.reach ? 'you’re ' + shortText(l.p.best) : 'none of your points work with ' + D.PSHORT[l.p.cheapest.pid]);
  let said, bad = false;
  if (pr.verdict === 'both') said = cash === 2 ? 'Cash is the better deal for both flights.' : cash ? 'Both covered: pay cash for one and points for the other.' : 'Your points cover both flights.';
  else if (pr.verdict === 'setup') said = 'Add your points and the app shows if they cover both flights.';
  else if (pr.verdict === 'seats') said = 'One of these flights doesn’t have enough seats.';
  else { bad = true; said = pr.verdict === 'one' ? `Your points don’t cover both: after the ${a.covered ? 'outbound' : 'return'}, ${why(a.covered ? b : a)} for the ${a.covered ? 'return' : 'outbound'}.` : 'Your points don’t cover these flights.'; }
  return `<div class="do${bad ? ' no' : ''}" role="status"><b>Both flights${n > 1 ? `, ${n} travelers` : ''}: ${totalWords(t, 1)}</b>${n > 1 ? `<span>Per person: ${totalWords(t, n)}</span>` : ''}<span>${esc(said)}</span>${pr.verdict === 'setup' ? '<a class="btn" href="#points">Add my points</a>' : ''}</div>`;
}
function summary(t) {
  const p = picksOf(t); if (!p.out && !p.back) return '';
  const n = t.q.n, both = p.out && p.back, pr = both ? P.pair(asFlight(p.out), asFlight(p.back), n, S) : null;
  const leg = (k, i) => {
    const x = p[k], title = k === 'out' ? 'Outbound' : 'Return';
    if (!x) return `<li class="wait"><h3>${title}</h3><p class="mut">Pick your ${title.toLowerCase()} flight${p.leg === k ? ' below' : ''} to see the total, and whether your points cover both.</p>${p.leg === k ? '' : `<button type="button" class="btn" id="go-${k}" data-do="goleg" data-v="${k}">See ${title.toLowerCase()} flights</button>`}</li>`;
    const l = pr ? pr.legs[i] : { p: plan(asFlight(x), n) }, way = pr ? l.way : l.p.verdict === 'points' ? l.p.best : null;
    const c = l.p.cheapest, o = (way && x.opts.find((y) => y.pid === way.pid)) || c;
    const how = way ? sendText(way) + '. You’ll have ' + leftText(way) + '.' : l.p.verdict === 'cash' ? 'Pay ' + money(l.p.cash) + ' cash for this one' + forN(n) + '.' : l.p.verdict === 'short' ? (l.p.best.reach ? 'You’re ' + shortText(l.p.best) + forN(n) + '.' : 'None of your points work with ' + D.PSHORT[c.pid] + '.') : '';
    return `<li><div class="row"><h3>${title}</h3><button type="button" class="btn plain" id="rm-${k}" data-do="unpick" data-v="${k}" aria-label="Remove ${title.toLowerCase()} flight">Remove</button></div><p><b>${medDate(x.date)}</b>${x.dep ? ` · ${clock(x.dep)} – ${clock(x.arr)}` : ''}</p>${line(x, stopText(x))}<p><b>${num(o.miles)} points${o.taxes == null ? '' : esc(plusTax(o)) + ' taxes'}</b> per person, with ${esc(D.PSHORT[o.pid])}${o.taxes == null ? ', taxes not confirmed' : ''}</p>${how ? `<p class="paid">${way ? slice(way) : ''}<span>${esc(how)}</span></p>` : ''}${way ? bonusLine(way, 'p') : l.p.verdict === 'short' && l.p.best.reach ? bonusLine(l.p.best, 'p') : ''}${me.live && o.at ? `<p class="mut small">Not live. Last checked ${ago(o.at)}.</p>` : ''}${booking(o, n, k, x.cab)}${more('m-' + k, 'Flight and transfer details', `${ends(x)}<p class="mut">${esc([airlines(x.air), x.nums, stopText(x), D.CABIN[x.cab].label].filter(Boolean).join(', '))}</p>${waitLine(way, 'p')}`)}</li>`;
  };
  const warn = both ? [p.out.d !== p.back.o ? `You land at ${port(p.out.d)} and fly back from ${port(p.back.o)}.` : '', p.out.o !== p.back.d ? `You leave from ${port(p.out.o)} and come back to ${port(p.back.d)}.` : '', tight(p.out, p.back) == null ? '' : `Your return leaves only ${hours(tight(p.out, p.back))} after you land. These are two separate tickets, so a late first flight could cost you the second.`].filter(Boolean) : [];
  return `<section class="card picked"><h2>Your round trip</h2><ol>${leg('out', 0)}${leg('back', 1)}</ol>${warn.map((w) => `<p class="bad">${esc(w)}</p>`).join('')}${both ? together(pr, n) + '<p class="mut small">These are two one way awards: book each on its own. Not confirmed: check both actual bookings before sending points, because they can’t come back.</p>' : ''}</section>`;
}
function returnNote(v) {
  const x = before(v);
  const said = !x ? 'No outbound flight picked yet, so some of these may leave before you land.' : x.arr ? 'Only flights leaving after you land, ' + clockOn(x.arr) + ', are shown. Points are counted after paying for your outbound.' : 'Your outbound’s arrival time isn’t listed, so returns start ' + medDate(returnFrom(x)) + '. Points are counted after paying for your outbound.';
  return `<p class="mut">${said}</p>`;
}
ACT.goleg = (d) => { LEGS[tabNow().id] = d.v; U.fresh = true; redraw(true); };
ACT.unpick = (d) => { const t = tabNow(), p = picksOf(t); delete p[d.v]; setPicks(t, p); redraw(true); };
/* pick the flight that is open, then move to the other leg if it still needs one */
ACT.choose = (d) => {
  const v = cur(), r = R[v.id], found = dayFlights(v, r)?.find((p) => p.x.k === d.k); if (!found) return;
  const p = picksOf(v.t), k = v.back ? 'back' : 'out', other = v.back ? 'out' : 'back';
  p[k] = { ...found.x, cash: v.t.cash?.[found.x.k] ?? null };
  const clash = p.out && p.back && (!canReturn(p.out, p.back) || cityOf(p.out.d) !== cityOf(p.back.o) || !inStay(p.back.date, v.t.stay, p.out));
  if (clash) { delete p[other]; toast(v.back ? 'That return doesn’t fit your outbound, so pick the outbound again.' : 'Your return no longer fits, so pick it again.'); }
  /* only move on when the button said it would: opening the other leg can use searches */
  r.open = null; if (!clash && !p[other]) p.leg = other;
  setPicks(v.t, p);
  U.fresh = true; redraw(true); scrollTo({ top: 0, behavior: 'smooth' });
};

/* ---------- Comparing places ---------- */
function rowsOf(v) {
  const out = [];
  for (const [c, l] of byCity(legPrices(v).filter((o) => okOffer(o, v.t.f, v.q.n)))) { const ds = byDay(l, v); if (ds.size) { const b = ds.get(bestDay(ds)); out.push({ c, ds, b, v: b.v, date: b.date, tax: optionOf(b.p).taxes }); } }
  return out.sort(placeOrder(S.set.psort));
}
function board(v, r) {
  const t = v.t, q = v.q, d1 = firstDay(v), n = gap(d1, q.d2) + 1, rows = rowsOf(v), none = cities(dests(q)).filter((c) => !rows.some((x) => x.c === c));
  const list = legPrices(v);
  let h = `<div class="tools cabs">${seg('mcabin', cabins.map(([k, name]) => [k, cabName(k, name)]), q.cabin, 'Cabin')}${r.view === 'map' ? '' : placeSorter()}<span class="sp"></span>${seg('mview', [['list', I.list + 'List'], ['map', I.map + 'Map']], r.view, 'Show as')}</div>` + filters(t) + widerNote(v, r) + freshness(v, list);
  if (!rows.length) return h + `<section class="card empty"><h2>No seats found</h2><p class="mut">${me.live && hiddenOld(v, list) ? allOld() : any(t) ? 'Clear the filters, or try other dates.' : 'Try other dates or another cabin.'}</p></section>`;
  if (r.view === 'map') return h + '<div class="map" id="map"></div>';
  h += `<div class="card board${U.fresh ? ' fresh' : ''}"><div class="brow bh"><span>Place</span><span class="ax"><i>${shortDate(d1)}</i><em>Each bar is a day ${tip('colour')}</em><i>${shortDate(q.d2)}</i></span><span class="r">Best day, per person</span></div>` + rows.map((x, i) => {
    let cells = ''; for (let k = 0; k < n; k++) cells += `<i class="${x.ds.get(addDays(d1, k))?.l || ''}"></i>`;
    const o = optionOf(x.b.p);
    return `<button type="button" class="brow" data-do="place" data-c="${esc(x.c)}" data-day="${x.b.date}" style="--i:${i}">${cityPic(x.c)}<span><b>${flag(x.c)}${esc(x.c)}</b>${apLine(o)}<small>${medDate(x.b.date)}</small>${me.live && isOld(o.at) ? checked(o.at) : ''}</span><span class="strip" aria-hidden="true">${cells}</span><span class="r"><b>${num(x.b.v)}</b><small>${o.taxes == null ? 'taxes not confirmed' : '+ ' + esc(taxWords(o))}</small>${pay(x.b.p)}</span></button>`;
  }).join('') + '</div>' + credits();
  return h + (none.length ? `<p class="mut">Nothing found for ${esc(none.length > 8 ? none.slice(0, 8).join(', ') + ' and ' + (none.length - 8) + ' more' : and(none))}.</p>` : '');
}
ACT.mview = (d) => { R[cur().id].view = d.v; U.fresh = true; redraw(true); };
export function maps() {
  const el = $('map'); if (!el) return;
  const t = tabNow(), v = t && cur(); if (t && !v) return;
  const from = D.BY[codes(v ? v.q.from : home() || [])[0]]; if (!from) { el.innerHTML = '<p class="mapnote">There’s no map position for where you’re leaving from. Use the list.</p>'; return; }
  const list = v ? rowsOf(v).map((x) => [x.c, x.b.p, x.b.date]) : dealPins();
  drawMap(el, from, list.filter(([c]) => D.CITY[c]).map(([c, p, date]) => { const a = D.CITY[c].list[0]; return { id: c, name: c, code: a.c, lat: a.lat, lon: a.lon, miles: price(p), ok: canPay(p), day: date }; }));
}

/* ---------- One leg: a calendar and the flights ---------- */
const moreButton = (r) => (r.trip.more ? '<button type="button" class="btn plain" id="lm" data-do="loadmore">Load higher prices too (1 search)</button>' : '');
function one(v, r) {
  const t = v.t, q = v.q;
  if (!r.trip.offers.length) return nothing(v, r);
  const list = legPrices(v), low = (k) => Math.min(...list.filter((o) => o.cab === k && onTime(v, o) && okOffer(o, t.f, q.n)).map((o) => o.miles)), ds = daysOf(v);
  const h = `<div class="tools cabs">${seg('mcabin', cabins.map(([k, name]) => { const m = low(k); return [k, `<span>${cabName(k, name)}<small>${Number.isFinite(m) ? 'from ' + short(m) : r.trip.more ? 'none yet' : 'none'}</small></span>`]; }), q.cabin, 'Cabin')}</div>` + filters(t) + widerNote(v, r) + freshness(v, list, ds.size);
  if (!ds.size) return h + `<section class="card empty"><h2>No ${D.CABIN[q.cabin].label.toLowerCase()} seats found</h2><p class="mut">${me.live && hiddenOld(v, list) ? allOld() : any(t) ? 'Clear the filters, or try another cabin.' : v.back && stayOf(v.t.stay) ? 'Nothing fits your length of stay. Pick another stay, or Any stay.' : before(v) ? 'Nothing leaves after you land. Try another cabin, later return days or another outbound.' : 'Try another cabin or other dates.'}${r.trip.more ? ' Only the cheapest results are loaded so far.' : ''}</p>${moreButton(r)}</section>`;
  if (!ds.has(r.date)) { r.date = bestDay(ds); r.month = null; r.open = null; }
  const small = phone(), top = [...ds.values()].sort((a, b) => a.p.rank - b.p.rank).slice(0, small ? 3 : 4);
  /* with one airport at each end, every card would repeat the same pair */
  const pairs = codes(q.from).length > 1 || codes(dests(q)).length > 1;
  const days = top.map((d) => `<button type="button" id="b-${d.date}" data-do="day" data-k="${d.date}" aria-pressed="${d.date === r.date}"><small>${small ? plainDate(d.date) : medDate(d.date)}</small><b>${num(d.v)}</b>${pairs ? apLine(optionOf(d.p)) : ''}</button>`).join('');
  const list_ = `<section class="col" id="list">${dayList(v, r, ds)}</section>`;
  /* on a phone the flights come first: the cheapest days as a strip, and the calendar behind “All dates” */
  if (small) return h + coach('day') + `<h2 class="dh">Cheapest days ${tip('days')}</h2><div class="best three">${days}<button type="button" id="alld" data-do="dates" aria-haspopup="dialog">${I.calendar}<small>All dates</small></button></div>` + list_ + moreButton(r);
  return h + `<div class="split${U.fresh ? ' fresh' : ''}"><section class="card calcard">${coach('day')}<h2>Cheapest days ${tip('days')}</h2><p class="mut small">Points per person, one way.</p><div class="best">${days}</div>${cal(v, r, ds)}</section>${list_}</div>`;
}
const datesBox = () => {
  const v = cur(), r = R[v.id];
  return `<div class="row"><h3>All dates</h3><button type="button" class="btn" data-do="fdone">Done</button></div><p class="mut small">Points per person, one way.</p><div class="calcard">${cal(v, r, daysOf(v), true)}</div>`;
};
ACT.dates = (d, b) => openPop(b, datesBox(), { cls: 'dates', label: 'All dates' });
/* sheet: inside the phone's “All dates” box, where the button that loads more would leave the box out of date */
function cal(v, r, ds, sheet) {
  const q = v.q, m = r.month || r.date.slice(0, 7), first = new Date(m + '-01T12:00:00'), count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  let c = '<span></span>'.repeat(first.getDay());
  for (let i = 1; i <= count; i++) {
    const k = m + '-' + String(i).padStart(2, '0'), d = ds.get(k), name = day(k, { month: 'long', day: 'numeric', year: 'numeric' });
    c += d ? `<button type="button" class="day ${d.l}" id="d-${k}" data-do="day" data-k="${k}" aria-pressed="${k === r.date}" aria-label="${name}, ${num(d.v)} points"><span>${i}</span><b>${short(d.v)}</b></button>` : `<button type="button" class="day" disabled aria-label="${name}, no seats"><span>${i}</span></button>`;
  }
  return `<div class="row calhead"><h2>${monthName(m)} ${tip('colour')}</h2><div><button type="button" class="icon" id="mp" data-do="month" data-n="-1" aria-label="Earlier month"${m <= firstDay(v).slice(0, 7) ? ' disabled' : ''}>${I.left}</button><button type="button" class="icon" id="mn" data-do="month" data-n="1" aria-label="Later month"${m >= q.d2.slice(0, 7) ? ' disabled' : ''}>${I.right}</button></div></div>` +
    `<div class="wk">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((x) => `<span>${x}</span>`).join('')}</div><div class="days">${c}</div><div class="key"><span><i class="a"></i>Cheap</span><span><i class="b"></i>Usual</span><span><i class="c"></i>High</span></div>` +
    (timed(legF(v.t.f, v.back)) ? '<p class="mut small note">Day prices don’t know departure or arrival time, flight time or “1 or none”. Those filter the flight list.</p>' : '') +
    (r.trip.more ? '<p class="mut small note">Only the cheapest results are loaded, so some pricier seats may be missing.</p>' : '') + (sheet ? '' : moreButton(r));
}
ACT.month = (d, b) => {
  const r = R[cur().id]; r.month = addMonths((r.month || r.date.slice(0, 7)) + '-01', +d.n); redraw(true);
  const p = popIs('alld') && document.querySelector('.pop.dates');
  if (p) { p.innerHTML = datesBox(); $(b.id)?.focus({ preventScroll: true }); }
};
ACT.day = (d, b) => {
  const sheet = !!b?.closest('.pop'); if (sheet) closePop(); learnt('day');
  Object.assign(R[cur().id], { date: d.k, month: null, open: null, show: 0 }); U.freshList = true; redraw(true);
  if (sheet) $('alld')?.focus({ preventScroll: true });
  else if (innerWidth <= 960 && !phone()) $('list').scrollIntoView({ behavior: 'smooth' });
};
ACT.loadmore = async (d, b) => { const v = cur(), r = R[v.id]; b.disabled = true; b.textContent = 'Loading…'; try { r.trip = await trip(qOf(v), r.trip); } catch (e) { toast(e.message); } redraw(true); };

/* flight times for this day that are only missing because they are old */
const oldFlights = (v, r, w) => Array.isArray(w) && w.some((x) => x.date === r.date && x.cab === v.q.cabin && x.opts.some(old));
function dayFlights(v, r) {
  const q = qOf(v), f = legF(v.t.f, v.back), w = r.weeks?.[weekFor(v, r).key];
  if (me.live && (!w || w === 'busy')) return null;
  let l = (w || []).filter((x) => x.date === r.date && x.cab === q.cabin && okFlight(x, f)).map((x) => ({ ...x, opts: x.opts.filter((o) => okOffer({ ...o, stop: x.stop, air: x.air }, { ...f, stops: null }, q.n)) })).filter((x) => x.opts.length);
  /* no flight times for this day: show the prices anyway */
  if (!l.length && !timed(f) && !oldFlights(v, r, w)) l = r.trip.offers.filter((o) => o.date === r.date && o.cab === q.cabin && okOffer(o, f, q.n)).map((o) => ({ k: [o.date, o.pid, o.stop, o.o, o.d, o.cab].join(), cab: o.cab, o: o.o, d: o.d, date: o.date, dep: null, arr: null, mins: null, stop: o.stop, via: [], air: o.air, nums: '', craft: [], opts: [{ ...o, cur: 'USD' }] }));
  if (before(v)) l = l.filter((x) => canReturn(before(v), x));
  return l.map((x) => ({ ...plan({ ...x, cash: v.t.cash?.[x.k] ?? null }, q.n, before(v)), x })).filter((p) => !mine(f) || canPay(p));
}
const SORTS = [['best', 'Best for me'], ['pts', 'Fewest points'], ['fast', 'Shortest'], ['early', 'Leaves first'], ['arrive', 'Arrives first']];
/* best: cheapest to pay, with each hour of travel counted as about 800 points */
const BY = { best: (p) => p.rank + (p.x.mins || 0) / 5, pts: price, fast: (p) => p.x.mins || 1e6, early: (p) => Date.parse(p.x.dep || '2100-01-01'), arrive: (p) => Date.parse(p.x.arr || '2100-01-01') };
function dayList(v, r, ds) {
  const keys = [...ds.keys()].sort(), i = keys.indexOf(r.date), l = dayFlights(v, r);
  const title = `<h2>${longDate(r.date)}</h2>`, count = `<p class="mut">${l ? plural(l.length, 'flight') + ', one way' : 'Getting flight times…'}</p>`, sort = `<select class="inp" id="sort" aria-label="Sort flights">${opts(SORTS, r.sort)}</select>`;
  const arrows = `<div class="two2"><button type="button" class="icon" id="dp" data-do="day" data-k="${keys[i - 1] || ''}" aria-label="Day before"${i > 0 ? '' : ' disabled'}>${I.left}</button><button type="button" class="icon" id="dnx" data-do="day" data-k="${keys[i + 1] || ''}" aria-label="Day after"${i < keys.length - 1 ? '' : ' disabled'}>${I.right}</button></div>`;
  let h = phone() ? `<div class="dayhead"><div class="row">${title}${arrows}</div><div class="row sortline">${count}${sort}</div></div>`
    : `<div class="dayhead"><div class="row"><div>${title}${count}</div>${arrows}</div>${sort}</div>`;
  if (!l) return h + '<div class="sk line"></div>'.repeat(5);
  const foot = aged(v) + verdict(v, r);
  if (!l.length) return h + foot + `<section class="card empty"><h2>No flights match</h2><p class="mut">${oldFlights(v, r, r.weeks?.[weekFor(v, r).key]) ? `The flight times for this day include some last checked over ${S.set.hide} days ago, which are hidden. Change “Hide older than” under All filters to see them.` : 'Clear a filter or pick another day.'}</p></section>`;
  l.sort((a, b) => BY[r.sort](a) - BY[r.sort](b) || a.rank - b.rank);
  const cut = r.show || 10, fresh = U.freshList || U.fresh;
  const part = r.weeks?.[weekFor(v, r).key]?.cut ? '<p class="mut small">This week has more flights than came back, so only the cheapest are listed.</p>' : '';
  return h + part + coach('flight', seen('day')) + `<ul class="fl${fresh ? ' fresh' : ''}">${l.slice(0, cut).map((p, n) => flight(p, v, r, n)).join('')}</ul>${l.length > cut ? `<button type="button" class="btn soft" id="mf" data-do="moref">Show ${Math.min(20, l.length - cut)} more of ${l.length}</button>` : ''}` + foot;
}
ACT.moref = () => { const r = R[cur().id]; r.show = (r.show || 10) + 20; redraw(true); };
const stopText = (x) => (x.stop ? plural(x.stop, 'stop') + (x.via.length ? ', ' + x.via.join(', ') : '') : 'Nonstop');
/* the route line. Waits show once the legs have been asked for */
const line = (x, words) => { const got = x.opts.map((y) => BOOK.get(y.id)).find((b) => b?.answer); return route(x, got && legsOf(got.answer, x), words); };
const chosen = (v, x) => isRound(v.t.q) && picksOf(v.t)[v.back ? 'back' : 'out']?.k === x.k;
/* said on a row when the other flight of a round trip is picked and the two are close together */
function rush(v, x) {
  if (!isRound(v.t.q)) return '';
  const picked = picksOf(v.t)[v.back ? 'out' : 'back'], m = v.back ? tight(picked, x) : tight(x, picked);
  return m == null ? '' : `<small class="bad">${v.back ? `Only ${hours(m)} after you land` : `Your return leaves ${hours(m)} after this lands`}</small>`;
}
function flight(p, v, r, n) {
  const x = p.x, on = r.open === x.k, plus = x.dep ? later(x.dep, x.arr) : 0, o = (canPay(p) && x.opts.find((y) => y.pid === p.best.pid)) || p.cheapest;
  return `<li class="card${on ? ' on' : ''}" style="--i:${n}"><button type="button" class="fr" id="fl-${esc(x.k)}" data-do="open" data-k="${esc(x.k)}" aria-expanded="${on}"><span class="t">${x.dep ? `<b>${clock(x.dep)} – ${clock(x.arr)}${plus ? `<sup>${plus > 0 ? '+' : ''}${plus}</sup>` : ''}</b><small>${hours(x.mins)}</small><small>${esc(airlines(x.air))}</small>` : `<b class="names">${esc(airlines(x.air))}</b><small>Times not confirmed</small>`}</span><span class="d">${line(x, x.dep ? stopText(x) : x.stop ? 'With a stop' : 'Nonstop')}${x.mix > 0 ? `<small class="bad">${x.mix}% in a lower cabin</small>` : ''}${o.seats > 0 && o.seats < 3 ? `<small class="bad">${o.seats} seat${o.seats > 1 ? 's' : ''} left</small>` : ''}${rush(v, x)}</span><span class="m"><b>${num(o.miles)}</b><small>points${esc(plusTax(o))}</small>${me.live ? checked(o.at) : ''}</span><span class="s">${chosen(v, x) ? `<span class="pay ok">${I.check}Picked</span>` : ''}${ring(p) || `<span class="pay">${esc(D.PSHORT[o.pid])} miles</span>`}</span><i class="chev">${I.down}</i></button>${on ? detail(p, v, r) : ''}</li>`;
}
ACT.open = (d) => { learnt('day', 'flight'); const r = R[cur().id]; r.open = r.open === d.k ? null : d.k; r.chk = null; r.all = false; redraw(true); };

/* ---------- How to pay ---------- */
const total = (w) => ({ taxes: w.taxes, fees: w.fees, approx: w.approx });
const forN = (n) => (n > 1 ? ` for ${n} travelers` : '');
const sendText = (w) => {
  const nm = D.PSHORT[w.pid], s = w.sends.length ? and(w.sends.map((x) => num(x.pts) + ' ' + D.BANK[x.bank].name)) + ' points to ' + nm : '';
  return w.own && s ? `Use your ${num(w.own)} ${nm} miles, then send ${s}` : w.own ? `Use ${num(w.own)} ${nm} miles` : 'Send ' + s;
};
const leftText = (w) => (w.sends.length ? and(w.sends.map((s) => num(s.left) + ' ' + D.BANK[s.bank].name)) + ' points left' : num(w.ownLeft) + ' ' + D.PSHORT[w.pid] + ' miles left');
const shortText = (w) => num(w.short) + ' ' + (w.of === 'miles' ? D.PSHORT[w.pid] + ' miles' : D.BANK[w.of].name + ' points') + ' short';
/* says which limited-time bonuses a way to pay counted, so a smaller number than usual is explained */
function bonusWords(w) {
  const banks = w.sends.map((s) => s.bank).concat(w.of && w.of !== 'miles' ? [w.of] : []);
  return uniq(banks).map((b) => [b, P.bonus(b, w.pid)]).filter(([, x]) => x).map(([b, x]) => `Counts ${D.BANK[b].name}’s ${Math.round(x.extra * 100)}% extra, until ${shortDate(x.until)}.${x.note ? ' ' + x.note : ''} Check your bank still shows it before sending.`).join(' ');
}
const bonusLine = (w, tag = 'span') => { const t = w && bonusWords(w); return t ? `<${tag}>${esc(t)}</${tag}>` : ''; };
/* how long the points take to arrive: the seat can be taken while they are on the way */
function waitWords(w) {
  const l = (w?.sends || []).map((s) => {
    const m = D.TIMES[s.bank]?.[w.pid], who = D.BANK[s.bank].name + ' to ' + D.PSHORT[w.pid];
    return m == null ? `How long ${who} takes isn’t confirmed.` : `${who} has been ${m ? 'taking ' + transferSaid(m) : 'arriving at once'} (AwardWallet’s average, ${D.TIMES_ON}, not confirmed).${m ? ' The seat can go while you wait.' : ''}`;
  });
  return l.join(' ');
}
const waitLine = (w, tag = 'span') => { const t = waitWords(w); return t ? `<${tag}>${esc(t)}</${tag}>` : ''; };
/* said right under “Send …”, as point.me and Roame do */
const noReturn = 'Check the seat first: points you send can’t come back.';
/* "and pay $59", or a plain note that the taxes aren't known */
const andPay = (w, n) => (w.taxes != null ? ` and pay ${taxWords(total(w))}${forN(n)}.` : `${w.fees ? ' and pay a ' + money(w.fees) + ' transfer fee' : ''}${forN(n)}. Taxes aren’t confirmed here: check them on the actual booking.`);
function wayRow(w) {
  const bal = w.sends.length ? w.sends.reduce((s, x) => s + x.left + x.pts, 0) : w.own + w.ownLeft, left = w.sends.length ? w.sends.reduce((s, x) => s + x.left, 0) : w.ownLeft;
  const nm = D.PSHORT[w.pid], from = w.sends.map((s) => D.BANK[s.bank].name);
  return `<li><div class="row"><b>${from.length ? (w.own ? 'Miles + ' : '') + from.join(' + ') + ' to ' + nm : nm + ' miles'}</b><span>${num(w.points)} points${esc(plusTax(total(w)))}</span></div><div class="meter" aria-hidden="true"><i style="width:${bal ? (left / bal) * 100 : 0}%"></i></div><small>${leftText(w)}</small>${bonusLine(w, 'small')}</li>`;
}

/* ---------- Where to book: links from seats.aero, fetched only when asked for ---------- */
const BOOK = new Map();
function booking(o, n, at, cab) {
  if (!me.live || !o?.id) return '';
  const b = BOOK.get(o.id), ask = (label) => `<button type="button" class="btn soft" id="bk-${at}-${esc(o.id)}" data-do="book" data-id="${esc(o.id)}">${label}</button>`;
  if (!b) return `<div class="book">${ask('Where to book (1 search)')}</div>`;
  if (b.busy) return '<div class="book"><p class="mut" role="status"><i class="spin"></i>Getting booking links…</p></div>';
  if (b.err) return `<div class="book"><p class="bad" role="status">${esc(b.err)}</p>${ask('Try again (1 search)')}</div>`;
  const links = bookLinks(b.answer, { cab, n });
  if (!links.length) return `<div class="book"><p class="mut" role="status">seats.aero gave no booking link. Look for this flight on the ${esc(D.PSHORT[o.pid])} website.</p></div>`;
  return `<div class="book"><ul>${links.map((l) => `<li><a class="btn soft" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer"><span>${esc(l.label)}</span><small>${esc(l.site)}</small></a></li>`).join('')}</ul><p class="mut small">Opens another website in a new tab. Check the date, flight, price and other details there before sending any points.${links.length > 1 ? ' The price shown here is for ' + esc(D.PSHORT[o.pid]) + '; another site may ask a different one.' : ''}${n > 1 ? ' The link may start with 1 traveler.' : ''}</p></div>`;
}
const kept = (answer) => ({ answer });
ACT.book = async (d) => {
  if (BOOK.get(d.id)?.busy) return;
  BOOK.set(d.id, { busy: true }); redraw(true);
  try { BOOK.set(d.id, kept(await get('trip?id=' + encodeURIComponent(d.id)))); } catch (e) { BOOK.set(d.id, { err: e.message }); }
  redraw(true);
};

/* ---------- Each leg of a connection. It comes in the same answer as the booking links. ---------- */
function connection(x, o) {
  if (!me.live || !x.stop || !x.nums || !o.id) return '';
  const got = x.opts.map((y) => BOOK.get(y.id)).find((b) => b?.answer), b = got || BOOK.get(o.id), h = '<h3>Each leg</h3>';
  if (!got) return h + (b?.busy ? '<p class="mut" role="status"><i class="spin"></i>Getting each leg…</p>' : `${b?.err ? `<p class="bad" role="status">${esc(b.err)}</p>` : ''}<button type="button" class="btn soft" id="hp-${esc(o.id)}" data-do="book" data-id="${esc(o.id)}">Show legs and layovers (1 search)</button>`);
  const l = legsOf(got.answer, x);
  if (!l.length) return h + '<p class="mut">seats.aero didn’t list the separate legs of this flight.</p>';
  return h + legList(l, x);
}

function detail(p, v, r) {
  const x = p.x, w = p.best, c = p.cheapest, n = p.n, prior = before(v);
  let main;
  /* only what you must know before sending stays in the box. A transfer that takes time is one of those */
  const slow = p.verdict === 'points' && w.sends.some((s) => D.TIMES[s.bank]?.[w.pid] !== 0);
  const paid = p.verdict !== 'points' ? '' : `<p>You’ll have ${leftText(w)}.</p>${slow ? '' : waitLine(w, 'p')}${bonusLine(w, 'p')}`;
  if (p.verdict === 'points') main = `<div class="do"><b>${esc(sendText(w) + andPay(w, n))}</b>${w.sends.length ? `<span>${noReturn}</span>` : ''}${slow ? waitLine(w) : ''}</div>`;
  else if (p.verdict === 'cash') main = `<div class="do"><b>Pay ${money(p.cash)} cash for this one${forN(n)}.</b><span>Your points are worth more on another flight.</span></div>`;
  else if (p.verdict === 'setup') main = `<div class="do"><b>Book with ${esc(D.PROG[c.pid].n)}: ${num(c.miles * n)} miles${esc(plusTax({ ...c, taxes: c.taxes == null ? null : c.taxes * n }))}${forN(n)}.</b><span>Add your points and the app shows how to pay for it.</span><a class="btn" href="#points">Add my points</a></div>`;
  else { const b = p.unlock && D.BANK[p.unlock]; main = `<div class="do no"><b>${w.reach ? 'You’re ' + shortText(w) + forN(n) + '.' : prior ? 'What’s left after your outbound doesn’t cover ' + esc(D.PSHORT[c.pid]) + '.' : 'None of your points work with ' + esc(D.PSHORT[c.pid]) + '.'}</b>${b ? `<span>With ${b.need}, your ${b.name} points would cover it.</span>` : ''}${p.cash != null ? `<span>Cash price${forN(n)}: ${money(p.cash)}</span>` : ''}${w.reach ? bonusLine(w) : ''}</div>`; }
  const others = p.ways.filter((y) => y.ok && !(p.verdict === 'points' && y === w)), o = (w?.ok && x.opts.find((y) => y.pid === w.pid)) || c, k = r.chk;
  const facts = [['Flight', x.nums], ['Flight time', hours(x.mins)], ['Stops', x.stop ? stopText(x) : 'Nonstop'], ['Plane', x.craft.join(', ')], ['Cabin', D.CABIN[x.cab].label], ['Price', perkWords(o)], ['Seats left', o.seats || 'Not given'], ['Last checked', o.at ? ago(o.at) : 'Unknown'], ['In a lower cabin', x.mix > 0 ? x.mix + '% of the way' : '']].filter((y) => y[1]);
  const choose = !isRound(v.t.q) ? '' : chosen(v, x) ? `<p class="good">${v.back ? 'Picked as your return.' : 'Picked as your outbound.'}</p>` : `<button type="button" class="btn" id="choose" data-do="choose" data-k="${esc(x.k)}">${I.check}${v.back ? (picksOf(v.t).out ? 'Pick this return' : 'Pick return, then see outbound') : picksOf(v.t).back ? 'Pick this outbound' : 'Pick outbound, then see returns'}</button>`;
  const worth = w?.ok && w.cpp != null && p.cash != null ? `<p class="mut">Worth ${w.cpp.toFixed(1)}¢ a point ${tip('worth')}</p>` : '';
  const chk = (words) => `<button type="button" class="btn soft" id="chk" data-do="check" data-id="${esc(o.id)}" data-k="${esc(x.k)}">${words}</button>`;
  return `<div class="det">${choose}${coach('pay')}<h3>How to pay ${tip('pay')}</h3>${main}${duo(p, v)}${worth}<div class="acts">${o.id ? `<div class="chk">${!k ? chk(I.refresh + 'Check it’s still there') + tip('check') : `<p class="${k.busy ? 'mut' : k.ok ? 'good' : 'bad'}" role="status">${k.busy ? '<i class="spin"></i>' : ''}${esc(k.t)}</p>${k.busy || k.ok ? '' : chk('Check again')}`}</div>` : ''}${booking(o, n, 'det', x.cab)}` +
    (S.saved.some((y) => y.k === x.k && y.date === x.date) ? '<p class="good">Saved. <a href="#tracked">See saved flights</a></p>' : `<button type="button" class="btn soft" id="savef" data-do="savef" data-k="${esc(x.k)}">Save this flight</button>`) + '</div>' +
    more('m-pay', 'Payment details', `${paid}<p class="mut small">${UNSURE}</p>${p.verdict === 'points' && w.sends.length ? fresh(['ratios', 'bonus', 'times']) : ''}`) +
    (others.length && p.verdict !== 'setup' ? more('m-ways', `Other ways to pay${forN(n) && ',' + forN(n)} (${others.length})`, `<ul class="ways">${others.slice(0, r.all ? 20 : 3).map(wayRow).join('')}</ul>${others.length > 3 && !r.all ? `<button type="button" class="btn plain" id="aw" data-do="allways">Show ${others.length - 3} more</button>` : ''}`) : '') +
    more('m-fly', 'Flight details', `${ends(x)}${connection(x, o)}<dl>${facts.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` + (o.id && me.live ? `<p class="mut small"><a id="sa-${esc(o.id)}" href="https://seats.aero/i/${encodeURIComponent(o.id)}" target="_blank" rel="noopener noreferrer">See this seat on seats.aero</a>. Opens another website in a new tab.</p>` : '')) +
    more('m-cash', 'Compare with cash', cashBox(x, n, v.t.cash?.[x.k])) + '</div>';
}
ACT.allways = () => { R[cur().id].all = true; redraw(true); };
/* two travelers, two wallets: you pay both seats, they do, or one seat each. Only on a one way flight or an outbound for now */
function duo(p, v) {
  if (p.n !== 2 || !S.w2.on) return '';
  const nm = S.w2.name || 'Your travel partner';
  if (before(v)) return `<p class="mut small">${esc(nm)}’s points aren’t counted on a return yet.</p>`;
  const d = P.duo(p.f, S, S.w2), w = d.best;
  if (!w) return `<div class="do no duo"><b>With ${esc(nm)}’s points too: still not enough for 2 seats.</b></div>`;
  const by = w.how === 'b' ? [nm] : ['You', nm], head = w.how === 'split' ? 'one seat each, booked separately' : (w.how === 'a' ? 'you pay' : nm + ' pays') + ' both seats';
  return `<div class="do duo"><b>With ${esc(nm)}’s points too: ${esc(head)}.</b>${w.ways.map((x, i) => `<span>${esc(by[i] + ': ' + sendText(x) + andPay(x, w.how === 'split' ? 1 : 2))}</span>`).join('')}${d.verdict === 'cash' ? `<span>Paying ${money(d.cash)} cash is cheaper.</span>` : ''}<span>Uses ${esc(nm)}’s points as typed on My points. ${noReturn}</span></div>`;
}
/* save one flight as seen now. Nothing checks it again by itself */
ACT.savef = (d, b) => {
  const v = cur(), p = dayFlights(v, R[v.id])?.find((y) => y.x.k === d.k); if (!p) return;
  const x = p.x, o = (canPay(p) && x.opts.find((y) => y.pid === p.best.pid)) || p.cheapest;
  S.saved = [{ id: 'f' + Date.now().toString(36), k: x.k, o: x.o, d: x.d, date: x.date, dep: x.dep, arr: x.arr, air: x.air, nums: x.nums, cab: x.cab, stop: x.stop, n: v.q.n, pid: o.pid, miles: o.miles, taxes: o.taxes ?? null, approx: !!o.approx, seen: o.at || null, at: Date.now() }, ...S.saved.filter((y) => y.k !== x.k || y.date !== x.date)].slice(0, 30);
  save(); party(b); toast('Flight saved. It’s on the Tracked page.'); redraw(true);
};
/* ask the airline again, then look for the same flight in the new answer */
ACT.check = async (d) => {
  const v = cur(), r = R[v.id], found = dayFlights(v, r)?.find((p) => p.x.k === d.k), x = found?.x, o = x?.opts.find((y) => y.id === d.id); if (!o) return;
  const k = (r.chk = { busy: true, t: 'Asking the airline. This can take a minute or more…' }); redraw(true);
  const say = (ok, text) => { Object.assign(k, { busy: false, ok, t: text.startsWith('Still there') ? text + ' Not confirmed until you see it on the actual booking.' : text }); if (r.chk === k) redraw(true); };
  try {
    let j = await L.api('recheck', { id: d.id });
    for (let i = 0; !j.done && i < 20; i++) { await new Promise((z) => setTimeout(z, 4000)); j = await L.api('recheck', { id: d.id }); }
    /* only say “still there” when seats.aero really looked. Anything else would be the old answer again. */
    const why = checkProblem(j.done ? j.status : 'processing');
    if (why) return say(false, `Not confirmed. ${why}${o.at ? ' Last checked ' + ago(o.at) + '.' : ''} Look on the airline’s website before sending points.`);
    /* never a saved answer: the airline was just asked */
    const a = await L.api('trip?id=' + encodeURIComponent(d.id) + '&fresh=1'), now = seatCheck(a, x, found.n);
    /* the same answer has the booking links and each leg, so they cost nothing more */
    BOOK.set(d.id, kept(a));
    const at = Date.parse(j.at) || (j.status === 'succeeded' ? Date.now() : o.at), when = at ? ' Checked ' + ago(at) + '.' : '';
    if (at) o.at = at;
    if (now.gone) say(false, 'This seat is gone. Pick another flight.' + when);
    else if (now.seats) say(false, `Still there, but only ${plural(now.seats, 'seat')} left. You need ${found.n}.${when}`);
    else if (now.miles > o.miles) say(false, 'Still there, but now ' + num(now.miles) + ' points per person.' + when);
    else say(true, 'Still there, for ' + num(now.miles) + ' points per person.' + when);
  } catch (e) { say(false, e.message); } finally { readCalls(); }
};

/* ---------- Nothing found: look for two tickets ---------- */
function nothing(v, r) {
  const q = qOf(v), a = codes(q.from), from = a.find((c) => D.BY[c]?.big) || a[0], to = dests(q)[0];
  const h = aged(v) + `<section class="card empty"><h2>No single ticket found</h2><p class="mut">No airline program here sells ${esc(placesName(q.from))} to ${esc(cityOf(to))} on these dates. Flying to another city first often works.</p>`;
  /* there are no filter buttons on this screen, so a wider search needs its own way back */
  const narrower = v.t.q.all || v.t.q.mix ? '<button type="button" class="btn plain" id="f-clear" data-do="fclear">Turn off “Search wider”</button>' : '';
  if (!r.hops) return h + `<div class="row mid"><button type="button" class="btn" id="hops" data-do="hops"${r.hopping ? ' disabled' : ''}>${r.hopping ? 'Looking…' : 'Find two tickets (2 searches)'}</button>${tip('two')}</div>${narrower}</section>`;
  if (!r.hops.length) return h + `<p class="mut">No city connects the two with nonstop flights.</p>${narrower}</section>`;
  const old = me.live ? notLive() : '';
  const leg = (n, m, x, y) => `<button type="button" class="btn soft" data-do="leg" data-a="${esc(x.join())}" data-b="${esc(y.join())}"><span>${n}</span><b>${m ? num(m) : 'See prices'}</b></button>`;
  return h.replace('Flying to another city first often works.', 'Book two one way tickets instead. Prices are points per person, the cheapest seen on any date, so press a flight to check your days.') + `<p class="mut">On two tickets you may have to collect your bags and check them in again.</p></section>${old}<div class="tiles">${r.hops.map((x, i) => `<div class="tile hop" style="--i:${i}"><span class="row"><b>Through ${esc(cityOf(x.c))}</b>${x.a ? `<span class="sum"><strong>${num(x.a + x.b)}</strong><small>if the days line up</small></span>` : ''}</span>${leg('To ' + esc(cityOf(x.c)), x.a, q.from, [x.c])}${leg('To ' + esc(cityOf(to)), x.b, [x.c], q.to)}</div>`).join('')}</div>`;
}
ACT.hops = async () => {
  const v = cur(), r = R[v.id], cab = v.q.cabin, q = qOf(v), a = codes(q.from), from = a.find((c) => D.BY[c]?.big) || a[0], to = dests(q)[0]; r.hopping = true; redraw(true);
  try {
    const [x, y] = await Promise.all([get('reach?from=' + from), get('reach?to=' + to)]), A = Object.fromEntries((x.destinations || []).map((d) => [d.airport, d[cab]]));
    const l = (y.destinations || []).filter((d) => d[cab] && d.airport !== from).map((d) => ({ c: d.airport, b: d[cab], a: A[d.airport] || 0 }));
    r.hops = l.sort((m, n) => !m.a - !n.a || m.a + m.b - n.a - n.b).slice(0, 6);
  } catch (e) { toast(e.message); }
  r.hopping = false; U.fresh = true; redraw(true);
};
/* each of the two tickets is its own one way search */
ACT.leg = (d) => openTrip({ ...oneWay(qOf(cur())), from: d.a.split(','), to: d.b.split(',') });
export const tripQ = () => { const v = cur(), r = R[v.id]; return { q: { ...qOf(v) }, offers: (r.trip ? r.trip.offers : r.many || []).filter((o) => o.cab === v.q.cabin), filtered: any(v.t), saved: (r.trip || r.many)?.saved }; };
