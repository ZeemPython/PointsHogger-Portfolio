/* Tracked prices, My points and Settings. */
import { D, P, $, esc, num, port, plural, and, median, today, gap, shortDate, medDate, range, ago, checked, notLive, I, opts, seg, money, placesName, routeName, apLine, fresh, ACT, toast, tip, openPop, phone, parseNum, uniq, airlines, glide } from './lib.js';
import { S, me, save, push, look, home, many, readCalls, get } from './store.js';
import { U, R, redraw, openTrip, learnt, sorter, viewSeg, fold } from './search.js';
import { PERKS, setPerks, reprice, clock, plusTax } from './flights.js';
import { dealsState } from './deals.js';
import { hotelsPage, hotelChange, savedStays } from './hotels.js';
import { cardsPage } from './cards.js';
import { anywherePage } from './anywhere.js';
import { tripQ } from './trip.js';
import { flag } from './flags.js';
import { dot } from './shapes.js';
const L = window.PointsHoggerLogin;

/* ---------- Tracked prices ---------- */
let busy = '';
const alive = (t) => t.q.d2 >= today();
function took(t, offers) {
  const l = offers.filter((o) => !o.seats || o.seats >= t.q.n), was = t.at ? t.low : undefined;
  t.low = l.length ? Math.min(...l.map((o) => o.miles)) : null; t.days = uniq(l.map((o) => o.date)).length; t.at = offers.saved || Date.now();
  /* when seats.aero last looked at that lowest price, which can be long before you asked */
  const lowest = l.filter((o) => o.miles === t.low).sort((a, b) => (b.at || 0) - (a.at || 0));
  t.seen = lowest[0]?.at || null;
  /* the airports of that very price */
  if (lowest[0]) { t.o = lowest[0].o; t.d = lowest[0].d; } else { delete t.o; delete t.d; }
  if (t.low == null) return;
  t.hist = { ...t.hist, [today()]: t.low };
  const tell = was === null ? ['Seats opened: ' + routeName(t.q), 'From ' + num(t.low) + ' points'] : t.low < was ? [routeName(t.q) + ' dropped to ' + num(t.low), 'Was ' + num(was) + ' points'] : null;
  if (tell) S.alerts = [{ id: t.id + Date.now(), t: t.id, text: tell[0], sub: tell[1] + ', one way, per person, departing ' + range(t.q.d1, t.q.d2), at: today(), read: false }, ...S.alerts].slice(0, 30);
}
ACT.track = () => {
  const { q, offers, filtered, saved } = tripQ(), t = { id: 't' + Date.now().toString(36), q: { ...q } };
  took(t, Object.assign(offers, { saved })); S.tracks.unshift(t); learnt('track'); save(); toast('Tracking ' + routeName(q) + (filtered ? '. Your filters aren’t part of it.' : '')); redraw();
};
ACT.untrack = (d) => {
  const i = S.tracks.findIndex((x) => x.id === d.id), t = S.tracks[i], told = S.alerts.filter((a) => a.t === d.id);
  S.tracks = S.tracks.filter((x) => x !== t); S.alerts = S.alerts.filter((a) => a.t !== d.id);
  save(); redraw();
  /* Undo brings back its price history and the drops under the bell */
  toast('Stopped tracking ' + routeName(t.q) + '.', () => { S.tracks.splice(i, 0, t); S.alerts = [...told, ...S.alerts].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30); save(); redraw(); });
};
ACT.opentrack = (d) => { const { q } = S.tracks.find((x) => x.id === d.id); openTrip({ ...q, d1: q.d1 < today() ? today() : q.d1 }); };
ACT.checkall = async () => {
  if (busy) return;
  try {
    for (const t of S.tracks.filter(alive)) { busy = t.id; redraw(true); took(t, await many(t.q, 1)); save(); }
    toast('Prices are up to date');
  } catch (e) { toast(e.message); }
  busy = ''; redraw();
};
function chart(t) {
  const h = Object.keys(t.hist || {}).sort().map((d) => ({ d, v: t.hist[d] }));
  if (h.length < 2) return '<p class="mut nohist">Price history builds up each time you check.</p>';
  const W = 340, H = 112, vals = h.map((x) => x.v), mn = Math.min(...vals), mx = Math.max(...vals), pad = (mx - mn) * 0.15 || mx * 0.05, days = gap(h[0].d, h.at(-1).d);
  const X = (d) => 8 + (gap(h[0].d, d) / days) * (W - 16), Y = (n) => 8 + ((mx + pad - n) / (mx - mn + 2 * pad)) * (H - 34), e = h.at(-1);
  return `<div class="chart" data-pts="${esc(JSON.stringify(h.map((x) => ({ x: X(x.d) / W, y: Y(x.v) / H, d: shortDate(x.d), v: num(x.v) }))))}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Lowest price on the days you checked: ${num(h[0].v)} points on ${shortDate(h[0].d)}, ${num(e.v)} on ${shortDate(e.d)}"><line class="base" x1="8" x2="${W - 8}" y1="${H - 22}" y2="${H - 22}"/><polyline pathLength="1" points="${h.map((x) => X(x.d).toFixed(1) + ',' + Y(x.v).toFixed(1)).join(' ')}"/><line class="hair" y1="4" y2="${H - 22}"/><circle cx="${X(e.d).toFixed(1)}" cy="${Y(e.v).toFixed(1)}" r="5"/><text x="8" y="${H - 4}">${shortDate(h[0].d)}</text><text x="${W - 8}" y="${H - 4}" text-anchor="end">${e.d === today() ? 'Today' : shortDate(e.d)}</text></svg><div class="hint" hidden></div></div>`;
}
document.addEventListener('pointermove', (e) => {
  const c = e.target.closest?.('.chart');
  document.querySelectorAll('.chart').forEach((x) => { if (x !== c) { x.querySelector('.hint').hidden = true; x.classList.remove('over'); } });
  if (!c) return;
  const r = c.getBoundingClientRect(), at = (e.clientX - r.left) / r.width, p = JSON.parse(c.dataset.pts).reduce((a, b) => (Math.abs(b.x - at) < Math.abs(a.x - at) ? b : a)), t = c.querySelector('.hint'), hair = c.querySelector('.hair');
  t.innerHTML = `<b>${p.v}</b> ${p.d}`; t.hidden = false; c.classList.add('over');
  t.style.left = Math.max(56, Math.min(r.width - 56, p.x * r.width)) + 'px'; t.style.top = p.y > 0.45 ? '0' : '52%';
  hair.setAttribute('x1', p.x * 340); hair.setAttribute('x2', p.x * 340);
});
/* “Newest first” is the order they are kept in */
const order = (l, pts, date) => { const k = S.set.tsort, by = k === 'pts' ? (a, b) => (pts(a) ?? 1e9) - (pts(b) ?? 1e9) : k === 'date' ? (a, b) => date(a).localeCompare(date(b)) : null; return by ? [...l].sort(by) : l; };
const slim = () => S.set.tview === 'list';
const grid = () => (slim() ? 'hotels slim' : 'tiles wide') + (U.fresh ? ' fresh' : '');
/* a flag when every place asked for is in the one country */
const flagOf = (l) => { const f = uniq(l.map((c) => flag(D.BY[c]?.city))); return f.length === 1 ? f[0] : ''; };
function track(t, i) {
  const vals = Object.values(t.hist || {}), typ = vals.length > 2 ? median(vals) : null, diff = typ && t.low ? t.low - typ : 0, gone = !alive(t);
  const body = `<div class="row"><div><h2>${flagOf(t.q.to)}${esc(routeName(t.q))}</h2><p class="mut">One way, ${D.CABIN[t.q.cabin].label.toLowerCase()}, ${plural(t.q.n, 'traveler')}</p><p class="mut">Departing ${range(t.q.d1, t.q.d2)}</p></div><button type="button" class="icon" id="un-${t.id}" data-do="untrack" data-id="${t.id}" aria-label="Stop tracking ${esc(routeName(t.q))}">${I.x}</button></div>` +
    `<p class="big">${gone ? 'Dates have passed<small>It isn’t checked any more. Remove it, then search new dates and track those.</small>' : busy === t.id ? '' + glide() + 'Checking…' : t.low == null ? 'No seats yet' : `<b>${num(t.low)}</b> points per person${apLine(t)}`}${!gone && diff && busy !== t.id ? `<small class="${diff < 0 ? 'good' : ''}">${num(Math.abs(diff))} ${diff < 0 ? 'below' : 'above'} usual</small>` : ''}</p>` + chart(t) +
    `<div class="row foot"><small class="mut">${t.at ? 'You checked ' + ago(t.at) : 'Not checked yet'}${me.live && t.seen && !gone ? '<br>' + checked(t.seen, 'seats.aero saw this price') : ''}</small>${gone ? `<button type="button" class="btn soft" id="op-${t.id}" data-do="untrack" data-id="${t.id}">Remove</button>` : `<button type="button" class="btn soft" id="op-${t.id}" data-do="opentrack" data-id="${t.id}">See flights</button>`}</div>`;
  return `<article class="card track" style="--i:${i}">${slim() ? fold('tr-' + t.id, flagOf(t.q.to) + esc(routeName(t.q)), 'Departing ' + range(t.q.d1, t.q.d2), `<b>${gone ? 'Passed' : t.low == null ? 'No seats' : num(t.low) + ' pts'}</b>`, body) : body}</article>`;
}
function trackedPage() {
  const n = S.tracks.filter(alive).length;
  const old = me.live && n ? notLive() : '';
  return `<section class="head"><div><h1>Tracked prices ${tip('tracked')}</h1><p class="mut">Prices change only when you press “Check prices”.</p></div>${n ? `<button type="button" class="btn" id="ca" data-do="checkall"${busy ? ' disabled' : ''}>${I.refresh}Check prices (${plural(n, 'search').replace('searchs', 'searches')})</button>` : ''}</section>` + old +
    (S.tracks.length || S.saved.length || S.stays.length ? `<div class="tools">${sorter('tsort', 'Sort', [['new', 'Newest first'], ['pts', 'Fewest points'], ['date', 'Soonest departure']])}<span class="sp"></span>${viewSeg('tview')}</div>` : '') +
    (S.tracks.length ? `<div class="${grid()}">${order(S.tracks, (t) => t.low, (t) => t.q.d1).map(track).join('')}</div>` : `<section class="card empty"><h2>Nothing tracked yet</h2><p class="mut">Tracking keeps a trip’s lowest price, so you can see when it drops. Search for a trip, then press “Track price”.</p><a class="btn" href="#">Search flights</a></section>`) + savedFlights() + savedStays(order, grid()) + seatsAlerts();
}
/* ---------- Flights saved one by one, as seen when saved. Nothing checks them again by itself ---------- */
function savedFlights() {
  const row = (x, i) => { const name = esc(port(x.o)) + ' to ' + esc(port(x.d)), body = `<h3>${name}</h3><p class="mut">${medDate(x.date)}${x.dep ? ', ' + clock(x.dep) + ' to ' + clock(x.arr) : ', times not confirmed'}. ${esc([airlines(x.air), x.nums, D.CABIN[x.cab]?.label, plural(x.n, 'traveler')].filter(Boolean).join(', '))}</p>` +
    `<p class="big"><b>${num(x.miles)}</b> ${esc(D.PSHORT[x.pid])} miles per person<small>${esc(plusTax(x).replace(/^, /, ''))}</small></p><p class="stale sm"><b>Not live</b><span>As seen when you saved it, ${ago(x.at)}${x.seen ? '. seats.aero had last checked it ' + ago(x.seen) : ''}. Not confirmed: check the actual booking before sending points.</span></p>` +
    `<div class="row foot"><button type="button" class="btn plain" id="svr-${x.id}" data-do="unsavef" data-id="${x.id}">Remove</button><button type="button" class="btn soft" id="svo-${x.id}" data-do="opensaved" data-id="${x.id}">Search this day</button></div>`;
    return `<li class="card svf" style="--i:${i}">${slim() ? fold('sv-' + x.id, name, 'Not live · ' + medDate(x.date), `<b>${num(x.miles)} pts</b>`, body) : body}</li>`; };
  return `<section class="saved"><h2 class="sub">Saved flights</h2>${S.saved.length ? `<p class="mut">Prices as seen when saved. They don’t change until you search again (1 or 2 searches).</p><ul class="${grid()}">${order(S.saved, (x) => x.miles, (x) => x.date).map(row).join('')}</ul>` : '<p class="mut">None yet. Open a flight and press “Save this flight” to keep it here.</p>'}</section>`;
}
ACT.unsavef = (d) => {
  const i = S.saved.findIndex((x) => x.id === d.id), x = S.saved[i]; if (!x) return;
  S.saved = S.saved.filter((y) => y !== x); save(); redraw(true);
  toast('Removed the saved flight.', () => { S.saved.splice(i, 0, x); S.saved = S.saved.slice(0, 30); save(); redraw(true); });
};
ACT.opensaved = (d) => { const x = S.saved.find((y) => y.id === d.id); if (x) openTrip({ from: [x.o], to: [x.d], d1: x.date, d2: x.date, cabin: x.cab, n: x.n, all: false, mix: false }); };

