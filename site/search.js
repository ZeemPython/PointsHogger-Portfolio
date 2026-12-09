/* The search bar and the tabs. Each place you search gets its own tab. */
import { D, $, esc, num, and, today, addDays, range, I, opts, seg, plural, placesName, codes, cityOf, routeName, shortDate, ACT, keep, toast } from './lib.js';
import { isRound, oneWay, returnDates, dateProblem, sameSearch } from './rules.js';
import { S, save, home, canPay, empty } from './store.js';
import { pickPlaces, pickDates } from './pickers.js';
import { LEVELS } from './stays.js';
import { cashLink } from './flights.js';
import { dot } from './shapes.js';

export const U = { tab: null, edit: false, fresh: true }; /* fresh: new things on screen may animate in */
export const R = {}; /* what each tab has loaded. A round trip's return is under the tab's id + ~back */
export const LEGS = {}; /* round trips: which leg is showing. The flights picked are saved with the tab. */
/* the searches asked for since the app was opened. Any other saved one waits for a press, so reopening never uses searches */
export const GO = new Set();
export const drop = (id) => { delete R[id]; delete R[id + '~back']; delete LEGS[id]; };
let F = null; /* what the search bar says */
let draw = () => {};
export const onDraw = (fn) => { draw = fn; };
export const redraw = (only) => draw(only);
export const tabNow = () => S.tabs.find((t) => t.id === U.tab);
export const cabins = Object.keys(D.CABIN).map((k) => [k, D.CABIN[k].label]);
const KINDS = [['one', 'One way'], ['round', 'Round trip']];

/* days already gone drop off the front of a window that is still partly ahead */
function ahead(q) {
  for (const [a, b] of [['d1', 'd2'], ['r1', 'r2']]) if (q[a] < today() && q[b] >= today()) q[a] = today();
  return q;
}
/* with no tab open, the box's cabin and travelers are the ones Cheap flights is showing */
const cheapPick = () => ({ cabin: S.set.cheap?.cabin || 'economy', n: S.set.cheap?.n || 1 });
export function form() {
  const t = tabNow();
  /* a new search starts one way or round trip, as your last one was */
  F = t ? ahead({ ...t.q }) : { from: home() || [], to: [], d1: addDays(today(), 7), d2: addDays(today(), 66), ...cheapPick(), ...(isRound(S.q) && { trip: 'round' }) };
  /* its return days follow its departure days, not those of some earlier search */
  if (!t && isRound(F)) [F.r1, F.r2] = returnDates(F.d1, F.d2);
}
export const setFrom = (l) => { if (F && !tabNow()) F.from = l; };
/* “Search wider” is changed outside the bar, so the bar has to hear of it or Search would undo it */
export const setWide = (q) => { if (F) Object.assign(F, { all: q.all, mix: q.mix }); };
const whole = (l) => (l.length === 1 && l[0].startsWith('c:') ? ', all ' + codes(l).length + ' airports' : '');
const box = (id, label, val, empty) => `<button type="button" class="f" id="${id}" data-do="${id}" aria-haspopup="dialog"><small>${label}</small><b${val ? '' : ' class="ph"'}>${esc(val || empty)}</b></button>`;
const pick = (id, label, list, cur) => `<label class="f sel"><small>${label}</small><select id="${id}">${opts(list, cur)}</select></label>`;
/* a window of days is "any day from", so it can't be read as going out and coming back */
const dateBox = (id, what, a, b) => box(id, a === b ? what + ' date' : what + ', any day from', a && b ? range(a, b) : '', 'Pick days');
/* On a phone this line is the page's heading. While the box is shut it says what the results below are for,
   never something typed and not searched. */
