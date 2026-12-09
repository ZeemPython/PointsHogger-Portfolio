/* Your saved things (the same on every device), live searches, and how many searches are left. */
import { D, P, today, addDays, uniq, codes, cityOf, gap, toast } from './lib.js';
import { offers, flights, setPerks } from './flights.js';
import { isRound, livePicks, AGES } from './rules.js';
const L = window.PointsHoggerLogin;

/* ---------- Saved in your account ---------- */
export const me = { name: '', mfa: false, live: false, owner: false, where: null, calls: { left: null, reset: null, at: null, renewed: false, used: 0, max: 450 } };
export let S = null;
let ver = 0, timer = null, sending = null, saved = '{}', onPull = () => {}; /* saved: the copy the server last confirmed */
const arr = (v) => (Array.isArray(v) ? v : v ? [v] : []).filter(D.known);
const isDay = (s) => /^\d{4}-\d\d-\d\d$/.test(s);
function fixQ(q) {
  if (!q) return null;
  const o = { from: arr(q.from), to: arr(q.to), d1: q.d1, d2: q.d2, cabin: D.CABIN[q.cabin] ? q.cabin : 'economy', n: +q.n || 1, all: !!q.all, mix: !!q.mix };
  /* one way unless it says otherwise and has its return days */
  if (isRound(q) && isDay(q.r1) && isDay(q.r2)) Object.assign(o, { trip: 'round', r1: q.r1, r2: q.r2 });
  return o.from.length && o.to.length && o.d1 && o.d2 ? o : null;
}
function fill(d) {
  const s = { cards: [], points: {}, miles: {}, home: null, q: null, tabs: [], tracks: [], alerts: [], deals: {}, favs: [], favDeals: {}, stays: [], set: {}, ...d };
  s.set = { tips: true, started: false, color: 'blue', mode: 'auto', ...s.set };
  if (!AGES.includes(s.set.hide)) s.set.hide = 0;
  s.set.perks = Array.isArray(s.set.perks) ? s.set.perks.filter((k) => typeof k === 'string').slice(0, 12) : []; setPerks(s.set.perks);
  s.q = fixQ(s.q); s.tabs = s.tabs.map((t) => { const q = fixQ(t.q); return { ...t, q, picks: isRound(q) ? livePicks(t.picks) : undefined }; }).filter((t) => t.q); s.tracks = s.tracks.map((t) => ({ ...t, q: fixQ(t.q) })).filter((t) => t.q);
  s.home = arr(s.home).length ? arr(s.home) : null; s.favs = arr(s.favs);
  /* what a point is worth to you, in cents (0.5 to 5); none saved means 1.5 */
  if (!(s.set.cents >= 0.5 && s.set.cents <= 5)) delete s.set.cents;
  s.set.icash = s.set.icash && typeof s.set.icash === 'object' ? Object.fromEntries(Object.entries(s.set.icash).filter(([, v]) => v > 0).slice(-20)) : {};
  /* flights saved one by one, as seen when saved. At most 30 */
  s.saved = (Array.isArray(s.saved) ? s.saved : []).filter((x) => x && D.BY[x.o] && D.BY[x.d] && isDay(x.date) && x.miles > 0 && D.PROG[x.pid]).slice(0, 30);
  /* hotel stays saved or tracked, as seen when kept. At most 30. And the hotels you like */
  s.stays = (Array.isArray(s.stays) ? s.stays : []).filter((x) => x && typeof x.id === 'string' && x.name && isDay(x.date) && x.pts > 0 && x.nights >= 1 && x.nights <= 5).slice(0, 30);
  /* the quick tours already seen or skipped */
  s.set.tours = Object.fromEntries(Object.entries(s.set.tours && typeof s.set.tours === 'object' ? s.set.tours : {}).filter(([k, v]) => ['flights', 'hotels'].includes(k) && ['done', 'skipped'].includes(v)));
  s.set.hlikes = Array.isArray(s.set.hlikes) ? s.set.hlikes.filter((x) => typeof x === 'string').slice(0, 100) : [];
  /* a second traveler's wallet, typed by hand inside this account. Off until switched on */
  const w = s.w2 || {}, obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
  s.w2 = { on: !!w.on, name: String(w.name || '').slice(0, 30), cards: Array.isArray(w.cards) ? w.cards.filter((c) => typeof c === 'string') : [], points: obj(w.points), miles: obj(w.miles) };
  return s;
}
const changed = () => JSON.stringify(S) !== saved;
L.unsaved = changed; /* the sign-in page says if a change was lost */
export function save() { clearTimeout(timer); timer = setTimeout(push, 500); }
export function push(leaving) {
  if (sending) return sending;
  if (!changed()) return Promise.resolve();
  const text = JSON.stringify(S); clearTimeout(timer);
  /* browsers only finish small saves (64 KB) after the page closes, and refuse bigger ones outright */
  return (sending = L.api('data', { ver, data: S }, leaving === true && text.length < 20000).then((r) => { ver = r.ver; saved = text; sending = null; if (changed()) save(); }, (e) => {
    sending = null;
    if (e.status === 409) return pull();
    else { toast('Not saved. ' + e.message); if (e.status !== 413) timer = setTimeout(push, 15000); }
  }));
}
/* get the newest copy, for example after changing something on your phone. Anything changed here too is kept. */
export function pull() {
  if (sending || !S) return;
  return L.api('data').then((r) => {
    if (r.ver === ver || sending) return;
    const base = JSON.parse(saved), mine = S, got = fill(r.data);
    saved = JSON.stringify(got); ver = r.ver; S = got;
    for (const k in mine) if (JSON.stringify(mine[k]) !== JSON.stringify(base[k])) S[k] = mine[k];
    if (changed()) save();
    onPull();
  }, () => {});
}
document.addEventListener('visibilitychange', () => { if (!S) return; if (document.hidden) push(true); else { pull(); readCalls(); } });
/* the counts start again at midnight UTC, so read them again then */
function atReset() { const t = new Date(); t.setUTCHours(24, 0, 5, 0); setTimeout(() => { readCalls(); atReset(); }, t - Date.now()); }
export async function load(redraw) {
  onPull = redraw;
  const [m, d, c, w] = await Promise.all([L.api('me'), L.api('data'), L.api('calls').catch(() => null), L.api('where').catch(() => null)]);
  Object.assign(me, { name: m.name, mfa: m.mfa, live: m.live, owner: !!m.owner, waiting: m.waiting ?? 0 }); if (c) me.calls = c;
  ver = d.ver; S = fill(d.data); saved = JSON.stringify(S);
  if (Number.isFinite(w?.lat)) me.where = nearest(w);
  look(); atReset();
}
/* the closest city with a big airport */
function nearest(w) {
  const a = D.AIRPORTS.filter((x) => x.big).map((x) => [D.dist(w, x), x]).sort((x, y) => x[0] - y[0])[0];
  return a && a[0] < 400 ? D.cityToken(a[1].city) : null;
}
/* your own choice first, then where you are, then what you searched from last */
export const home = () => S.home || (me.where && [me.where]) || S.q?.from || null;