/* ---------- The alerts you set up on seats.aero. Read only, and only when you ask: it costs one search ---------- */
let SA = null;
const KIND = { united_upgrade: 'United upgrade', cathay: 'Cathay', seat: 'Seat', fare: 'Fare' };
function seatsAlerts() {
  if (!me.live) return '';
  const a = SA?.list, make = '<a class="btn plain" id="sa-make" href="https://seats.aero/alerts" target="_blank" rel="noopener noreferrer">Make alerts on seats.aero</a>';
  const row = (x) => `<li><b>${esc(port(x.o))} to ${esc(port(x.d))}</b><span class="mut">${esc([KIND[x.type] || '', x.any ? 'Any day' : x.from && x.to ? range(x.from, x.to) : '', x.cabins.map((c) => c[0].toUpperCase() + c.slice(1)).join(', '), D.PSHORT[D.SOURCE?.[x.source] || x.source] || x.source, x.max ? 'up to ' + num(x.max) + ' points' : '', x.direct ? 'nonstop' : '', x.paused ? 'paused' : '', x.nick].filter(Boolean).join(', '))}</span></li>`;
  return `<section class="card sa"><h2>Your seats.aero alerts</h2><p class="mut">seats.aero can watch routes for you and email or text when a seat opens. Alerts are made on its site. This shows the ones you have.</p>${SA?.busy ? '<p class="mut" role="status">' + glide() + 'Getting your alerts…</p>' : ''}${SA?.err ? `<p class="bad" role="status">${esc(SA.err)}</p>` : ''}${a ? (a.length ? `<ul class="salist">${a.map(row).join('')}</ul>` : '<p class="mut">You have no alerts yet.</p>') : ''}<div class="row"><button type="button" class="btn soft" id="sa-load" data-do="salist"${SA?.busy ? ' disabled' : ''}>${a ? 'Update (up to 1 search)' : 'Show my alerts (1 search)'}</button>${make}</div></section>`;
}
ACT.salist = async () => {
  if (SA?.busy) return;
  SA = { ...SA, busy: true, err: '' }; redraw(true);
  try { SA = { list: (await L.api("alerts").finally(readCalls)).alerts }; } catch (e) { SA = { ...SA, busy: false, err: e.message }; }
  readCalls(); redraw(true);
};

