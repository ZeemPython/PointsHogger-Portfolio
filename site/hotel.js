/* One opened hotel, saying what an opened flight says. Nothing is searched until a button says so. */
import { D, P, esc, num, short, ago, ACT, info, plural, today, addDays, shortDate, and, fresh, I, glide, day, medDate, money, monthName } from './lib.js';
import { S, save, readCalls } from './store.js';
import { redraw, more } from './search.js';
import { slice, priceBar, hotelHeart } from './shapes.js';
import { shot } from './photos.js';
import { tierOf, LEVELS, reviewLink, googleHotels, milesFrom, milesText, nightLevels, nightPlace, whole } from './stays.js';
const L = window.PointsHoggerLogin;
export const PROG = { hyatt: 'World of Hyatt', hilton: 'Hilton Honors', ihg: 'IHG Rewards', marriott: 'Marriott Bonvoy', choice: 'Choice Privileges', wyndham: 'Wyndham Rewards', iprefer: 'I Prefer' };
export const CHAIN = { hyatt: 'Hyatt', hilton: 'Hilton', ihg: 'IHG', marriott: 'Marriott', choice: 'Choice', wyndham: 'Wyndham', iprefer: 'I Prefer' };
export const cash = (h) => (h.cash > 0 ? (h.cur === 'USD' || !h.cur ? '$' : h.cur + ' ') + num(Math.round(h.cash / 100)) : '');
export const likes = () => S.set.hlikes;
export const stayKey = (x) => x.id + '_' + x.date + '_' + x.nights;


export function payRows(h, i, pre = 'pay') {
  const { ways, no } = P.hotelWays(h.source, h.pts, S), f = P.fact('hotel'), best = ways.find((w) => w.ok), name = (id) => D.BANK[id].name;
  if (!ways.length && !no.length) return null;
  const use = ways.filter((w) => !w.why), head = best ? `${name(best.bank)}, send ${num(best.send)}` : use.some((w) => w.ok === false) ? 'not enough points yet' : use.length ? 'rates from your banks' : ways.length ? 'add a card to send points' : 'none of your banks can';
  const row = (w) => `<div class="prow"><div><b>${esc(name(w.bank) + (w.card ? ' ' + w.card : ''))}</b><small class="mut">${w.why ? 'Needs ' + esc(D.BANK[w.bank].need) : num(Math.round(w.r * 1000)) + ' hotel points per 1,000 sent'}${w.bonus && !w.why ? ` · counts ${Math.round(w.bonus.extra * 100)}% extra, until ${esc(shortDate(w.bonus.until))}` : ''}</small></div><div class="r">${w.send ? `<b>Send ${num(w.send)}</b>` : ''}<small class="mut">${w.ok ? 'You have ' + num(w.have) : w.ok === false ? num(w.short) + ' short' : ''}</small></div></div>`;
  const cant = no.length ? `Can’t pay this stay: ${and(no.map(name))}. They don’t send to ${PROG[h.source] || h.source}.` : '';
  const about = info(`rates-${pre}-${i}`, 'About these rates', [...new Set(ways.map((w) => w.note).filter(Boolean)), ways.length ? cant : '', 'Hotel rates come from blogs, not the banks.', `${f.n} checked ${shortDate(f.on)}.`]);
  const body = `<div class="pways">${ways.map(row).join('')}</div>` + (ways.length ? '' : `<p class="mut small">${esc(cant)}</p>`) + `<p class="mut small">Not confirmed: check your bank’s app first. Sent points can’t come back. ${about}</p>${f.stale ? fresh(['hotel']) : ''}`;
  return { head: head + (f.stale ? ' (rates may be old)' : ''), body, ways, best };
}

export function sendLine(h) {
  const { ways } = P.hotelWays(h.source, h.pts, S), best = ways.find((w) => w.ok);
  if (best) return `<span class="rg">${slice({ sends: [{ bank: best.bank, pts: best.send, left: best.have - best.send }] })}<span class="pay ok">${esc(D.BANK[best.bank].name)}: send ${num(best.send)}</span></span>`;
  const near = ways.filter((w) => !w.why && w.ok === false).sort((a, b) => a.short - b.short)[0];
  return near ? `<span class="pay short">${num(near.short)} ${esc(D.BANK[near.bank].name)} points short</span>` : '';
}

