/* Hotels: list and map, and Trip ideas. A search only runs when you press it. */
import { D, P, esc, num, short, ago, opts, ACT, tip, info, plural, today, addDays, gap, shortDate, medDate, I, parseNum, glide, party, phone, toast, seg } from './lib.js';
import { S, me, save, cities, readCalls } from './store.js';
import { pickPlaces } from './pickers.js';
import { stayWords, nearMiss } from './places.js';
import { tourButton } from './tour.js';
import { redraw, viewSeg } from './search.js';
import { tierOf, upscale, judge, LEVELS, reviewLink, tripWorth, milesFrom, milesText, whole as stayPoints } from './stays.js';
import { tripPicks } from './deals.js';
import { PROG, CHAIN, cash, likes, stayKey, sendLine, payRows, opened } from './hotel.js';
import { showMap } from './hotelmap.js';
import { shot, cityPic, credits } from './photos.js';
const L = window.PointsHoggerLogin;
/* not saved. sel: marked on the map. side: what a phone shows. drop: the next map press is your spot */
const H = { loc: '', date: '', out: '', within: '0', near: '', spot: null, centre: null, spotErr: '', rad: 0, up: false, pts: '', prog: '', busy: false, err: '', res: null, q: null, shown: 30, sel: '', open: '', side: 'list', drop: false, fit: 0 };
const el = (id) => document.getElementById(id);
const val = (id, was) => el(id)?.value ?? was;
const snap = () => { H.date = val('hdate', H.date); H.out = val('hout', H.out); H.within = val('hwin', H.within); H.near = val('hnear', H.near); };


const recent = () => (Array.isArray(S.set.hrecent) ? S.set.hrecent : []).filter((x) => x?.loc).slice(0, 4);
function offers() {
  const was = recent().map((x) => [x.loc, 'Searched before']), liked = cities(S.favs).map((c) => [c, 'A place you like']), trips = tripPicks().map((p) => [p.city, 'You have a flight price']);
  return Object.fromEntries([...liked, ...trips, ...was].reverse());
}
function quick() {
  const was = recent(), had = was.map((x) => x.loc);
  const ideas = [...new Set([...cities(S.favs), ...tripPicks().map((p) => p.city), 'Las Vegas', 'New York', 'London', 'Paris', 'Tokyo'])].filter((c) => !had.includes(c)).slice(0, 5);
  const chip = (id, i, label) => `<button type="button" class="chip" id="${id}-${i}" data-do="${id}" data-i="${i}" data-v="${esc(label)}">${esc(label)}</button>`;
  const row = (name, l) => `<div class="chips" role="group" aria-label="${name}"><small class="mut">${name}</small>${l}</div>`;
  return (was.length ? row('Recent', was.map((x, i) => chip('hagain', i, x.loc + (x.date >= today() ? ', ' + shortDate(x.date) : ''))).join('')) : '') + row('Try', ideas.map((c, i) => chip('htry', i, c)).join(''));
}
/* a spot belongs to its city: a new city starts without one */
const move = (loc) => { if (loc !== H.loc) Object.assign(H, { near: '', spot: null, spotErr: '', rad: 0 }); H.loc = loc; };
const put = (loc, date, out, near) => { snap(); move(loc); if (near !== undefined) H.near = near; H.err = ''; if (date >= today()) { H.date = date; H.out = out; } redraw(true); el('hgo')?.focus({ preventScroll: true }); };
ACT.hagain = (d) => { const x = recent()[+d.i]; if (x) put(x.loc, x.date, x.out, x.near || ''); };
ACT.htry = (d) => put(d.v);
ACT.hwhere = (d, b) => { snap(); pickPlaces(b, { label: 'Where do you want to stay?', stays: offers(), set: (l) => put(l[0]) }); };