/* ---------- Alerts ---------- */
export const unread = () => S.alerts.filter((a) => !a.read && a.m !== 'sample').length;
ACT.bell = (d, b) => {
  const l = S.alerts.filter((a) => a.m !== 'sample');
  openPop(b, `<h3>Price drops</h3>${l.length ? `<ul class="alerts">${l.map((a) => `<li><a href="#tracked"${a.read ? '' : ' class="new"'}><b>${esc(a.text)}</b><small>${esc(a.sub)}. Seen ${shortDate(a.at)}</small></a></li>`).join('')}</ul>` : `<p class="mut">${S.tracks.length ? 'None yet. Press “Check prices” on the Tracked page.' : 'Track a trip, then press “Check prices” on the Tracked page. Drops show up here.'}</p>`}`, { cls: 'bellbox', label: 'Price drops', done: () => redraw('top') });
  if (unread()) { S.alerts.forEach((a) => { a.read = true; }); save(); }
};

/* ---------- My points ---------- */
function pointsPage() {
  let all = 0, ready = 0;
  D.BANKS.forEach((b) => { const n = S.points[b.id] || 0; all += n; if (P.level(S, b.id) !== 'none') ready += n; });
  Object.values(S.miles).forEach((n) => { all += n; ready += n; });
  const stat = (n, w) => `<div><b>${n}</b><span class="mut">${w}</span></div>`;
  return `<section class="head"><div><h1>My points ${tip('bank')}</h1><p class="mut">Add your cards and how many points you have.</p></div><a class="btn soft" id="tocards" href="#cards">Card deals</a></section><section class="card stats">${all === ready ? '' : stat(num(all), 'Total points')}${stat(num(ready), 'Ready to use')}${stat(money((ready * P.worth(S)) / 100), 'Worth about')}</section>` +
    `<div class="tiles wide${U.fresh ? ' fresh' : ''}">${D.BANKS.map((b, i) => bank(b, i)).join('')}${miles()}</div>${partner()}${perks()}${phone() ? tucked() : table()}`;
}
/* two travelers, two wallets: a second person's points, cards and miles, typed by hand inside this account */
function partner() {
  const w = S.w2, sw = `<button type="button" class="setrow" id="duo" role="switch" aria-checked="${w.on}" data-do="duo"><span>Travelling with someone<small class="mut">Add their points too. For 2 travelers, an opened flight then says whose points to send: yours, theirs, or one seat each.</small></span><i class="sw1"></i></button>`;
  return `<section class="card partner">${sw}${w.on ? `<label class="setrow"><span>Their name</span><input class="inp" id="w2name" maxlength="30" placeholder="Name" autocomplete="off" value="${esc(w.name)}"></label>` : ''}</section>` +
    (w.on ? `<h2 class="sub">${esc(w.name ? w.name + '’s' : 'Their')} points</h2><div class="tiles wide">${D.BANKS.map((b, i) => bank(b, i, w, '2')).join('')}${miles(w, '2')}</div>` : '');
}
ACT.duo = () => { S.w2.on = !S.w2.on; save(); redraw(true); };
/* cheaper prices for card holders and members, which seats.aero already sends. Off until you say you have them */
const PERKHELP = { UACARD: 'United cardholder prices', UAELITE: 'Premier members’ prices, best with the card too', DLAMEX: 'Delta Amex cardholder prices', SMILESCLUB: 'Smiles club member prices', LIFEMILESPLUS: 'LifeMiles Plus member prices', BASICECONOMY: 'The cheapest Delta and JetBlue fares, with the most limits' };
function perks() {
  const on = S.set.perks;
  return `<section class="card perks"><h2>Cheaper prices you may have ${tip('perks')}</h2><p class="mut">Switch on what you have, and prices show what it gets you.</p>${Object.keys(PERKS).map((k) => `<button type="button" class="setrow" id="perk-${k}" role="switch" aria-checked="${on.includes(k)}" data-do="perk" data-id="${k}"><span>${PERKS[k].n}<small class="mut">${PERKHELP[k]}</small></span><i class="sw1"></i></button>`).join('')}<p class="mut small">seats.aero shows these prices but doesn’t say what each one needs. Not confirmed: check the price on the airline’s site.</p></section>`;
}
ACT.perk = (d) => {
  if (!PERKS[d.id]) return;
  S.set.perks = S.set.perks.includes(d.id) ? S.set.perks.filter((k) => k !== d.id) : [...S.set.perks, d.id];
  setPerks(S.set.perks);
  /* prices already on screen and saved change at once: nothing is searched again */
  for (const x of [S.deals, S.favDeals, R, dealsState()]) reprice(x);
  save(); redraw(true);
};
/* the table is long, and looked at now and then: a phone keeps it behind a button */
let where = false;
const tucked = () => `<button type="button" class="whereto" id="where" data-do="where" aria-expanded="${where}"><span>Where your points can go</span>${I.right}</button>${where ? table() : ''}`;
ACT.where = () => { where = !where; redraw(true); };
/* w: whose wallet (yours, or the second traveler's with k '2') */
function bank(b, i, w = S, k = '') {
  const mine = b.cards.filter((c) => w.cards.includes(c.id)), rest = b.cards.filter((c) => !mine.includes(c)), l = P.level(w, b.id), n = w.points[b.id] || 0, dw = k ? ' data-w="2"' : '';
  const note = b.open ? ['', 'Any Bilt account can send points to airlines.'] : l === 'none' && mine.length ? ['bad', `You need ${b.need} to send these to airlines.`] : l === 'none' && n ? ['bad', 'Add your card so these points count.'] : l === 'part' ? ['bad', `You get about 30% fewer miles without ${b.need}.`] : null;
  return `<section class="card bank" style="--i:${i}"><div class="row"><h2>${dot(b.id)}${b.name}</h2><input class="inp" id="pt${k}-${b.id}" data-pts="${b.id}"${dw} inputmode="numeric" placeholder="0" aria-label="${b.name} points" value="${n ? num(n) : ''}"></div>` +
    '<div class="pick">' + (mine.length ? `<div class="chips">${mine.map((c) => `<button type="button" class="chip sm" id="rc${k}-${c.id}" data-do="rmcard" data-id="${c.id}"${dw} aria-label="Remove ${c.n}">${c.n}${I.x}</button>`).join('')}</div>` : '') +
    (rest.length ? `<select class="inp" id="ad${k}-${b.id}" data-addcard${dw} aria-label="Add a ${b.name} card">${opts([['', 'Add a card'], ...rest.map((c) => [c.id, c.n])], '')}</select>` : '') + '</div>' + (note ? `<p class="${note[0] || 'mut'}">${note[1]}</p>` : '') + '</section>';
}
function miles(w = S, k = '') {
  const have = Object.keys(w.miles), rest = Object.keys(D.PROG).filter((p) => !have.includes(p)).sort((x, y) => (D.PROG[x].n < D.PROG[y].n ? -1 : 1)), dw = k ? ' data-w="2"' : '';
  const add = k ? '<select class="inp" id="addmiles2" data-w="2" aria-label="Add an airline">' : '<select class="inp" id="addmiles" aria-label="Add an airline">';
  return `<section class="card bank" style="--i:5"><div class="row"><h2>Airline miles</h2></div>${have.map((p) => `<div class="mile"><label for="mi${k}-${p}">${D.PROG[p].n}</label><input class="inp" id="mi${k}-${p}" data-miles="${p}"${dw} inputmode="numeric" placeholder="0" value="${w.miles[p] ? num(w.miles[p]) : ''}"><button type="button" class="icon" id="rm${k}-${p}" data-do="rmmiles" data-id="${p}"${dw} aria-label="Remove ${D.PROG[p].n}">${I.x}</button></div>`).join('')}${add}${opts([['', 'Add an airline'], ...rest.map((p) => [p, D.PROG[p].n])], '')}</select></section>`;
}
function table() {
  const now = D.BONUS.filter((x) => x.until >= today()), rows = Object.keys(D.PSHORT).filter((p) => D.BANKS.some((b) => D.TRANSFERS[b.id][p])).sort((x, y) => (D.PSHORT[x] < D.PSHORT[y] ? -1 : 1));
  return `<section class="card"><h2>Where your points can go</h2><p class="mut">Miles you get for 1,000 points. Coloured ones work with your cards.</p><div class="scroll"><table><thead><tr><td></td>${D.BANKS.map((b) => `<th scope="col">${dot(b.id)}${b.name}</th>`).join('')}</tr></thead><tbody>${rows.map((p) => `<tr><th scope="row">${D.PSHORT[p]}</th>${D.BANKS.map((b) => {
    const mine = b.open && !S.points[b.id] ? 0 : P.rate(b.id, p, P.level(S, b.id)), r = mine || P.rate(b.id, p, 'full');
    return `<td${mine ? ' class="on"' : ''}>${r ? num(r * 1000) : '<span class="sr">No</span>'}</td>`;
  }).join('')}</tr>`).join('')}</tbody></table></div>${now.length ? `<p class="mut">Extra right now: ${now.map((x) => `${D.BANK[x.bank].name} to ${D.PSHORT[x.pid]}: ${Math.round(x.extra * 100)}% extra, until ${shortDate(x.until)}`).join('. ')}. Not in the table above. How to pay counts them.</p>` : ''}${fresh(['ratios', 'bonus'])}<p class="mut small">Not confirmed: check that your bank shows the same before sending points.</p></section>`;
}
const wallet = (d) => (d.w ? S.w2 : S);
ACT.rmcard = (d) => { const w = wallet(d); w.cards = w.cards.filter((c) => c !== d.id); save(); redraw(true); };
ACT.rmmiles = (d) => { delete wallet(d).miles[d.id]; save(); redraw(true); };