function todo(h, p) {
  const best = p?.best;
  if (!best) {
    const near = p?.ways.filter((w) => !w.why && w.ok === false).sort((a, b) => a.short - b.short)[0];
    return `<div class="do no"><b>${near ? `You’re ${num(near.short)} ${esc(D.BANK[near.bank].name)} points short.` : p?.ways.length ? 'Add your cards on My points to see what to send.' : `Pay with ${esc(PROG[h.source] || h.source)} points or cash: none of your banks can send there.`}</b></div>`;
  }
  const bank = D.BANK[best.bank], cards = bank.cards.filter((c) => S.cards.includes(c.id)).map((c) => c.n);
  return `<div class="do">${slice({ sends: [{ bank: best.bank, pts: best.send, left: best.have - best.send }] })}<span><b>Send ${num(best.send)} ${esc(bank.name)} points to ${esc(CHAIN[h.source] || h.source)}.</b><span>${cards.length ? esc(and(cards)) + ' · ' : ''}${num(best.have - best.send)} left after. Points you send can’t come back.</span><small>Rate not confirmed: check your bank’s app first.</small></span></div>`;
}

/* nights and rooms, kept while the app is open */
const CAL = new Map(), ROOMS = new Map(), V = { id: '', pick: '', busy: '', err: '' };
export const calWindow = (h) => { const a = addDays(h.date, -7), start = a > today() ? a : today(); return { start, end: addDays(start, 27) }; };
const calKey = (h) => h.id + calWindow(h).start + '_' + h.nights;
let now = null; /* the opened hotel, with the length of its stay */
let shown = null; /* the same stay at the check-in day picked on the calendar: what the price panel shows, and what Save keeps */
export function opening(h) { if (V.id !== h.id) Object.assign(V, { id: h.id, pick: '', busy: '', err: '' }); }
const picked = (h) => V.pick || h.date;
const nightOf = (h) => CAL.get(calKey(h))?.find((x) => x.date === picked(h));
/* a day picked on the calendar changes the price panel to that day's stay: points for all the nights, the nights' average, cash. The deal level was worked out for the searched day only */
const shownStay = (h) => { const x = nightOf(h); return !x?.pts || x.date === h.date ? h : { ...h, date: x.date, pts: whole(x.pts, h.nights), night: x.pts, cash: x.cash > 0 ? x.cash * h.nights : 0, cur: x.cur || h.cur, level: -1, moved: true }; };

async function load(h) {
  if (CAL.has(calKey(h))) return CAL.get(calKey(h));
  const r = await L.api('hotel?' + new URLSearchParams({ id: h.id, ...calWindow(h), nights: h.nights })).finally(readCalls);
  CAL.set(calKey(h), r.nights); return r.nights;
}
async function run(what, fn) {
  if (V.busy || !now) return;
  const h = now; V.busy = what; V.err = ''; redraw(true);
  try { await fn(h); } catch (e) { if (V.id === h.id) V.err = e.message; }
  if (V.id === h.id) V.busy = '';
  redraw(true);
}
ACT.hnights = () => run('nights', load);
ACT.hrooms = () => run('rooms', async (h) => {
  const nights = await load(h), row = nights.find((x) => x.date === picked(h) && x.id) || nights.find((x) => x.id);
  if (!row) throw new Error('No award nights are listed, so there are no room types to show.');
  const r = await L.api('rooms?' + new URLSearchParams({ id: row.id })).finally(readCalls);
  ROOMS.set(h.id, { date: row.date, list: r.rooms, link: r.link, label: r.label });
});
ACT.hnight = (d) => { V.pick = d.k; redraw(true); };

/* the flight calendar's colours */
function calendar(h) {
  const nights = CAL.get(calKey(h)), head = '<h2>Cheapest nights to check in</h2>';
  if (!nights) {
    return head + `<p class="mut">The four weeks around your date, for a ${plural(h.nights, 'night')} stay, with where to book.</p>` +
      (V.busy ? `<p class="mut" role="status">${glide()}Looking…</p>` : '<button type="button" class="btn soft" id="hcal" data-do="hnights">Show check-in days (1 search)</button>');
  }
  if (!nights.some((x) => x.pts)) return head + '<p class="mut">rooms.aero lists no award nights around these dates. Check the hotel’s own site.</p>';
  const { start, end } = calWindow(h), lv = nightLevels(nights), by = Object.fromEntries(nights.map((x) => [x.date, x])), sel = picked(h);
  let c = '<span></span>'.repeat(new Date(start + 'T12:00:00').getDay());
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const n = +d.slice(8), label = n === 1 ? '1 ' + day(d, { month: 'short' }) : n, name = day(d, { month: 'long', day: 'numeric', year: 'numeric' }), x = by[d];
    c += x?.pts ? `<button type="button" class="day ${lv[d]}" id="n-${d}" data-do="hnight" data-k="${d}" aria-pressed="${d === sel}" aria-label="${name}, ${num(x.pts)} points a night"><span>${label}</span><b>${short(x.pts)}</b></button>`
      : `<button type="button" class="day" disabled aria-label="${name}, no award night listed"><span>${label}</span></button>`;
  }
  const one = by[sel], sum = one?.pts ? whole(one.pts, h.nights) : 0, at = one?.pts ? nightPlace(nights, one.pts) : null;
  return head + '<p class="mut small">Points a night, standard room. Green cheap, grey usual, amber high.</p>' +
    `<div class="calcard"><p class="calwhen"><b>${esc([...new Set([start, end].map((d) => monthName(d.slice(0, 7))))].join(' to '))}</b></p><div class="wk">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((x) => `<span>${x}</span>`).join('')}</div><div class="days">${c}</div></div>` +
    (at ? priceBar(at.at, at.word + ' for this hotel') : '') +
    `<p class="small" id="hsum" role="status">${sum ? `Checking in ${esc(medDate(sel))}: ${num(sum)} points for ${plural(h.nights, 'night')}.` : `No ${h.nights}-night stay is listed from ${esc(medDate(sel))}.`}</p>` +
    (sel !== h.date ? `<button type="button" class="btn soft" id="huse" data-do="hdates" data-k="${sel}">Search these dates (1 search)</button>` : '');
}