function form() {
  if (!H.date) { H.date = addDays(today(), 30); H.out = addDays(H.date, 3); }
  return `<section class="card hform"><div class="two"><label>Where<button type="button" class="inp pickbox${H.loc ? '' : ' mut'}" id="hloc" data-do="hwhere" aria-haspopup="dialog">${esc(H.loc || 'City or area')}</button></label><label>Check in<input class="inp" id="hdate" type="date" min="${today()}" value="${esc(H.date)}"></label></div>` +
    `<div class="two"><label>Check out<input class="inp" id="hout" type="date" min="${H.date ? addDays(H.date, 1) : today()}" value="${esc(H.out)}"></label><label>Start later?<select class="inp" id="hwin">${opts([[0, 'No'], ...[3, 7, 14, 30].map((n) => [n, `Up to ${n} days`])], H.within)}</select></label></div>` +
    `<label class="hnear">Where you want to be<input class="inp" id="hnear" maxlength="80" autocomplete="off" placeholder="A sight, address or area (optional)" value="${esc(H.near)}"></label>` +
    `<div class="row"><button type="button" class="btn" id="hgo" data-do="hsearch"${H.busy ? ' disabled' : ''}>${I.search}Search hotels (1 search)</button></div></section>`;
}

/* where stays are measured from: your spot, else the middle of the place searched */
const ref = () => H.spot || H.centre;
/* the middle of a place, looked up by name (free, no search): so stays can be measured and sorted before you give a spot. A failed lookup is just no middle */
async function findCentre(loc) {
  try {
    const r = await L.api('spot?' + new URLSearchParams({ q: stayWords(loc) })), parts = String(r.name || '').split(', ').filter((x) => !/ (County|Parish|Borough)$/.test(x));
    return r.none ? null : { lat: r.lat, lng: r.lng, centre: true, name: parts.slice(0, 2).join(', ') || loc };
  } catch { return null; }
}
/* a typed area can look up somewhere else entirely ("The Hamptons" is in Edmonton): a centre far from where most of the stays are is dropped */
function middle(c, stays) {
  const at = stays.filter((h) => h.lat != null && h.lng != null), mid = (k) => at.map((h) => h[k]).sort((a, b) => a - b)[Math.floor(at.length / 2)];
  return c && at.length && milesFrom({ lat: mid('lat'), lng: mid('lng') }, c) <= 60 ? c : null;
}
/* your spot: looked up by name (free) or pressed on the map */
function stand(spot) { H.spot = spot; H.spotErr = ''; H.fit++; if (spot && S.set.hsort !== 'near') { S.set.hsort = 'near'; save(); } }
async function findSpot() {
  const words = H.near.trim(), typed = words + '|' + H.loc;
  if (!words) { if (H.spot?.typed) stand(null); H.spotErr = ''; return; }
  if (H.spot?.typed === typed) return;
  try {
    const r = await L.api('spot?' + new URLSearchParams({ q: words, ...(H.loc && { near: stayWords(H.loc) }) }));
    if (words !== H.near.trim()) return;
    if (r.none) { H.spot = null; H.spotErr = `Couldn’t find “${words}”. Try an address, or put your spot on the map.`; }
    else stand({ lat: r.lat, lng: r.lng, typed });
  } catch (e) { H.spot = null; H.spotErr = e.message; }
}
const tap = (lat, lng) => { if (!H.drop) return; snap(); H.drop = false; H.near = ''; stand({ lat, lng, typed: '' }); redraw(true); };
ACT.hdrop = () => { snap(); H.drop = !H.drop; if (phone()) H.side = 'map'; redraw(true); };
ACT.hnospot = () => { snap(); H.near = ''; H.rad = 0; stand(null); redraw(true); };