/* ---------- Searches left ---------- */
/* how many searches this account can still do today */
/* what seats.aero says is left. null: it hasn't told this app yet */
export const keyLeft = () => me.calls.left ?? (me.calls.renewed ? 1000 : null);
export const canDo = () => { const c = me.calls; return Math.max(0, Math.min((c.left ?? 1000) - 10, c.max - c.used)); };
/* low: under 100 (or 15% of a bigger limit), but a small limit only under a quarter of it */
export const lowness = () => { const c = canDo(), m = me.calls.max; return c < 1 ? 'out' : c < Math.max(Math.min(100, m / 4), m * 0.15) ? 'low' : ''; };
function resetText() {
  const t = new Date(); t.setUTCHours(24, 0, 0, 0);
  return 'Both start again at ' + t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '') + '.';
}
const bar = (label, left, all) => `<div class="left"><div class="row"><span>${label}</span><b>${num(Math.max(0, left))} of ${num(all)}</b></div><div class="meter"><i style="width:${Math.max(0, Math.min(100, (left / all) * 100))}%"></i></div></div>`;
const unknown = (label) => `<div class="left"><div class="row"><span>${label}</span><b>Not known yet</b></div></div>`;
function source() {
  const c = me.calls;
  if (keyLeft() == null) return 'seats.aero gives its count with your first search.';
  if (c.renewed) return 'seats.aero’s count has started again since your last search.';
  return c.at ? 'seats.aero gave that count ' + ago(c.at * 1000) + '.' : '';
}
/* hotel searches (rooms.aero) are counted on their own, per account */
export const hotelsLeft = () => Math.max(0, me.calls.hotels - (me.calls.hused ?? 0));
export const usage = () => (keyLeft() == null ? unknown('Left for the whole app') : bar('Left for the whole app', keyLeft(), 1000)) + bar('Left of your daily limit', me.calls.max - me.calls.used, me.calls.max) + bar('Hotel searches left today', hotelsLeft(), me.calls.hotels) + `<p class="mut">${source()} ${resetText()}</p>`;
/* daily limits are set by the admin only, on People: nobody changes their own */
export const callPop = () => `<h3>Searches left today</h3>${usage()}${me.owner ? '<a class="btn soft" href="#people">Change limits</a>' : ''}`;
ACT.calls = (d, b) => openPop(b, callPop(), { cls: 'callbox', label: 'Searches left today' });

