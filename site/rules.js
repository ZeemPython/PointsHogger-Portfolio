/* Dates, typed numbers and the date rules of a search. No screen code, so it can be tested on its own.
   Dates are plain text like 2027-01-31, always the traveler's own day. */
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export const today = () => iso(new Date());
export const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
export const addMonths = (s, n) => { const d = new Date(s.slice(0, 7) + '-15T12:00:00'); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); };
export const gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/* on screen a date always has its year */
export const day = (s, o) => new Date(s + 'T12:00:00').toLocaleDateString('en-US', o);
export const longDate = (s) => day(s, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
export const medDate = (s) => day(s, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
export const shortDate = (s) => day(s, { month: 'short', day: 'numeric', year: 'numeric' });
export const monthName = (m) => day(m + '-01', { month: 'long', year: 'numeric' });
/* within one year the year is said once, across two years both are said */
export const range = (a, b) => (a === b ? medDate(a) : (a.slice(0, 4) === b.slice(0, 4) ? day(a, { month: 'short', day: 'numeric' }) : shortDate(a)) + ' to ' + shortDate(b));

export const SPAN = 179; /* the longest window of days in one search: 180 days */
export const REACH = 365; /* airlines sell about 11 to 12 months ahead */
export const lastDay = (now = today()) => addDays(now, REACH);

export const isRound = (q) => q?.trip === 'round';
/* a search without its return half: every leg, tracked price and cheap flight is one of these */
export const oneWay = ({ trip, r1, r2, ...q }) => q;
export const passed = (q, now = today()) => q.d2 < now || (isRound(q) && q.r2 < now);
/* what is wrong with a search's dates, if anything */
export function dateProblem(q, now = today()) {
  if (q.d2 < now) return isRound(q) ? 'Those departure dates have passed. Pick new ones.' : 'Those dates have passed. Pick new ones.';
  if (!isRound(q)) return '';
  if (!q.r1 || !q.r2) return 'Pick your return dates.';
  if (q.r2 < now) return 'Those return dates have passed. Pick new ones.';
  return q.r2 < q.d1 ? 'The return dates are before you leave. Pick later ones.' : '';
}
/* a return window that works with a departure window: kept if it still can be, moved if it can't */
export function returnDates(d1, d2, r1, r2, now = today()) {
  const out = d1 < now ? now : d1, end = lastDay(now), cap = (s) => (s > end ? end : s);
  if (!r1 || !r2 || r2 < out) { r1 = addDays(out, 7); r2 = addDays(d2 > out ? d2 : out, 14); }
  r1 = cap(r1 < out ? out : r1); r2 = cap(r2 < r1 ? r1 : r2);
  return [r1, gap(r1, r2) > SPAN ? addDays(r1, SPAN) : r2];
}
/* the same search? Days already gone don't count, so a trip saved yesterday still matches today */
export function sameSearch(a, b, now = today()) {
  const k = (q) => { const from = (d) => (d < now ? now : d); return JSON.stringify([q.from, q.to, from(q.d1), q.d2, q.cabin, q.n, !!q.all, !!q.mix, isRound(q) ? [from(q.r1), q.r2] : 0]); };
  return k(a) === k(b);
}

/* "Hide older than": days since seats.aero last looked. 0 hides nothing, and a price with no time is never hidden. */
export const AGES = [0, 7, 14, 30];
export const tooOld = (at, days, now = Date.now()) => days > 0 && at > 0 && now - at > days * 864e5;
/* the prices worth saving for one place: the cheapest for each program, and the cheapest recently checked ones too,
   so hiding old prices still leaves something to show */
/* your top 5: what your points cover comes first, then listed taxes before unconfirmed ones, then the fewest points */
export const topPicks = (list, n = 5) => [...list].sort((a, b) => b.covered - a.covered || !!a.unsure - !!b.unsure || a.points - b.points).slice(0, n);
/* c: name, v: points, tax: null when not confirmed */
const BYPLACE = { pts: (x) => x.v, date: (x) => x.date, tax: (x) => x.tax ?? 1e9, name: (x) => x.c };
export const placeOrder = (by) => { const k = BYPLACE[by] || BYPLACE.pts; return (a, b) => (k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : a.v - b.v); };
/* the offer behind a plan's price. A day can hold one program twice, from two airports, so the program alone isn't enough */
export const optionOf = (p) => (p.best?.ok && p.f.opts.find((o) => o.pid === p.best.pid && o.id === p.best.id && o.miles * p.n === p.best.miles)) || p.cheapest;
export function keepPrices(list, now = Date.now()) {
  const sorted = [...list].sort((a, b) => a.miles - b.miles), out = new Set();
  for (const days of AGES) {
    const by = new Map(); for (const o of sorted) if (!tooOld(o.at, days, now) && !by.has(o.pid)) by.set(o.pid, o);
    for (const o of [...by.values()].slice(0, 6)) if (out.size < 10) out.add(o);
  }
  return [...out].sort((a, b) => a.miles - b.miles);
}

/* round trip: the first day a return can leave. Without an arrival time, the day after leaving. Times are local, and both are at the far end. */
export const returnFrom = (out) => (out.arr ? out.arr.slice(0, 10) : addDays(out.date, 1));
export const canReturn = (out, back) => { if (!out) return true; const d = returnFrom(out); return back.date > d || (back.date === d && (!out.arr || (!!back.dep && back.dep > out.arr))); };

/* round trip by length of stay: nights from the day you land to the day you fly home. It only narrows the return days a search already has,
   so it never costs a search. Before an outbound is picked, a return fits if some outbound day could make it work (landing up to a day later). */
export const STAYS = [['', 'Any stay'], ['3-5', '3 to 5 nights'], ['5-10', '5 to 10 nights'], ['10-14', '10 to 14 nights'], ['own', 'Your own']];
/* the saved choice, made safe: { min, max } nights, or null for any */
export function stayOf(x) {
  const min = Math.round(+x?.min), max = Math.round(+x?.max);
  return min >= 0 && max >= min && max <= 180 ? { min, max } : null;
}
export const landed = (out) => (out.arr ? out.arr.slice(0, 10) : out.date);
/* the first and last return day the stay allows: from the outbound picked, else from the departure window q */
export function stayDays(stay, out, q) {
  const s = stayOf(stay); if (!s) return null;
  return out ? [addDays(landed(out), s.min), addDays(landed(out), s.max)] : [addDays(q.d1, s.min), addDays(q.d2, s.max + 1)];
}
export const inStay = (date, stay, out, q) => { const w = stayDays(stay, out, q); return !w || (date >= w[0] && date <= w[1]); };

/* a bank transfer's measured time in words, or null when nobody has measured it */
export function transferSaid(m) {
  if (m == null) return null;
  if (m === 0) return 'at once';
  const [n, unit] = m < 60 ? [m, 'minute'] : m < 1440 ? [Math.round(m / 60), 'hour'] : [Math.round(m / 1440), 'day'];
  return 'about ' + n + ' ' + unit + (n === 1 ? '' : 's');
}

/* a flight home soon after you land: the minutes you'd have, or null when there's time or nothing to compare. Both are local, at the far end */
export const SOON = 180;
export function tight(out, back) {
  if (!out?.arr || !back?.dep) return null;
  const at = (s) => Date.parse(s.slice(0, 16) + ':00Z'), m = (at(back.dep) - at(out.arr)) / 6e4;
  return m >= 0 && m < SOON ? m : null;
}

/* the day you land: day prices have no times, so that day is priced only from real flights seen to leave after you.
   offers: day prices. found: real flights looked up for that day, none if they haven't been */
export function afterLanding(offers, out, found) {
  if (!out?.arr) return offers;
  const d = returnFrom(out), late = found.filter((x) => x.date === d && canReturn(out, x));
  return offers.filter((o) => o.date !== d).concat(late.flatMap((x) => x.opts.map((o) => ({ ...o, cab: x.cab, o: x.o, d: x.d, date: x.date, air: x.air, stop: x.stop ? 1 : 0 }))));
}

/* flights picked for a round trip, as saved: ones that have already left, or aren't whole, are dropped */
export function livePicks(picks, now = today()) {
  const ok = (x) => !!x && x.date >= now && !!x.o && !!x.d && Array.isArray(x.opts) && x.opts.length > 0;
  const kept = Object.fromEntries(['out', 'back'].filter((k) => ok(picks?.[k])).map((k) => [k, picks[k]]));
  return Object.keys(kept).length ? kept : undefined;
}

/* the "When" choices on cheap flights: a number of days, or a month */
export function cheapWindow(v, now = today()) {
  const first = addDays(now, 1);
  if (/^\d+$/.test(v)) return [first, addDays(now, +v)];
  const a = v + '-01', b = addDays(addMonths(a, 1) + '-01', -1), end = lastDay(now);
  return [a < first ? first : a, b > end ? end : b];
}
/* months with at least one day that can still be searched */
export const cheapMonths = (now = today()) => Array.from({ length: 13 }, (_, i) => addMonths(now, i)).filter((m) => { const [a, b] = cheapWindow(m, now); return a <= b; });

/* what someone typed: "142,000", "50k", "1.5m", "$450.00" */
export function parseNum(s) {
  const m = String(s).toLowerCase().replace(/[,$\s]/g, '').match(/(\d+(?:\.\d*)?|\.\d+)([km])?/);
  return m ? Math.min(Math.round(+m[1] * ({ k: 1e3, m: 1e6 }[m[2]] || 1)), 99999999) : 0;
}