/* no cash price, no value: those go last. No place on the map: last when sorted by distance */
const far = (h) => milesFrom(h, ref()) ?? 1e9;
const SORTS = { near: ['Closest', (a, b) => far(a) - far(b)], pts: ['Cheapest', (a, b) => a.pts - b.pts], value: ['Best value', (a, b) => (b.level < 0 ? -1 : b.cpp) - (a.level < 0 ? -1 : a.cpp)], cash: ['Lowest cash', (a, b) => (a.cash || 1e12) - (b.cash || 1e12)], date: ['Soonest', (a, b) => String(a.date).localeCompare(String(b.date))] };
const sortKey = () => (SORTS[S.set.hsort] && (S.set.hsort !== 'near' || ref()) ? S.set.hsort : ref() ? 'near' : 'pts');
const canPay = (h) => P.hotelWays(h.source, h.pts, S).ways.some((w) => w.ok);
const byPoints = (h) => !H.pts || (H.pts === 'mine' ? canPay(h) : h.pts <= +H.pts);
const within = (h) => !(ref() && H.rad) || far(h) <= H.rad;
/* stays you have hearted come first, whatever the sort; each group keeps the sort */
const found = () => { const l = (H.res || []).filter((h) => within(h) && byPoints(h) && (!H.up || upscale(h)) && (!H.prog || h.source === H.prog)).sort(SORTS[sortKey()][1]), liked = (h) => likes().includes(h.id); return [...l.filter(liked), ...l.filter((h) => !liked(h))]; };

const mine = (h) => (likes().includes(h.id) ? ' <i class="liked" role="img" aria-label="one you like">♥</i>' : '');
const nightly = (h) => [h.nights > 1 && h.night ? num(h.night) + ' a night' : '', h.cash > 0 ? 'cash ~' + cash(h) : 'No cash price'].filter(Boolean).join(' · ');
function stay(h, i, slim) {
  const t = tierOf(h), mi = milesFrom(h, ref()), badge = h.level >= 0 ? `<span class="lvl l${h.level}">${LEVELS[h.level]}</span>` : '';
  const where = [h.city, CHAIN[h.source] || h.source, t.label].filter(Boolean).join(' · ');
  const dist = ref() ? `<small class="dist">${mi == null ? 'Distance not known' : milesText(mi) + (H.spot ? ' from your spot' : ' from the centre')}</small>` : '';
  const when = +H.q.within ? `<small class="mut">Check in ${esc(medDate(h.date))}</small>` : '';
  const name = `<h3><button type="button" class="hname" id="hs-${esc(h.id)}" data-do="hopen" data-id="${esc(h.id)}">${esc(h.name)}</button>${mine(h)}</h3>`;
  const cls = `card hotel${h.id === H.sel ? ' sel' : ''}`;
  if (slim) return `<li class="${cls} thin" style="--i:${Math.min(i, 8)}"><div class="hmid">${name}<small class="mut">${esc(h.city)}</small>${dist}</div><div class="hend"><strong>${num(h.pts)}</strong>${badge}</div></li>`;
  return `<li class="${cls}" style="--i:${Math.min(i, 8)}"><span class="hpic ph">${shot(h.img)}<i class="hno c-${esc(h.source)}">${i + 1}</i></span>` +
    `<div class="hmid">${name}<small class="mut">${esc(where)}</small>${dist}${when}${h.seen && Date.parse(h.seen) ? `<small class="mut">Checked ${ago(Date.parse(h.seen))}</small>` : ''}</div>` +
    `<div class="hend">${badge}<strong>${num(h.pts)}</strong><small class="mut">total points for ${plural(h.nights, 'night')}</small><small class="mut">${esc(nightly(h))}</small>${sendLine(h)}</div></li>`;
}