/* ---------- Invites: only the owner (the first account) sees this, and the server checks that again every time ---------- */
const INV = { list: null, code: '', loading: false, armed: '' };
const isoOf = (sec) => { const d = new Date(sec * 1000); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
function inviteCard() {
  if (!me.owner) return '';
  const open = (INV.list || []).filter((x) => !x.used && x.exp * 1000 > Date.now());
  return `<section class="card inv"><h2>Invite someone</h2><p class="mut">Only you see this. Make a code for one person.</p>` +
    `<form class="lform" id="invform">${L.input('invlabel', 'Who is it for?', 'maxlength="40" autocomplete="off" required')}<p class="err" id="inverr" role="alert" hidden></p><button class="btn" id="invgo" type="submit">Make an invite code</button></form>` +
    (INV.code ? `<div class="invbox" role="status"><code id="invcode">${esc(INV.code)}</code><button type="button" class="btn soft" id="invcopy" data-do="copyinv">Copy</button></div><p class="mut small">Shown once. Send it to them yourself. Works once, for 7 days.</p>` : '') +
    `<h3>Open invites</h3>${INV.list == null ? `<p class="mut">${glide()}Loading…</p>` : open.length ? `<ul class="invs">${open.map((x) => `<li><div><b>${esc(x.label)}</b><small class="mut">Expires ${shortDate(isoOf(x.exp))}</small></div><button type="button" class="btn ${INV.armed === x.id ? 'soft' : 'plain'}" id="unv-${x.id}" data-do="unvite" data-id="${x.id}" aria-label="${INV.armed === x.id ? 'Yes, revoke' : 'Revoke'} the invite for ${esc(x.label)}">${INV.armed === x.id ? 'Yes, revoke' : 'Revoke'}</button></li>`).join('')}</ul>` : '<p class="mut">None open.</p>'}</section>`;
}
async function loadInvites() {
  if (INV.loading) return;
  INV.loading = true;
  try { INV.list = (await L.api('invites')).invites; } catch (e) { INV.list = []; toast(e.message); }
  INV.loading = false; redraw(true);
}
ACT.copyinv = () => { const b = $('invcopy'); navigator.clipboard.writeText(INV.code).then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Couldn’t copy. Select it instead.'; }); };
/* the first press asks, the second revokes: a revoked code can't be brought back */
ACT.unvite = async (d) => {
  if (INV.armed !== d.id) { INV.armed = d.id; return redraw(true); }
  INV.armed = '';
  try { await L.api('invite/revoke', { id: d.id }); INV.list = (INV.list || []).filter((x) => x.id !== d.id); toast('Invite revoked. That code no longer works.'); } catch (e) { toast(e.message); }
  redraw(true);
};

/* ---------- Settings ---------- */
const COLORS = ['blue', 'green', 'purple', 'pink', 'red', 'orange', 'yellow', 'grey'], cap = (s) => s[0].toUpperCase() + s.slice(1);
function settingsPage() {
  const h = home(), name = me.name, u = `<input type="text" autocomplete="username" value="${esc(name)}" hidden>`;
  return `<section class="head"><div><h1>Settings</h1><p class="mut">Signed in as ${esc(name)}${me.owner ? ', the admin account' : ''}</p></div><button type="button" class="btn soft" id="out" data-do="signout">Sign out</button></section><div class="set2">${me.owner ? `<section class="card"><h2>People</h2><p class="mut">${me.waiting ? plural(me.waiting, 'request') + ' waiting for you.' : 'Nobody is waiting.'} Approve requests, and see who is in and what happened.</p><a class="btn soft" id="topeople" href="#people">Open People</a></section>` : ''}${inviteCard()}<section class="card"><h2>Colours</h2><div class="sws" role="group" aria-label="Colour">${COLORS.map((c) => `<button type="button" class="sw" id="sw-${c}" data-do="colour" data-v="${c}" aria-pressed="${S.set.color === c}"><i data-color="${c}">${I.check}</i>${cap(c)}</button>`).join('')}</div>${seg('mode', [['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']], S.set.mode, 'Light or dark')}</section>` +
    `<section class="card"><h2>Searches ${tip('left')}</h2>${usage()}<p class="mut small">${me.owner ? 'Change anyone’s daily limit, yours too, on People.' : 'Only the app’s admin can change it.'}</p></section>` +
    `<section class="card"><h2>What a point is worth to you ${tip('worth')}</h2><p class="mut">In cents. Below this, the app says to pay cash. It starts at 1.5¢.</p><label class="setrow"><span>Cents a point (0.5 to 5)</span><input class="inp" id="cents" inputmode="decimal" autocomplete="off" value="${P.worth(S)}"></label></section>` +
    `<section class="card"><h2>How old is this?</h2><p class="mut">When each set of facts was last checked.</p><ul class="facts">${P.facts().map((f) => `<li><div class="row"><b>${esc(f.n)}</b><span class="lvl ${f.stale ? 'l1' : 'l2'}">${f.age < 1 ? 'Checked today' : plural(f.age, 'day') + ' old'}</span></div><small class="mut">${f.stale ? 'May be out of date. ' : ''}Checked ${shortDate(f.on)}, from ${esc(f.src)}. Counts as old after ${plural(f.days, 'day')}.</small></li>`).join('')}</ul><p class="mut small">Claude refreshes these: it checks the sources and shows what changed before anything is updated.</p></section>` +
    `<section class="card"><h2>Where you fly from</h2><p class="mut">${S.home ? 'Always ' + esc(placesName(S.home)) : h ? 'Near you now: ' + esc(placesName(h)) : 'Your location wasn’t found.'}</p><div class="seg" role="group" aria-label="Where you fly from"><button type="button" id="near" data-do="near" aria-pressed="${!S.home}">${I.pin}Use my location</button><button type="button" id="fixed" data-do="sethome" aria-pressed="${!!S.home}">Always the same place</button></div></section>` +
    `<section class="card"><h2>Help</h2><button type="button" class="setrow" id="tips" role="switch" aria-checked="${S.set.tips}" data-do="tips"><span>Show tips and ? buttons</span><i class="sw1"></i></button><button type="button" class="btn soft" id="steps" data-do="steps">Show the welcome and tips again</button></section>` +
    `<section class="card"><h2>Password</h2><p class="mut">Changing it signs out your other devices.</p><details><summary class="btn soft">Change password</summary><form class="lform" id="pwform">${u}${L.input('op', 'Current password', 'type="password" autocomplete="current-password" required')}${L.input('np', 'New password, 12 characters or more', 'type="password" autocomplete="new-password" minlength="12" required')}${L.input('np2', 'New password again', 'type="password" autocomplete="new-password" required')}${L.input('pc', 'Code from your authenticator app', L.CODE)}<p class="err" id="pwerr" role="alert" hidden></p><button class="btn" id="pwgo" type="submit">Save new password</button></form></details></section>` +
    `<section class="card"><h2>Authenticator app is on</h2><p class="mut">Signing in needs your password and a code from your authenticator app. It can’t be turned off. Lost your phone? Sign in with one of your recovery codes${me.owner ? '' : ', or ask the app’s admin to reset it'}.</p></section></div>`;
}
function settingsReady() {
  const name = me.name;
  if (me.owner) {
    if (INV.list == null) loadInvites();
    L.handle($('invform'), $('invgo'), $('inverr'), async () => {
      const r = await L.api('invite', { label: $('invlabel').value });
      INV.code = r.code; INV.armed = ''; INV.list = [{ id: r.id, label: r.label, made: r.made, exp: r.exp, used: false }, ...(INV.list || [])];
      redraw(true); $('invcode')?.scrollIntoView({ block: 'nearest' });
    });
  }
  L.handle($('pwform'), $('pwgo'), $('pwerr'), async () => {
    if ($('np').value !== $('np2').value) throw new Error('The two new passwords don’t match.');
    const code = $('pc').value, [key, next] = await Promise.all([L.scramble(name, $('op').value), L.scramble(name, $('np').value)]);
    await L.api('password', { key, next, code }); redraw(true); toast('Password changed');
  });
}
const set = (k, v) => { S.set[k] = v; save(); look(); redraw(true); };
ACT.colour = (d) => set('color', d.v);
ACT.mode = (d) => set('mode', d.v);
ACT.tips = () => set('tips', !S.set.tips);
ACT.steps = () => { S.set.seen = []; set('started', false); location.hash = ''; };
ACT.near = () => { if (!me.where) return toast('Your location wasn’t found. Pick a place instead.'); S.home = null; save(); redraw(true); };
/* save first: twice more if another device changed something meanwhile */
ACT.signout = async () => { try { await push(); await push(); await push(); await L.api('logout', {}); location.href = '/'; } catch (e) { toast(e.message); } };

/* People is the owner's only, and so is its file: it is fetched when first opened, and the server sends it to the owner alone */
let people = null;
const peoplePage = () => (people ? people.peoplePage() : `<section class="card empty"><p class="mut">${glide()}Loading…</p></section>`);
async function peopleReady() {
  if (!me.owner) { location.hash = ''; return; }
  if (!people) { try { people = await import('./people.js'); } catch { return toast('Couldn’t open People. Try again.'); } return redraw(true); }
  people.peopleReady();
}
/* the People card's count, asked again when Settings opens and when the app is come back to */
const waits = () => me.owner && location.hash === '#settings' && L.api('me').then((m) => { if (m.waiting !== me.waiting) { me.waiting = m.waiting ?? 0; $('view').contains(document.activeElement) || redraw(true); } }, () => {});
addEventListener('hashchange', waits); document.addEventListener('visibilitychange', () => document.hidden || waits());
export const PAGES = { people: [peoplePage, 'People', peopleReady], tracked: [trackedPage, 'Tracked prices'], hotels: [hotelsPage, 'Hotels'], anywhere: [anywherePage, 'Anywhere'], points: [pointsPage, 'My points'], cards: [cardsPage, 'Card deals'], settings: [settingsPage, 'Settings', settingsReady] };
export function pageChange(t) {
  const d = t.dataset, done = () => { save(); setTimeout(() => redraw(true), 0); return true; };
  if (hotelChange(t)) return true;
  const w = wallet(d);
  if (d.pts) { w.points[d.pts] = parseNum(t.value); return done(); }
  if (d.miles) { w.miles[d.miles] = parseNum(t.value); return done(); }
  if ('addcard' in d) { if (t.value) w.cards.push(t.value); return done(); }
  if (t.id === 'addmiles' || t.id === 'addmiles2') { if (t.value) { w.miles[t.value] = 0; setTimeout(() => $((d.w ? 'mi2-' : 'mi-') + t.value)?.focus(), 30); } return done(); }
  if (t.id === 'w2name') { S.w2.name = t.value.trim().slice(0, 30); return done(); }
  if (t.id === 'cents') { const c = Math.round(Math.min(5, Math.max(0.5, parseFloat(t.value) || 1.5)) * 10) / 10; S.set.cents = c; t.value = c; toast('Point value saved: ' + c + '¢'); return done(); }
  return false;
}