function mini() {
  /* on Cheap flights it only asks where to. The page's title says where from, and the dates in the box are for a new search,
     not for the saved prices below, so neither is said here */
  if (!tabNow()) return `<button type="button" class="mini ask" id="mini" data-do="edit" aria-expanded="${U.edit}">${I.search}<span><b>Where to?</b><small>${isRound(F) ? 'Round trip, ' + D.CABIN[F.cabin].label.toLowerCase() : D.CABIN[F.cabin].label}, ${plural(F.n, 'traveler')}</small></span></button>`;
  const m = U.edit ? F : ahead({ ...tabNow().q }), round = isRound(m);
  return `<button type="button" class="mini" id="mini" data-do="edit" aria-expanded="${U.edit}"><span><b>${esc(routeName(m))}</b><small>${round ? 'Out: ' : 'One way: '}${range(m.d1, m.d2)}</small>${round ? `<small>Back: ${range(m.r1, m.r2)}</small>` : ''}<small>${round ? 'Round trip, ' : ''}${D.CABIN[m.cabin].label.toLowerCase()}, ${plural(m.n, 'traveler')}</small></span>${I.edit}</button>`;
}
export function bar() {
  if (!F) form();
  const t = tabNow(), round = isRound(F);
  if (!t) Object.assign(F, cheapPick());
  /* the first visit: what the app is for, above the one main thing to do */
  return (t || S.set.started ? '' : '<h1>Get the most out of your travel card points.</h1><p class="lede">Get the right cards, earn more, and spend points on flights and hotels.</p>') + mini() +
    `<form class="bar${round ? ' round' : ''}${U.edit ? '' : ' shut'}" id="bar" novalidate><div class="kind">${seg('ftrip', KINDS, round ? 'round' : 'one', 'Trip type')}</div><div class="od">${box('ffrom', 'From' + whole(F.from), placesName(F.from), 'Where from?')}<button type="button" class="icon swap" id="swap" data-do="swap" aria-label="Swap from and to">${I.swap}</button>${box('fto', 'To' + whole(F.to), placesName(F.to), 'Where to?')}</div>` +
    dateBox('fdates', 'Departure', F.d1, F.d2) + (round ? dateBox('fback', 'Return', F.r1, F.r2) : '') + pick('fcabin', 'Cabin', cabins, F.cabin) + pick('fn', 'Travelers', [1, 2, 3, 4, 5, 6].map((n) => [n, n]), F.n) +
    `<button class="btn go" type="submit">${I.search}Search</button></form><p class="err" id="err" role="alert" hidden></p>`;
}
export function tabs() {
  /* a row with only “Cheap flights” in it says nothing */
  return !S.tabs.length ? '' : `<div class="tabs" role="tablist" aria-label="Your searches"><a role="tab" href="#" aria-selected="${!U.tab}">${I.plane}Cheap flights</a>` +
    S.tabs.map((t) => `<span class="tab"${t.id === U.tab ? ' data-on' : ''}><a role="tab" href="#s-${t.id}" id="tab-${t.id}" aria-selected="${t.id === U.tab}" title="${esc(routeName(t.q))}">${esc(placesName(t.q.to))}</a><button type="button" class="icon" data-do="shut" data-id="${t.id}" aria-label="Close ${esc(placesName(t.q.to))}">${I.x}</button></span>`).join('') + '</div>';
}
export const redoBar = () => keep(() => { const el = $('search'); if (el) el.innerHTML = bar(); });
ACT.ffrom = (d, b) => pickPlaces(b, { label: 'Where from?', picked: F.from, set: (l) => { F.from = l; redoBar(); } });
ACT.fto = (d, b) => pickPlaces(b, { label: 'Where to?', picked: F.to, many: true, set: (l) => { F.to = l; redoBar(); } });
ACT.ftrip = (d) => {
  if (d.v === 'round') { F.trip = 'round'; [F.r1, F.r2] = returnDates(F.d1, F.d2, F.r1, F.r2); } else F.trip = 'one';
  redoBar();
};
ACT.fdates = (d, b) => pickDates(b, { d1: F.d1, d2: F.d2, set: (a, z) => {
  F.d1 = a; F.d2 = z;
  if (isRound(F)) { const [x, y] = returnDates(a, z, F.r1, F.r2); if (x !== F.r1 || y !== F.r2) toast('Return days moved to ' + range(x, y)); F.r1 = x; F.r2 = y; }
  redoBar();
} });
ACT.fback = (d, b) => pickDates(b, { d1: F.r1, d2: F.r2, back: true, min: F.d1 < today() ? today() : F.d1, set: (a, z) => { F.r1 = a; F.r2 = z; redoBar(); } });
ACT.swap = () => { [F.from, F.to] = [F.to, F.from]; redoBar(); };
ACT.edit = () => { U.edit = !U.edit; redoBar(); };
export function barChange(t) {
  if (t.id === 'fcabin') F.cabin = t.value; else if (t.id === 'fn') F.n = +t.value; else return false;
  return true;
}
/* show the bar and open one of the date pickers, for a search whose days need changing */
ACT.redate = (d) => { U.edit = true; redoBar(); scrollTo({ top: 0 }); $(d.k === 'back' ? 'fback' : 'fdates')?.click(); };