function tools(sort) {
  const chip = (act, v, on, label) => `<button type="button" class="chip" id="${act}${v ? '-' + v : ''}" data-do="${act}"${v ? ` data-v="${v}"` : ''} aria-pressed="${on}">${label}</button>`;
  const progs = [...new Set(H.res.map((h) => h.source))];
  if (!progs.includes(H.prog)) H.prog = '';
  return `<div class="tools htools"><div class="chips" role="group" aria-label="Sort stays">${Object.entries(SORTS).filter(([k]) => k !== 'near' || ref()).map(([k, v]) => chip('hsort', k, k === sort, v[0])).join('')}</div>` +
    (ref() ? `<select class="inp" id="hrad" aria-label="How far from ${H.spot ? 'your spot' : 'the centre'}">${opts([[0, 'Any distance'], ...[1, 3, 5, 10].map((n) => [n, `Within ${plural(n, 'mile')}`])], H.rad)}</select>` : '') +
    `<select class="inp" id="hpts" aria-label="Points">${opts([['', 'Any points'], ['mine', 'Fits my points'], ...[30000, 60000, 100000].map((n) => [n, 'Up to ' + num(n)])], H.pts)}</select>` +
    `<select class="inp" id="hprog" aria-label="Hotel chain">${opts([['', 'All chains'], ...progs.map((p) => [p, PROG[p] || p])], H.prog)}</select>` +
    chip('hup', '', H.up, 'Upscale and up') + '</div>';
}
function mapSide(list) {
  const chains = [...new Set(list.map((h) => h.source))], off = list.filter((h) => h.lat == null || h.lng == null).length;
  return `<div class="hmapcol"><div id="hmapslot" class="hmapslot${H.drop ? ' dropping' : ''}"></div><div class="hmaptools"><button type="button" class="chip" id="hdrop" data-do="hdrop" aria-pressed="${H.drop}">${I.pin}${H.drop ? 'Press the map' : 'Put my spot on the map'}</button>` +
    (H.spot ? '<button type="button" class="chip" id="hnospot" data-do="hnospot">Remove my spot</button>' : '') +
    `<p class="legend">${chains.map((c) => `<span><i class="c-${esc(c)}" aria-hidden="true"></i>${esc(CHAIN[c] || c)}</span>`).join('')}</p></div>` +
    (off ? `<p class="mut small">${plural(off, 'stay')} here had no position, so no pin.</p>` : '') + '</div>';
}
function results() {
  if (H.busy) return '<p class="mut" role="status">' + glide() + 'Looking for stays…</p>';
  const err = (H.err ? `<p class="bad" role="status">${esc(H.err)}</p>` : '') + (H.spotErr ? `<p class="bad" id="hspoterr" role="status">${esc(H.spotErr)}</p>` : '');
  if (!H.res) return err + (H.err && H.miss && nearMiss(H.loc).length ? `<div class="chips" role="group" aria-label="Did you mean"><small class="mut">Did you mean</small>${nearMiss(H.loc).map((c, i) => `<button type="button" class="chip" id="hmean-${i}" data-do="htry" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : '');
  const sort = sortKey(), slim = S.set.hview === 'list', all = found(), list = all.slice(0, H.shown), small = phone();
  if (!all.length) return err + tools(sort) + `<section class="card empty"><h2>No stays found</h2><p class="mut">${H.res.length ? 'None match these filters. Turn one off, or look farther, to see more.' : 'Try other dates, let it start later, or a bigger place.'}</p></section>`;
  const near = (H.centre ? ` around ${esc(H.centre.name)}` : '') + (ref() && H.rad ? ` within ${plural(H.rad, 'mile')}` : '');
  const cut = H.cut ? '<p class="stale sm" id="hcut"><b>Not everything</b><span>This place has more hotels than one search can list. Try a smaller area, such as a city or a neighbourhood, to see them all.</span></p>' : '';
  const head = cut + `<div class="row count"><p class="mut">${all.length < H.res.length ? all.length + ' of ' + plural(H.res.length, 'stay') : plural(all.length, 'stay')}${near}</p><span class="sp"></span>${small ? seg('hside', [['list', I.list + 'Stays'], ['map', I.map + 'Map']], H.side, 'Show') : ''}${small && H.side === 'map' ? '' : viewSeg('hview')}</div>` +
    '<p class="stale sm"><b>Not live</b><span>Not confirmed: check the hotel’s site before sending points.</span></p>';
  const more = all.length > list.length ? `<button type="button" class="btn soft" id="hmore" data-do="hmore">Show ${Math.min(30, all.length - list.length)} more</button>` : '';
  const ul = (l) => `<ul class="hotels${slim ? ' slim' : ''}">${l.map((h) => stay(h, all.indexOf(h), slim)).join('')}</ul>`;
  /* a phone has room for one at a time: the list, or the map with the marked hotel under it */
  if (small) return err + tools(sort) + head + (H.side === 'map' ? mapSide(all) + ul(all.filter((h) => h.id === H.sel)) : ul(list) + more);
  return err + tools(sort) + head + `<div class="hsplit"><div class="hlist">${ul(list)}${more}</div>${mapSide(all)}</div>`;
}
/* drawn after the page. Refitted only for a new search, spot or distance */
function mount() {
  const slot = el('hmapslot'); if (!slot) return;
  showMap(slot, { stays: found(), sel: H.sel, spot: ref(), radius: H.rad, key: [H.fit, H.rad, phone()].join(), tap });
}