function book(h, v = h) {
  const had = CAL.has(calKey(h)), x = nightOf(h), got = ROOMS.get(h.id), kept = got && got.date === x?.date ? got : null, link = kept?.link, label = kept?.label;
  const btn = !had ? `<button type="button" class="btn" id="hbook" data-do="hnights"${V.busy ? ' disabled' : ''}>Where to book (1 search)</button>`
    : link ? `<a class="btn" id="hbook" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Where to book</a>`
    : x?.id && !kept ? `<button type="button" class="btn" id="hbook" data-do="hrooms"${V.busy ? ' disabled' : ''}>Get the booking link (1 search)</button>` : '';
  const said = !had ? '' : link ? `Opens ${label || 'the hotel’s site'} for ${medDate(x.date)}. Check the dates, room and price there.` : kept ? 'No booking link came for this day. Search the hotel’s own site.' : x?.id ? '' : 'No booking link came for this day. Search the hotel’s own site.';
  const s = S.stays.find((y) => stayKey(y) === stayKey(v));
  return `<div class="hbtns">${btn}<button type="button" class="btn soft" id="hsave" data-do="hkeep" data-v="saved" aria-pressed="${!!s?.saved}">${s?.saved ? I.check + 'Saved' : 'Save'}</button><button type="button" class="btn soft" id="htrack" data-do="hkeep" data-v="track" aria-pressed="${!!s?.track}">${s?.track ? I.check + 'Tracking' : 'Track price'}</button></div>` +
    (said ? `<p class="mut small" id="hbooksaid">${esc(said)}</p>` : '');
}
const KEPT = ['id', 'source', 'name', 'brand', 'cat', 'city', 'state', 'country', 'addr', 'lat', 'lng', 'img', 'date', 'nights', 'pts', 'cash', 'cur'];
ACT.hkeep = (d) => {
  const h = shown || now; if (!h) return;
  let s = S.stays.find((y) => stayKey(y) === stayKey(h));
  if (!s) {
    s = Object.assign(Object.fromEntries(KEPT.map((k) => [k, h[k]])), { at: Date.now(), loc: h.loc });
    S.stays = [s, ...S.stays].slice(0, 30);
  }
  s[d.v] = !s[d.v];
  if (!s.saved && !s.track) S.stays = S.stays.filter((y) => y !== s);
  save(); redraw(true);
};
ACT.hlike = (d) => { S.set.hlikes = likes().includes(d.id) ? likes().filter((x) => x !== d.id) : [d.id, ...likes()].slice(0, 100); save(); redraw(true); };