/* sanity checks, before a search is spent */
function wrong(q) {
  const a = codes(q.from), b = codes(q.to);
  if (!q.from.length) return 'Pick where you’re flying from.';
  if (!q.to.length) return 'Pick where you want to go.';
  /* by city: from LAX to “Los Angeles” is the same place, though it names more airports */
  if (b.every((c) => a.map(cityOf).includes(cityOf(c)))) return 'From and To are the same place.';
  const when = dateProblem(q);
  if (when) return when;
  if (a.length > 12) return 'Pick fewer starting places.';
  if (b.length > 80) return 'That’s too many places for one search. Pick fewer areas.';
  return '';
}
export function submit() {
  const msg = wrong(F), e = $('err'); e.hidden = !msg; e.textContent = msg;
  if (msg) { if (!F.to.length && F.from.length) $('fto').click(); return; }
  const from = (d, min) => (d < min ? min : d), q = { ...oneWay(F), d1: from(F.d1, today()) };
  if (isRound(F)) Object.assign(q, { trip: 'round', r1: from(F.r1, q.d1), r2: F.r2 });
  openTrip(q, undefined, true);
}
const same = (a, b) => JSON.stringify([a.from, a.to]) === JSON.stringify([b.from, b.to]);
/* a new place gets its own tab; new dates or cabin update the tab you have.
   mine: typed into the search bar. Searches opened from elsewhere don't change your one way or round trip choice. */
export function openTrip(q, date, mine) {
  /* the tab you're on comes first. Opening a one way flight from elsewhere never turns a round trip tab into one way. */
  const kind = (x) => isRound(x.q) === isRound(q), fits = S.tabs.filter((x) => same(x.q, q) && (mine || kind(x)));
  let t = fits.find((x) => x.id === U.tab) || fits.find(kind) || fits[0];
  const again = t && sameSearch(t.q, q);
  let room;
  if (!t) {
    t = { id: Date.now().toString(36), q, f: {} };
    /* eight searches are kept. A ninth closes the oldest, sparing those with flights picked while it can */
    if (S.tabs.length >= 8) { const old = S.tabs.find((x) => !x.picks?.out && !x.picks?.back) || S.tabs[0]; room = [placesName(old.q.to), closeTab(old.id)]; }
    S.tabs = [...S.tabs, t];
  }
  S.set.started = true; t.q = q; S.q = mine || !isRound(S.q) || isRound(q) ? q : { ...q, trip: 'round', r1: S.q.r1, r2: S.q.r2 }; save(); U.edit = false;
  /* a different search, or a different day asked for: the flights picked no longer belong to it */
  if (!again || date) delete t.picks;
  if (!again) drop(t.id);
  if (date) { delete LEGS[t.id]; if (R[t.id]) R[t.id].date = date; else t.date = date; }
  GO.add(t.id); U.fresh = true;
  if (U.tab === t.id) { form(); draw(); } else location.hash = 's-' + t.id;
  if (room) toast('Closed your oldest search, ' + room[0] + ', to make room.', () => { room[1](); save(); draw(); });
}
/* closes a tab, and hands back what puts it back where it was, with what it had loaded, so Undo costs no searches */
function closeTab(id) {
  const i = S.tabs.findIndex((t) => t.id === id), t = S.tabs[i], ids = [id, id + '~back'], had = ids.map((k) => R[k]), leg = LEGS[id];
  S.tabs = S.tabs.filter((x) => x !== t); drop(id);
  return () => { S.tabs.splice(i, 0, t); ids.forEach((k, n) => { if (had[n]) R[k] = had[n]; }); if (leg) LEGS[id] = leg; };
}
ACT.shut = (d) => {
  const i = S.tabs.findIndex((t) => t.id === d.id), name = placesName(S.tabs[i].q.to), open = U.tab === d.id, back = closeTab(d.id); save();
  const near = S.tabs[Math.max(0, i - 1)];
  if (open) location.hash = near ? 's-' + near.id : ''; else draw();
  toast('Closed ' + name + '.', () => { back(); save(); if (open) location.hash = 's-' + d.id; else draw(); });
};