/* Back, the browser's or ours, returns to the list */
const hotelNow = () => H.res?.find((h) => h.id === H.open);
function show(id) { H.open = id; H.sel = id || H.sel; redraw(true); if (id) { el('hname')?.focus({ preventScroll: true }); el('view').scrollIntoView(); } else el('hs-' + H.sel)?.focus(); }
ACT.hopen = (d) => { snap(); history.pushState({ hotel: d.id }, ''); show(d.id); };
ACT.hback = () => (history.state?.hotel ? history.back() : show(''));
addEventListener('popstate', (e) => {
  if (location.hash !== '#hotels' || !H.res) return;
  const id = e.state?.hotel && H.res.some((h) => h.id === e.state.hotel) ? e.state.hotel : '';
  if (id !== H.open) show(id);
});
ACT.hpin = (d) => { snap(); H.sel = d.id; const i = found().findIndex((h) => h.id === d.id); if (i >= H.shown) H.shown = i + 1; redraw(true); if (!phone()) el('hs-' + d.id)?.closest('li').scrollIntoView({ block: 'nearest' }); };
ACT.hside = (d) => { snap(); H.side = d.v; H.drop = false; redraw(true); };

/* ---------- Trip ideas: a saved flight price from Cheap flights, with a stay that starts the day you land ---------- */
const NIGHTS = 3, T = {}; /* a stay for each place, once asked for */
const bestStay = (l) => [...(l.filter(upscale).length ? l.filter(upscale) : l)].sort((a, b) => b.level - a.level || a.pts - b.pts)[0];
const pay = (h, i) => { const p = payRows(h, i, 'ipay'); return p ? `<details class="pay"><summary class="btn plain" id="ipay-${i}">How to pay: ${esc(p.head)}</summary>${p.body}</details>` : ''; };
function idea(p, i) {
  const s = T[p.city], miles = p.miles * 2 * p.n, who = p.n > 1 ? ` for ${p.n} travelers` : '', prog = D.PSHORT[p.pid] || p.pid;
  const tax = p.taxes == null ? ', taxes not confirmed' : ' + about $' + num(Math.round(p.taxes * 2 * p.n)) + ' taxes';
  let stay = `<button type="button" class="btn soft" id="idea-${i}" data-do="stay" data-i="${i}">Find a stay (1 search)</button>`;
  if (s?.busy) stay = '<p class="mut" role="status">' + glide() + 'Looking for a stay…</p>';
  else if (s?.err) stay += `<p class="bad" role="status">${esc(s.err)}</p>`;
  else if (s?.none) stay = '<p class="mut">No stays found for those days. Try the search above.</p>';
  else if (s?.h) {
    const h = s.h, t = tierOf(h);
    stay = `<div class="pick"><div class="row"><b>${esc(h.name)}</b>${h.level >= 0 ? `<span class="lvl l${h.level}">${LEVELS[h.level]}</span>` : ''}</div><p class="mut small">${esc(t.label + (t.by ? ' (our guess)' : ''))}, ${NIGHTS} nights from ${shortDate(h.date || p.date)}. ${num(h.pts)} hotel points. <a href="${esc(reviewLink(h))}" target="_blank" rel="noopener noreferrer" id="irv-${i}">See reviews on Google Maps</a></p></div>` +
      `<p class="total"><b>${num(miles + h.pts)} points in total</b><span class="mut small">${num(miles)} ${esc(prog)} miles (flights) + ${num(h.pts)} hotel points${esc(tax)}</span></p>` + pay(h, i) + whole(p, h, i, miles);
  }
  return `<li class="card idea">${cityPic(p.city)}<div class="row"><div><h3>${esc(p.city)}</h3><p class="mut">Flights from ${esc(p.from)} on ${shortDate(p.date)}: ${num(p.miles)} ${esc(prog)} miles each way, about ${num(miles)} round trip${who}.</p></div></div>${stay}</li>`;
}
/* the whole trip's worth: only with a typed flight cash price and the stay's own cash price, judged against your point value */
function whole(p, h, i, miles) {
  const typed = S.set.icash[p.city] || 0, stayCash = h.cash > 0 && (!h.cur || h.cur === 'USD') ? h.cash / 100 : 0, c = P.worth(S);
  const w = tripWorth({ cash: typed, n: p.n, taxes: p.taxes == null ? 0 : p.taxes * 2 * p.n, miles, stayCash, stayPts: h.pts, cents: c });
  const box = `<label class="cash">Round-trip flight cash price per person<input class="inp" id="icash-${i}" data-icash="${esc(p.city)}" inputmode="decimal" placeholder="$" value="${typed ? num(typed) : ''}"></label>`;
  const said = w ? `<div class="row worth"><span>Whole trip: ${w.cpp.toFixed(1)}¢ a point, against your ${c}¢${p.taxes == null ? ' (flight taxes not confirmed)' : ''}.</span><span class="lvl l${w.level}">${LEVELS[w.level]}</span></div>`
    : `<p class="mut small">${stayCash ? 'Type what the flights cost in cash for a deal level for the whole trip.' : 'The stay has no cash price in dollars, so the whole trip can’t be judged.'}</p>`;
  return box + said + '<p class="mut small">Not confirmed: check both prices before sending points.</p>';
}
function ideas() {
  const l = me.live ? tripPicks() : []; if (!l.length) return '';
  return `<section class="ideas"><h2>Trip ideas</h2><p class="mut">Your saved flight prices, each with a ${NIGHTS}-night stay. ${info('about-ideas', 'About trip ideas', ['Flight prices already saved on Cheap flights. Each stay starts the day you land.', 'The round trip is estimated as twice the one-way price.', 'The deal level is for the stay alone.'])}</p><ul class="ideaz">${l.map(idea).join('')}</ul>${credits()}</section>`;
}
ACT.stay = async (d) => {
  const p = tripPicks()[+d.i]; if (!p || T[p.city]?.busy) return;
  T[p.city] = { busy: true }; redraw(true);
  try {
    const q = new URLSearchParams({ location: stayWords(p.city), start: p.date, end: addDays(p.date, 2), nights: NIGHTS }), h = bestStay(judge((await L.api('hotels?' + q).finally(readCalls)).hotels));
    T[p.city] = h ? { h } : { none: true };
  } catch (e) { T[p.city] = { err: e.message }; }
  redraw(true); if (T[p.city].h) party(document.querySelectorAll('.idea .total')[+d.i] || null);
};