/* ---------- Colours ---------- */
export function look() {
  const r = document.documentElement, { color, mode } = S ? S.set : { color: 'blue', mode: 'auto' };
  r.dataset.color = color; r.dataset.mode = mode; document.body.classList.toggle('notips', !!S && !S.set.tips);
  /* only so the sign-in page already has your colours */
  try { localStorage.setItem('look', color + ' ' + mode); } catch { /* private window */ }
  tabIcon();
}
/* the browser tab wears the same colours as the icon beside the name */
function tabIcon() {
  const mark = document.querySelector('.logo .mark'), copy = mark.cloneNode(true), worn = mark.querySelectorAll('.i1,.i2,.i3');
  copy.querySelectorAll('.i1,.i2,.i3').forEach((e, i) => { const a = e.classList.contains('i3') ? 'fill' : 'stop-color'; e.setAttribute(a, getComputedStyle(worn[i]).getPropertyValue(a)); });
  document.querySelector('link[rel=icon]').setAttribute('href', 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(copy)));
}
tabIcon(); /* the sign-in page too */

/* ---------- Live searches ---------- */
const CACHE = new Map();
let onCalls = () => {}; export const whenCalls = (fn) => { onCalls = fn; };
export const readCalls = () => L.api('calls').then((c) => { me.calls = c; onCalls(); }, () => {});
/* again: “Search again”, past the server's saved answer */
export async function get(path, again) {
  const hit = CACHE.get(path);
  if (!again && hit && hit.at > Date.now() - 18e5) return hit.p;
  const p = L.api(path + (again ? '&fresh=1' : '')).finally(readCalls);
  CACHE.set(path, { at: Date.now(), p }); if (CACHE.size > 30) CACHE.delete(CACHE.keys().next().value);
  p.catch(() => CACHE.delete(path));
  return p;
}
/* price history: each program's price from a new, unnarrowed search. Last field 0: maybe not the day's lowest (cut off, or another cabin) */
function learn(r, q, x) {
  const c = x.cabin, k = Object.keys(x).filter((y) => y !== 'cabin');
  if (r.saved || r.sent || q.all || q.mix || k.length) return; r.sent = 1;
  /* bad: unreadable lines, so the admin hears if seats.aero changes its answers */
  const data = Array.isArray(r.data) ? r.data : [], bad = Array.isArray(r.data) ? data.filter((a) => !a?.Route?.OriginAirport || !a.Date || ![...'YWJF'].some((y) => y + 'MileageCost' in a)).length : 1;
  let cut = Infinity; const low = {};
  if (r.hasMore) cut = Math.max(0, ...data.map((a) => Math.min(...[...'YWJF'].map((y) => (a[y + 'Available'] && +a[y + 'MileageCost']) || Infinity))));
  for (const o of offers(data)) {
    const m = o.m0 || o.miles, i = [o.o, o.d, o.cab, o.date, o.pid].join();
    if (D.BY[o.o] && D.BY[o.d] && o.at && !(low[i]?.[4] < m || (low[i]?.[4] === m && low[i][7] * 1e3 >= o.at)))
      low[i] = [o.o, o.d, o.cab, o.date, m, o.taxes == null || o.approx ? null : Math.round(o.taxes * 100), o.pid, Math.floor(o.at / 1e3), o.air, +((!c || o.cab === c) && m <= cut)];
  }
  const l = Object.values(low);
  for (let i = 0; i < l.length || (!i && bad); i += 300) L.api('prices', { rows: l.slice(i, i + 300), bad: i ? 0 : Math.min(bad, 1000) }).then(() => PRICES.clear(), () => {});
}
const PRICES = new Map();
/* the same, for many places at once: what the price bar is drawn from. Asked once, no search */
const BARS = new Map();
export function levels(from, cab, places, redraw) {
  const k = JSON.stringify({ from, cab, places }), h = BARS.get(k);
  if (!h) BARS.set(k, L.api('levels', { from, cab, places }).then((j) => { BARS.set(k, j); redraw(); }, () => BARS.set(k, {})));
  return h && !(h instanceof Promise) ? h : {};
}
/* what each day's lowest price on this route and cabin has been. No search */
export function seenPrices(q, cab, redraw) {
  const k = `prices?from=${codes(q.from).slice(0, 10)}&to=${dests(q).slice(0, 10)}&cab=${cab}`, h = PRICES.get(k);
  if (!h) PRICES.set(k, L.api(k).then((j) => { PRICES.set(k, j); redraw(); }, () => {}));
  return h instanceof Promise ? null : h;
}
const SAMPLE = { hasMore: false, data: [] };
/* the airports to search: never the ones you leave from, so London to Europe doesn't offer London */
export const dests = (q) => { const a = codes(q.from); return codes(q.to).filter((c) => !a.includes(c)); };
function page(q, extra = {}, again) {
  if (!me.live) return Promise.resolve(SAMPLE);
  const p = new URLSearchParams({ from: codes(q.from).join(), to: dests(q).join(), start: q.d1 < today() ? today() : q.d1, end: q.d2, ...extra });
  if (q.all) p.set('all', 1); if (q.mix) p.set('mix', 1);
  return get('search?' + p, again).then((r) => { learn(r, q, extra); return r; });
}
/* made-up flights, for when there is no seats.aero key */
function sample(q, cabin) {
  return codes(q.from).slice(0, 1).flatMap((from) => dests(q).slice(0, 12).flatMap((to) => D.sampleSearch({ from, to, d1: q.d1, d2: q.d2, cabin }, today())))
    .flatMap((f) => f.opts.map((o) => ({ ...o, id: null, o: f.o, d: f.d, date: f.date, cab: cabin, seats: f.seats, air: f.airline, stop: f.stops ? 1 : 0, at: Date.now() })));
}
const next = (r, n) => ({ skip: n, cursor: r.cursor });
/* every day and cabin for one trip. Cheapest first, so whatever is left out is the expensive part. */
/* saved: when a reused answer was searched */
export async function trip(q, had, again) {
  if (!me.live) return { offers: Object.keys(D.CABIN).flatMap((c) => sample(q, c)), more: null, rows: 0 };
  const r = await page(q, had ? next(had.more, had.rows) : {}, again), got = offers(r.data, q.all), rows = (had?.rows || 0) + r.data.length;
  return { offers: had ? merge(had.offers, got) : got, rows, more: r.hasMore ? { cursor: r.cursor } : null, near: had?.near, saved: had ? had.saved : r.saved };
}
/* a later answer can repeat lines from an earlier one */
const line = (o) => [o.id, o.cab, o.pid, o.stop].join();
function merge(had, got) { const seen = new Set(had.map(line)); return had.concat(got.filter((o) => !seen.has(line(o)))); }
/* a cut-off answer asked again with seats.aero doing the filtering, so matches among the pricier seats turn up */
export async function matching(q, ask, had) {
  const r = await page(q, ask);
  return { ...had, offers: merge(had.offers, offers(r.data, q.all)), near: { ...had.near, [JSON.stringify(ask)]: { cut: !!r.hasMore } } };
}
export async function matchingPlaces(q, ask, had) {
  const got = await many(q, 4, undefined, ask), out = merge(had, got);
  return Object.assign(out, { cut: had.cut, near: { ...had.near, [JSON.stringify(ask)]: { cut: got.cut } } });
}
/* real flight times, one week at a time */
export const weekOf = (q, date) => { const i = Math.floor(gap(q.d1, date) / 7), a = addDays(q.d1, i * 7), b = addDays(a, 6); return { d1: a, d2: b > q.d2 ? q.d2 : b }; };
export async function week(q, date, ask, again) {
  if (!me.live) return [];
  const r = await page({ ...q, ...weekOf(q, date) }, { ...ask, trips: 1 }, again);
  const l = r.flights || (r.flights = flights(r.data));
  return Object.assign(l, { cut: !!r.hasMore, saved: r.saved });
}
/* many places at once: ask for all of them, then only for the ones not seen yet. Cheapest come first, so the first price seen is the best one. */
export async function many(q, max = 4, tell = () => {}, ask, again) {
  if (!me.live) return sample(q, q.cabin);
  let left = dests(q), out = [], cut = false, saved;
  for (let i = 0; i < max && left.length; i++) {
    const r = await page({ ...q, to: left }, { ...ask, cabin: q.cabin }, again); tell();
    if (r.saved) saved = Math.min(saved || r.saved, r.saved);
    out = out.concat(offers(r.data, q.all).filter((o) => o.cab === q.cabin && (!o.seats || o.seats >= q.n)));
    if (!r.hasMore) break;
    cut = true;
    const seen = new Set(out.map((o) => cityOf(o.d))); left = left.filter((c) => !seen.has(cityOf(c)));
  }
  return Object.assign(out, { cut, saved });
}

/* ---------- Can your points pay? ---------- */
/* prior: a flight already picked, so this one is planned on what that one leaves (the return of a round trip) */
export const plan = (f, n, prior) => { const p = prior ? { ...P.pair(prior, f, n, S).legs[1].p } : P.plan(f, n, S); p.rank = P.rank(p); return p; };
export const canPay = (p) => !!p.best?.ok;
export const unsure = (p) => P.unsure(p);
export const price = (p) => (canPay(p) ? p.best.miles / p.n : p.cheapest.miles);
export const empty = () => P.isEmpty(S);
export const bestOf = (ps) => ps.filter((p) => p.verdict !== 'seats').sort((a, b) => a.rank - b.rank)[0];
export const byCity = (list) => { const m = new Map(); for (const o of list) { const c = cityOf(o.d); if (!m.has(c)) m.set(c, []); m.get(c).push(o); } return m; };
export const cities = (tokens) => uniq(codes(tokens).map(cityOf));