/* ---------- Tips: one line above the thing it is about, one at a time, each for a reason, and never again once seen or done ---------- */
const COACH = {
  day: 'Each day shows its lowest price in points. Press a day to see its flights.',
  flight: 'Press a flight to see how to pay for it.',
  pay: 'This says which card’s points to send, and to which airline. Check the seat is still there before you send any.',
  track: 'Not ready to book? Press Track price, and check it later on the Tracked page.',
  cards: 'Add your cards and the app marks which of these you can pay for. <a href="#points">Add cards</a>',
  mine: 'Press “Fits my points” to hide what you can’t pay for yet.',
};
export const seen = (id) => !!S.set.seen?.includes(id);
export const coach = (id, ok = true) => (ok && S.set.tips && !seen(id) ? `<p class="coach" id="co-${id}" role="note"><span><b>Tip</b> ${COACH[id]}</span><button type="button" class="btn plain" data-do="gotit" data-id="${id}" aria-label="Got it, hide this tip">Got it</button></p>` : '');
export function learnt(...ids) { const l = ids.filter((i) => !seen(i)); if (l.length) { S.set.seen = [...(S.set.seen || []), ...l]; save(); } }
/* the same sort list, view switch and folded row on every page */
const chose = (k, v) => { S.set[k] = v; save(); U.fresh = true; redraw(true); };
export const sorter = (id, label, list) => `<select class="inp sorts" id="${id}" aria-label="${label}">${opts(list, S.set[id])}</select>`;
export const placeSorter = () => sorter('psort', 'Sort places', [['pts', 'Fewest points'], ['date', 'Soonest'], ['tax', 'Lowest taxes'], ['name', 'Name']]);
export const sortChange = (t) => t.classList.contains('sorts') && (chose(t.id, t.value), true);
export const viewSeg = (k) => seg(k, [['cards', 'Cards'], ['list', I.list + 'List']], S.set[k] === 'list' ? 'list' : 'cards', 'Show as');
/* extra facts, folded away until asked for */
export const more = (id, name, body) => `<details class="more"><summary id="${id}">${name}</summary><div>${body}</div></details>`;
export const cashBox = (x, n, typed) => `<label class="cash">Cash price per person<input class="inp" id="cash" data-k="${esc(x.k)}" inputmode="decimal" placeholder="$" value="${typed ? num(typed) : ''}"></label><p class="mut small"><a id="gf" href="${esc(cashLink(x, n))}" target="_blank" rel="noopener noreferrer">Look up cash price</a> on Google Flights. Opens another website in a new tab.</p>`;
export const fold = (id, name, sub, right, body) => `<details><summary id="${id}"><span><b>${name}</b><small class="mut">${sub}</small></span><span class="r">${right}</span></summary>${body}</details>`;
ACT.tview = (d) => chose('tview', d.v);
ACT.cview = (d) => chose('cview', d.v);
ACT.gotit = (d) => { learnt(d.id); redraw(true); };

/* the little line that says whether your points can pay */
/* brief: a phone's short rows name the bank without the word “points” */
export function pay(p, brief) {
  if (!p || empty()) return '';
  if (canPay(p)) return `<span class="pay ok">${p.best.sends.map((s) => dot(s.bank)).join('') || I.check}${esc(p.best.sends.length ? and(p.best.sends.map((s) => D.BANK[s.bank].name)) + (brief ? '' : ' points') : D.PSHORT[p.best.pid] + ' miles')}</span>`;
  /* prices beside it are per person, so a shortfall for everyone has to say so */
  return `<span class="pay">${p.best?.reach ? num(p.best.short) + ' points short' + (p.n > 1 ? ` for ${p.n} travelers` : '') : 'Not with your points'}</span>`;
}
/* the sentence under a day’s flights: how its lowest price (m) compares with the prices seen before (s). where: the route and cabin, in words */
export function howGood(s, m, where) {
  if (s.n < 30 || s.days < 5) return `<p class="mut small" id="hist">Not enough price history yet${where}: ${plural(s.n, 'price')} seen on ${plural(s.days, 'day')}. A verdict needs 30 prices seen on 5 different days.</p>`;
  let hi = 0, lo = 0, a = 0, mid; for (const [x, k] of s.p) { hi += x > m ? k : 0; lo += x < m ? k : 0; a += k; if (mid == null && a * 2 >= s.n) mid = x; }
  const lv = [0.25, 0.5, 0.75, 0.9].filter((e) => (hi + (s.n - hi - lo) / 2) / s.n >= e).length, up = Math.floor((10 * hi) / s.n), dn = Math.floor((10 * lo) / s.n);
  return `<p class="small" id="hist"><span class="lvl l${lv}">${LEVELS[lv]}</span> This day’s lowest, ${num(m)}, is ${up ? 'lower than ' + up : dn ? 'higher than ' + dn : 'about the same as most'}${up || dn ? ' in 10' : ''} prices seen${where} since ${shortDate(s.since)}. Usual ${num(mid)}.</p>`;
}