export function hotelChange(t) {
  /* a new check in keeps the number of nights. The other box is changed in place: redrawing would lose a date half typed */
  if (t.id === 'hdate') {
    const n = H.out ? gap(H.date, H.out) : 3, out = el('hout');
    if (t.value) { H.date = t.value; H.out = out.value = addDays(t.value, n >= 1 && n <= 5 ? n : 3); out.min = addDays(t.value, 1); }
    return true;
  }
  if (t.id === 'hout') { H.out = t.value; return true; }
  /* a new spot is looked up as soon as you leave the box, once there are stays to measure. It costs no search */
  if (t.id === 'hnear') { H.near = t.value; if (H.res) findSpot().then(() => redraw(true)); return true; }
  if (t.id === 'hrad') H.rad = +t.value;
  else if (t.id === 'hpts') H.pts = t.value;
  else if (t.id === 'hprog') H.prog = t.value;
  if (['hrad', 'hpts', 'hprog'].includes(t.id)) { snap(); H.shown = 30; setTimeout(() => redraw(true), 0); return true; }
  if (!t.dataset.icash) return false;
  const v = parseNum(t.value), all = { ...S.set.icash }; delete all[t.dataset.icash]; if (v) all[t.dataset.icash] = v;
  S.set.icash = Object.fromEntries(Object.entries(all).slice(-20)); save(); setTimeout(() => redraw(true), 0); return true;
}
export function hotelsPage() {
  const head = `<section class="head"><div><h1>Hotels ${tip('hotels')}</h1><p class="mut">Stays you can pay for with hotel points.</p></div>${tourButton('hotels')}</section>`;
  if (!me.live) return head + '<section class="card empty"><h2>Hotels need live searches</h2><p class="mut">Add your seats.aero key to the server to search hotels.</p></section>';
  const one = !H.busy && hotelNow();
  if (one) return head + opened(one, ref());
  queueMicrotask(mount);
  /* suggestions are for starting: once there are stays, they get the room (the “Where” box still offers them) */
  return head + form() + (H.res || H.busy || H.miss ? '' : quick()) + results() + ideas();
}
async function search() {
  if (H.busy) return;
  const nights = H.date && H.out ? gap(H.date, H.out) : 0;
  const wrong = H.loc.length < 2 ? 'Type a city or area first.' : !(nights >= 1) ? 'Check out must be after check in.' : nights > 5 ? 'Hotel searches go up to 5 nights. Pick an earlier check out.' : '';
  if (wrong) { H.err = wrong; return redraw(true); }
  Object.assign(H, { busy: true, err: '', miss: false, cut: false, shown: 30, sel: '', open: '', side: 'list', drop: false }); redraw(true);
  const q = { loc: H.loc, date: H.date, out: H.out, nights, within: H.within };
  try {
    const ask = new URLSearchParams({ location: stayWords(q.loc), start: q.date, end: addDays(q.date, +q.within), nights });
    const [r, , centre] = await Promise.all([L.api('hotels?' + ask).finally(readCalls), findSpot(), findCentre(q.loc)]);
    H.res = judge(r.hotels).map((h) => ({ ...h, date: h.date || q.date, nights: h.nights || nights, loc: q.loc }));
    H.q = q; H.cut = r.more === true; H.centre = middle(centre, H.res); H.fit++;
    S.set.hrecent = [{ loc: q.loc, date: q.date, out: q.out, near: H.near.trim() }, ...recent().filter((x) => x.loc !== q.loc)].slice(0, 4); save();
  } catch (e) { H.res = null; H.centre = null; H.err = e.message; H.miss = /couldn’t find/.test(e.message); }
  H.busy = false; redraw(true);
  /* an Excellent stay in the list gets a little cheer */
  const top = document.querySelector('.hotel .lvl.l4'); if (top) party(top);
}
ACT.hsearch = () => { snap(); return search(); };
/* the same search for another day, then the same hotel */
ACT.hdates = async (d) => {
  const id = H.open, n = H.q?.nights; if (!n) return;
  Object.assign(H, { date: d.k, out: addDays(d.k, n), within: '0' });
  await search();
  if (H.res?.some((h) => h.id === id)) show(id); else toast('That hotel isn’t listed for those days.');
};
ACT.hsort = (d) => { snap(); S.set.hsort = d.v; save(); redraw(true); };
ACT.hup = () => { snap(); H.up = !H.up; H.shown = 30; redraw(true); };
ACT.hmore = () => { snap(); H.shown += 30; redraw(true); };
ACT.hview = (d) => { snap(); S.set.hview = d.v; save(); redraw(true); };