function roomTypes(h) {
  const got = ROOMS.get(h.id), n = plural(h.nights, 'night');
  const free = `<p class="mut small">${h.suite ? `Suites from ${num(h.suite)} points for ${n}, standard rooms from ${num(h.pts)}, in this search.` : 'This search listed no suite on points.'}</p>`;
  if (V.busy === 'rooms') return free + `<p class="mut" role="status">${glide()}Looking…</p>`;
  if (!got) return free + '<button type="button" class="btn soft" id="hrooms" data-do="hrooms">Show room names (up to 2 searches)</button>';
  if (!got.list.length) return free + '<p class="mut small">rooms.aero lists no room names for this hotel.</p>';
  return free + `<ul class="roomz">${got.list.map((r) => `<li><span><b>${esc(r.name)}</b><small class="mut">${[r.suite ? 'Suite' : 'Standard', r.acc ? 'Accessible' : ''].filter(Boolean).join(' · ')}</small></span><span class="r"><b>${num(r.pts)}</b><small class="mut">a night</small></span></li>`).join('')}</ul><p class="mut small">Rooms for ${esc(medDate(got.date))}. Not confirmed.</p>`;
}
function versus(h) {
  if (!(h.cash > 0)) return '<p class="mut small">No cash price came with this stay, so there is nothing to compare.</p>';
  const usd = h.cur === 'USD' || !h.cur, c = usd ? h.cash / h.pts : 0, mine = P.worth(S);
  return `<p>Cash price about <b>${esc(cash(h))}</b> for ${plural(h.nights, 'night')}, or <b>${num(h.pts)} points</b>.</p>` +
    (usd ? `<p class="mut small">That is ${c.toFixed(1)}¢ a point, against your ${mine}¢. ${c >= mine ? 'Points are the better deal here.' : `Paying ${money(Math.round(h.cash / 100))} is the better deal.`} Not confirmed.</p>` : '<p class="mut small">The cash price isn’t in dollars, so it isn’t compared with your point value.</p>');
}

export function opened(h, spot) {
  now = h; opening(h); const v = shown = shownStay(h);
  const t = tierOf(h), mi = milesFrom(h, spot), p = payRows(v, 0), got = ROOMS.get(h.id), pics = (got?.list || []).filter((r) => r.img).slice(0, 3);
  const prog = PROG[h.source] || h.source, cat = h.cat && ['hyatt', 'choice'].includes(h.source) ? `Category ${h.cat}.` : '';
  const about = info('about-open', 'About this stay', [t.by ? `${t.label} is our guess from the ${t.by}.` : '', cat, v.moved ? 'The deal level is for the day you searched.' : h.level < 0 ? 'No cash price to compare, so no deal level.' : `The deal level compares ${h.cpp.toFixed(1)}¢ a point with ${h.vs ? 'other ' + prog : 'all'} stays in this search.`, mi == null ? '' : 'Distance is in a straight line, not by road.']);
  const facts = [h.addr || [h.city, h.state].filter(Boolean).join(', '), mi == null ? '' : milesText(mi) + (spot.centre ? ' from the centre' : ' from your spot'), prog, t.label + (t.by ? ' (our guess)' : '')].filter(Boolean).join(' · ');
  const link = (id, to, words) => `<a id="${id}" href="${esc(to)}" target="_blank" rel="noopener noreferrer">${words}</a>`;
  const who = `<section class="card hwho"><span class="hbig ph">${shot(h.img)}</span>${pics.length ? `<div class="hthumbs">${pics.map((r) => `<span class="ph">${shot(r.img, r.name)}</span>`).join('')}</div>` : ''}` +
    `<div class="hhead"><h2 id="hname" tabindex="-1">${esc(h.name)}</h2>${hotelHeart(h, likes().includes(h.id))}</div><p class="mut">${esc(facts)} ${about}</p>` +
    `<p class="stale sm"><b>Not live</b><span>${h.seen && Date.parse(h.seen) ? 'Checked ' + ago(Date.parse(h.seen)) + '. ' : ''}Not confirmed: check the hotel’s site before sending points.</span></p>` +
    `<p class="hlinks">${link('rv-0', reviewLink(h), 'Reviews on Google Maps')}${link('hgh', googleHotels(h), 'Compare on Google Hotels')}</p></section>`;
  const cal = `<section class="card hcal">${calendar(h)}${V.err ? `<p class="bad" role="status">${esc(V.err)}</p>` : ''}</section>`;
  const old = P.fact('hotel').stale;
  const pays = `<section class="card hpay"><div class="hhead"><p class="big"><b>${num(v.pts)}</b> total points</p>${v.level >= 0 ? `<span class="lvl l${v.level}">${LEVELS[v.level]}</span>` : ''}</div>` +
    `<p class="mut">${[plural(v.nights, 'night') + ' from ' + shortDate(v.date), v.nights > 1 && v.night ? num(v.night) + ' a night' : '', v.cash > 0 ? 'cash about ' + cash(v) : 'no cash price'].filter(Boolean).map(esc).join(' · ')}</p>` +
    todo(v, p) + (old ? fresh(['hotel']) : '') + book(h, v) + more('h-rooms', 'Room types', roomTypes(h)) + (p ? more('h-pay', 'Other ways to pay' + (old ? ' (rates may be old)' : ''), p.body) : '') + more('h-cash', 'Compare with cash', versus(v)) + '</section>';
  return `<div class="hopen"><button type="button" class="btn plain" id="hback" data-do="hback">${I.left}All stays</button><div class="hgrid">${who}${pays}${cal}</div></div>`;
}