/* the Tracked page's hotel stays */
const CHECK = {}; /* a price being checked, or what went wrong */
export function savedStays(order, cls) {
  const row = (x) => {
    const k = esc(stayKey(x)), past = x.date < today(), was = CHECK[stayKey(x)];
    const diff = x.now > 0 ? (x.now === x.pts ? 'the same' : x.now < x.pts ? num(x.pts - x.now) + ' less' : num(x.now - x.pts) + ' more') : '';
    const checked = x.nowAt ? `<p class="hnow">${x.now > 0 ? `<b>${num(x.now)} points</b> ${esc(diff)}, checked ${ago(x.nowAt)}.` : `No award price listed for this stay, checked ${ago(x.nowAt)}.`}</p>` : '';
    const check = x.track && !past ? `<button type="button" class="btn soft" id="hc-${k}" data-do="hcheck" data-k="${k}"${was === 'busy' ? ' disabled' : ''}>${was === 'busy' ? 'Checking…' : 'Check price (1 search)'}</button>` : '';
    return `<li class="card svf"><h3>${esc(x.name)}</h3><p class="mut">${esc([x.city, shortDate(x.date) + ', ' + plural(x.nights, 'night'), CHAIN[x.source] || x.source].filter(Boolean).join(' · '))}</p>` +
      `<p class="big"><b>${num(x.pts)}</b> points<small>${x.track ? 'Tracked' : 'Saved'}${x.cash > 0 ? ' · cash about ' + esc(cash(x)) : ''}</small></p>${checked}${was && was !== 'busy' ? `<p class="bad" role="status">${esc(was)}</p>` : ''}` +
      `<p class="stale sm"><b>Not live</b><span>${past ? 'These dates have passed. ' : ''}As seen ${ago(x.at)}. Not confirmed: check the hotel’s site before sending points.</span></p>` +
      `<div class="row foot"><button type="button" class="btn plain" id="hr-${k}" data-do="hforget" data-k="${k}">Remove</button>${check}${past ? '' : `<button type="button" class="btn soft" id="ho-${k}" data-do="hsaved" data-k="${k}">Search these dates (1 search)</button>`}</div></li>`;
  };
  return `<section class="saved"><h2 class="sub">Hotel stays</h2>${S.stays.length ? `<ul class="${cls}">${order(S.stays, (x) => x.pts, (x) => x.date).map(row).join('')}</ul>` : '<p class="mut">None yet. Open a hotel and press “Save” or “Track price” to keep it here.</p>'}</section>`;
}
const keptAs = (k) => S.stays.find((x) => stayKey(x) === k);
ACT.hforget = (d) => {
  const i = S.stays.findIndex((x) => stayKey(x) === d.k), x = S.stays[i]; if (!x) return;
  S.stays = S.stays.filter((y) => y !== x); save(); redraw(true);
  toast('Removed the hotel stay.', () => { S.stays.splice(i, 0, x); save(); redraw(true); });
};
ACT.hcheck = async (d) => {
  const x = keptAs(d.k); if (!x || CHECK[d.k] === 'busy') return;
  CHECK[d.k] = 'busy'; redraw(true);
  try {
    const r = await L.api('hotel?' + new URLSearchParams({ id: x.id, start: x.date, end: x.date, nights: x.nights })).finally(readCalls);
    const now = keptAs(d.k); if (now) { now.now = (night => (night ? stayPoints(night, x.nights) : 0))(r.nights.find((n) => n.date === x.date)?.pts); now.nowAt = Date.now(); save(); }
    delete CHECK[d.k];
  } catch (e) { CHECK[d.k] = e.message; }
  redraw(true);
};
ACT.hsaved = (d) => {
  const x = keptAs(d.k); if (!x || H.busy) return;
  move(x.loc || x.city);
  Object.assign(H, { date: x.date, out: addDays(x.date, x.nights), within: '0', open: '', res: null });
  addEventListener('hashchange', () => search(), { once: true });
  location.hash = '#hotels';
};
