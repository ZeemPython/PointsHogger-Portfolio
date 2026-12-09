/* Cheap flights from home, to the places the owner goes. Prices stay saved until you press Update, so opening the app costs nothing. */
import { D, esc, num, plural, and, uniq, today, addDays, gap, medDate, monthName, ago, isOld, checked, notLive, HIDES, I, $, phone, plainDate, openPop, popIs, opts, seg, placesName, codes, cityOf, apLine, ACT, toast, tip } from './lib.js';
import { S, me, save, home, many, plan, canPay, price, empty, bestOf, byCity, cities, unsure, levels } from './store.js';
import { taxWords } from './flights.js';
import { cheapWindow, cheapMonths, tooOld, keepPrices, topPicks, placeOrder } from './rules.js';
import { U, redraw, openTrip, pay, setFrom, coach, learnt, placeSorter } from './search.js';
import { pickPlaces } from './pickers.js';
import { heart, dealBar } from './shapes.js';
import { flag } from './flags.js';
import { cityPic, credits } from './photos.js';
import { canDo } from './pages.js';
import { tourButton } from './tour.js';

const V = { area: 'all', view: 'list', more: {}, none: {}, when: '90', cabin: 'economy', n: 1, mine: false, busy: '', part: 0 };
const SHORT = { us: 'United States', ca: 'Canada', eu: 'Europe', me: 'Saudi + Gulf', in: 'India', my: 'Malaysia', oz: 'Australia + NZ', zm: 'Zambia' };
const AREAS = Object.keys(SHORT);
const PEOPLE = [1, 2, 3, 4, 5, 6];

/* When, cabin and travelers are remembered in your account, so the saved prices you looked at come back.
   Cabin and travelers are picked in the search box at the top: there is one place for each. */
function recall() {
  const c = S.set.cheap || {};
  V.when = ['90', '180', ...cheapMonths()].includes(c.when) ? c.when : '90';
  V.cabin = D.CABIN[c.cabin] ? c.cabin : 'economy';
  V.n = PEOPLE.includes(c.n) ? c.n : 1;
}
const key = () => [codes(home() || []).join(), V.when, V.cabin, V.n].join('|');
const saved = () => S.deals[key()];
const placesIn = (z) => { const h = cities(home() || []); return uniq(D.AIRPORTS.filter((a) => a.area === z && a.deal).map((a) => a.city)).filter((c) => !h.includes(c)); };
const standard = () => AREAS.flatMap(placesIn);
/* the cities you picked as places you like, apart from where you leave from */
const likes = () => { const h = cities(home() || []); return cities(S.favs).filter((c) => !h.includes(c)); };
const airportsOf = (l) => codes(S.favs).filter((x) => l.includes(cityOf(x)));
/* each place shows the prices of whichever asked about it last: “Update prices” or “Update just my places” */
const asksAbout = (g, c) => (g.cities ? g.cities.includes(c) : standard().includes(c));
const latest = (c) => [saved(), S.favDeals[key()]].filter((g) => g && asksAbout(g, c)).sort((a, b) => b.at - a.at)[0];
const pricesOf = (c) => latest(c)?.list[c];
/* the three kinds of search you looked at last are kept */
const keptWith = (had, k, v) => Object.fromEntries([[k, v], ...Object.entries(had).filter(([x]) => x !== k)].slice(0, 3));

/* asks about some places and keeps the cheapest day for each program, so the app can still choose when your points change.
   h: the hour seats.aero last looked, kept short because many of these are saved */
async function ask(q, found) {
  const got = await many(q, 3); if (got.saved) found.at = Math.min(found.at, got.saved);
  for (const [c, l] of byCity(got)) found[c] = keepPrices(l).map(({ id, cab, at, approx, ...o }) => ({ ...o, ...(approx && { approx }), ...(at && { h: Math.floor(at / 36e5) }) }));
}
/* runs the searches one after another, showing how far along they are, then saves what came back */
async function fetchPrices(jobs, store) {
  /* at: the oldest reused answer's search, or now */
  const [d1, d2] = cheapWindow(V.when), k = key(), found = { at: Date.now() }, from = home(), { cabin, n } = V;
  try {
    for (const [i, [name, to]] of jobs.entries()) { V.busy = name; V.part = i / jobs.length; redraw(true); await ask({ from, to, d1, d2, cabin, n }, found); }
    const { at, ...list } = found; S[store] = keptWith(S[store], k, { at, d1, d2, cities: jobs.flatMap((j) => j[2]), list });
    save(); U.fresh = true;
  } catch (e) { toast(e.message); }
  V.busy = ''; redraw(true);
}
const extras = () => likes().filter((c) => !standard().includes(c));
ACT.deals = () => {
  if (V.busy || !home()) return;
  /* the first visit ends here: the page turns into the prices */
  if (!S.set.started) { S.set.started = true; redraw(); }
  const jobs = [['us'], ['ca'], ['eu'], ['me', 'in', 'my', 'oz', 'zm']].map((g) => { const ok = g.flatMap(placesIn); return [g.length > 1 ? 'places further away' : SHORT[g[0]], D.AIRPORTS.filter((a) => g.includes(a.area) && a.deal && ok.includes(a.city)).map((a) => a.c), ok]; });
  /* places you like that aren't among the usual ones are asked about too */
  const more = extras(); if (more.length) jobs.push(['your places', airportsOf(more), more]);
  return fetchPrices(jobs, 'deals');
};
ACT.favup = () => { const l = likes(); if (V.busy || !l.length) return; return fetchPrices([['your places', airportsOf(l), l]], 'favDeals'); };
ACT.favs = (d, b) => pickPlaces(b, { label: 'Places you like to go', picked: S.favs, many: true, add: true, set: (l) => {
  if (codes(l).length > 80) return toast('That’s too many places. Pick fewer areas.');
  S.favs = l; save(); U.fresh = true; redraw(true);
} });

const seenAt = (o) => (o.h ? o.h * 36e5 : 0);
const asFlight = (o) =>({ date: o.date, o: o.o, d: o.d, airline: o.air, cash: null, seats: o.seats, opts: [{ ...o, cur: 'USD' }] });
const current = (list) => (list || []).filter((o) => o.date >= today());
const old = (o) => me.live && tooOld(seenAt(o), S.set.hide);
const dealPlan = (list) => bestOf(current(list).filter((o) => !old(o)).map((o) => ({ ...plan(asFlight(o), V.n), x: o })));
/* where each place's prices have sat before, for the price bar. Asked once; nothing is drawn until a route has enough of them */
let HIST = {}, ASKED = [];
function history() {
  ASKED = uniq([...standard(), ...likes()]).slice(0, 120);
  HIST = me.live && home() ? levels(codes(home()).slice(0, 10), V.cabin, ASKED.map((c) => D.CITY[c].list.slice(0, 10).map((a) => a.c)), () => redraw(true)) : {};
}
const bar = (c, p) => dealBar(HIST[ASKED.indexOf(c)], p.x.miles);
function tile(c, p, i) {
  return `<div class="tw"><button type="button" class="tile" data-do="place" data-c="${esc(c)}" data-day="${p.x.date}" style="--i:${i}">${cityPic(c)}<span class="row name">${flag(c)}<b>${esc(c)}</b></span><span class="row"><span><strong>${num(price(p))}</strong> <small>${taxLine(p.x)}</small></span>${pay(p) || `<span class="pay">${esc(D.PSHORT[p.x.pid])} miles</span>`}</span><span class="row"><small>${medDate(p.x.date)} · ${p.x.stop ? 'With a stop' : 'Nonstop'}</small>${apLine(p.x)}</span>${bar(c, p)}${me.live && isOld(seenAt(p.x)) ? checked(seenAt(p.x)) : ''}</button>${heart(c, likes().includes(c))}</div>`;
}

const shortTax = (x) => (x.taxes == null ? 'taxes not confirmed' : '+ ' + esc(taxWords(x)));
/* on a phone a place is a short row, in your top 5 and in the areas alike (the owner, Dec 5: the page was too long) */
function said(c, p) {
  const at = seenAt(p.x);
  return `<span class="said"><span class="ln"><b class="place">${flag(c)}${esc(c)}</b><span class="cost"><b>${num(price(p))}</b> <small>${shortTax(p.x)}</small></span></span><span class="when"><small>${plainDate(p.x.date)},</small><small>${p.x.stop ? 'with a stop' : 'nonstop'},</small>${apLine(p.x)}</span><span class="ln">${me.live && isOld(at) ? checked(at) : '<span></span>'}${pay(p, true) || `<span class="pay">${esc(D.PSHORT[p.x.pid])} miles</span>`}</span>${bar(c, p)}</span>`;
}
const shortRow = ([c, p]) => `<li class="tw"><button type="button" class="prow pic" data-do="place" data-c="${esc(c)}" data-day="${p.x.date}">${cityPic(c)}${said(c, p)}</button>${heart(c, likes().includes(c))}</li>`;
const taxLine = (x) => (x.taxes == null ? 'taxes not confirmed' : '+ ' + esc(taxWords(x)) + ' taxes');
const names = (l) => esc(l.length > 6 ? l.slice(0, 6).join(', ') + ' and ' + (l.length - 6) + ' more' : and(l));
/* one line of a row: what it is on the left, what it costs on the right */
const line = (a, b) => `<span class="ln">${a}<span>${b}</span></span>`;
/* “Your top 5”: the best saved prices among the places you like. Looking at it costs nothing */
function topFive() {
  const l = likes(), found = l.map((c) => [c, dealPlan(pricesOf(c))]);
  return { l, found, best: topPicks(found.filter(([, p]) => p).map(([c, p]) => ({ c, p, covered: canPay(p), unsure: unsure(p), points: price(p) }))) };
}
function top5() {
  if (!home()) return '';
  const { l, found, best } = topFive(), small = phone(), edit = (words) => `<button type="button" class="btn ${small && l.length ? 'plain' : 'soft'}" id="favs" data-do="favs" aria-haspopup="dialog">${words}</button>`;
  /* with no places picked yet this is one button, not a card of its own */
  if (!l.length) return edit('Pick places for your top 5');
  const mine = S.favDeals[key()], updated = mine ? 'Your places updated ' + ago(mine.at) + '.' : '';
  const unasked = l.filter((c) => !latest(c)), nothing = found.filter(([c, p]) => !p && latest(c)).map(([c]) => c);
  return `<section class="top5"><div class="row"><h2>Your top 5 ${tip('top5')}</h2>${edit('Edit places')}</div>` +
    (small ? (updated ? `<p class="mut small">${updated}</p>` : '') : `<p class="mut small">From ${l.length === 1 ? 'the place you picked' : 'your ' + l.length + ' places'}. ${updated}</p>`) +
    (best.length ? `<ol class="ranks${small ? ' card' : ' wide'}">${best.map(({ c, p, points }, i) => `<li><button type="button" class="rank" id="top-${i}" data-do="place" data-c="${esc(c)}" data-day="${p.x.date}"><i>${i + 1}</i>${small ? said(c, p) : `${cityPic(c)}<span class="said">${line(`<b class="place">${flag(c)}${esc(c)}</b>`, `<b>${num(points)}</b>`)}${apLine(p.x)}${line(`<small>${medDate(p.x.date)}</small>`, `<small>${taxLine(p.x)}</small>`)}${line(`<small>${p.x.stop ? 'With a stop' : 'Nonstop'}</small>`, pay(p) || `<span class="pay">${esc(D.PSHORT[p.x.pid])} miles</span>`)}${me.live && isOld(seenAt(p.x)) ? checked(seenAt(p.x)) : ''}${bar(c, p)}</span>`}</button></li>`).join('')}</ol>` : '') +
    (unasked.length ? `<p class="mut small">Not looked up yet: ${names(unasked)}.</p>` : '') + (nothing.length ? `<p class="mut small">Nothing to show for ${names(nothing)}.</p>` : '') +
    `<button type="button" class="btn plain" id="favup" data-do="favup"${V.busy ? ' disabled' : ''}>${I.refresh}Update just my places${me.live ? ' (up to 3 searches)' : ''}</button></section>`;
}

/* what getting the cheap flights costs */
const cost = () => `${extras().length ? 'about 8' : 'about 7'} of your ${me.calls.left == null && !me.calls.used ? num(Math.min(1000, me.calls.max)) + ' daily' : num(canDo()) + ' remaining'} searches`;
/* the first visit: where to go, in the order points are got and spent. Nothing here searches without a press */
function welcome() {
  const h = home(), from = h && esc(placesName(h)), to = h && cities(h).includes('London') ? 'New York' : 'London';
  const goal = ([a, words, why]) => `<li>${a[0] === '#' ? `<a class="btn soft" href="${a}">${words}</a>` : `<button type="button" class="btn soft" id="${a}" data-do="${a === 'getd' ? 'deals' : 'find'}">${words}</button>`}<small>${why}</small></li>`;
  return `<section class="card start"><div><h2>What do you want to do?</h2><ul>${[['#cards', 'Find a card deal', 'Sign-up and transfer bonuses on now.'], ['#points', 'Add my cards and points', 'So the app knows what you can pay for.'], ['go-find', 'Find a flight', 'Pick a place and see each day’s price in points.'], ['#hotels', 'Find a hotel on points', 'Stays you can pay for with hotel points.'], ...(h ? [['getd', 'See cheap flights from ' + from, 'Uses ' + cost() + '.']] : [])].map(goal).join('')}</ul>` +
    `<p class="mut pair">${h ? `Flying from ${from}${S.home ? '' : ', guessed from your location'}.` : 'Where do you fly from?'}<button type="button" class="btn ${h ? 'plain' : 'soft'}" id="st-sethome" data-do="sethome">${h ? 'Change' : 'Pick an airport'}</button></p></div>` +
    `<div><h3>How it works</h3><ol class="steps"><li>Search a trip.</li><li>See each day’s price in points.</li><li>Open a flight to see which card pays for it.</li></ol>` +
    (h ? `<button type="button" class="btn soft" id="ex" data-do="place" data-c="${to}">Show me an example: ${from} to ${to}${me.live ? ' (up to 2 searches)' : ''}</button><small>Prices are not confirmed.</small>` : '') +
    `<button type="button" class="btn plain" id="hidestart" data-do="started">Hide this</button></div></section>`;
}
ACT.started = () => { S.set.started = true; save(); redraw(); };
/* opens the search box with the list of places to go */
ACT.find = () => { U.edit || ACT.edit(); scrollTo(0, 0); $('fto').click(); };
ACT.sethome = (d, b) => pickPlaces(b, { label: 'Where do you fly from?', picked: home() || [], set: (l) => { if (!l.length) return; S.home = l; setFrom(l); save(); U.fresh = true; redraw(); } });

/* the heart: the same list as “Pick places”. Taking one place out of a whole area leaves the area's other places in */
ACT.heart = (d) => {
  const c = d.c;
  if (likes().includes(c)) S.favs = S.favs.flatMap((t) => { const l = cities([t]); return l.includes(c) ? l.filter((x) => x !== c).map(D.cityToken) : [t]; });
  else if (codes([...S.favs, D.cityToken(c)]).length > 80) return toast('That’s too many places. Take a heart off first.');
  else S.favs = [...S.favs, D.cityToken(c)];
  save(); redraw(true);
};

/* places with nothing to show share one button per area, which opens their names. A card each said nothing, many times over */
function without(z, l) {
  if (!l.length) return '';
  const hid = l.filter(([c]) => current(pricesOf(c)).some(old)).map(([c]) => c), bare = l.length - hid.length, open = !!V.none[z];
  const said = [bare && plural(bare, 'place') + ' with no single ticket', hid.length && plural(hid.length, 'place') + ' with only old prices, hidden'].filter(Boolean).join(', ');
  return `<button type="button" class="btn plain nothing" id="none-${z}" data-do="none" data-v="${z}" aria-expanded="${open}">${said}</button>` +
    (open ? `<p class="mut small">Open one to see other ways there.</p><div class="chips nochips">${l.map(([c]) => `<button type="button" class="chip" data-do="place" data-c="${esc(c)}">${esc(c)}${hid.includes(c) ? ' (old)' : ''}</button>`).join('')}</div>` : '');
}

/* every place that fits the buttons pressed, in the order picked, area by area */
function shown() {
  const liked = likes(), order = placeOrder(S.set.psort), as = ([c, p]) => ({ c, v: p ? price(p) : 1e9, date: p ? p.x.date : '9999', tax: p ? p.x.taxes : null });
  return AREAS.filter((z) => V.area === 'all' || V.area === z).map((z) => [z, placesIn(z).map((c) => [c, dealPlan(pricesOf(c))]).filter(([, p]) => !V.mine || (p && canPay(p))).sort((a, b) => liked.includes(b[0]) - liked.includes(a[0]) || order(as(a), as(b)))]).filter((a) => a[1].length);
}
const whenSelect = () => `<select class="inp" id="dwhen" aria-label="When you leave">${opts([['90', 'Leaving: next 3 months'], ['180', 'Leaving: next 6 months'], ...cheapMonths().map((m) => [m, monthName(m)])], V.when)}</select>`;
const hideSelect = () => (saved() && me.live ? `<select class="inp" id="dhide" aria-label="How recently the price was checked">${opts(HIDES.map(([d]) => [d, d ? `Checked: past ${d} days` : 'Checked: any time']), S.set.hide)}</select>` : '');
const areaChoices = () => [['all', 'All places'], ...AREAS.map((z) => [z, SHORT[z]])];
const mineChip = () => `<button type="button" class="chip" id="dmine" data-do="dmine" aria-pressed="${V.mine}">Fits my points</button>`;
/* a phone keeps the two lists behind one button */
const filterBox = () => `<h3>Filters</h3>${whenSelect()}${hideSelect()}${saved() && V.view !== 'map' ? placeSorter() : ''}<p class="mut small note">“Fits my points” shows only flights your cards and miles can pay for right now.</p><div class="row foot"><button type="button" class="btn" data-do="fdone">Done</button></div>`;
ACT.dfilt = (d, b) => openPop(b, filterBox(), { cls: 'dbox', label: 'Filters' });
function shortTools(got) {
  const n = (V.when !== '90' ? 1 : 0) + (me.live && S.set.hide ? 1 : 0), to = V.view === 'map' ? 'list' : 'map';
  return `<div class="tools short"><button type="button" class="chip" id="dfilt" data-do="dfilt" aria-haspopup="dialog" aria-pressed="${n > 0}">${I.filter}Filters${n ? ' (' + n + ')' : ''}</button>` +
    (got ? `${mineChip()}<button type="button" class="chip" id="dview-${to}" data-do="dview" data-v="${to}">${to === 'map' ? I.map + 'Map' : I.list + 'List'}</button>` : '') + '</div>';
}
export const dealsState = () => V;
/* the best saved flight prices, for Trip ideas. Looking costs nothing: only prices already on this page are used */
export function tripPicks() {
  if (!home()) return [];
  const ps = uniq([...likes(), ...standard()]).map((c) => [c, dealPlan(pricesOf(c))]).filter(([, p]) => p);
  return topPicks(ps.map(([c, p]) => ({ c, p, covered: canPay(p), unsure: unsure(p), points: price(p) })), 4)
    .map(({ c, p }) => ({ city: c, date: p.x.date, miles: p.x.miles, taxes: p.x.taxes, pid: p.x.pid, from: p.x.o, to: p.x.d, n: V.n }));
}
export function dealsPage() {
  if (!S.set.started) return welcome();
  if (!V.busy) recall();
  const h = home(), got = saved(), small = phone();
  const leaving = V.when === '90' ? 'in the next 3 months' : V.when === '180' ? 'in the next 6 months' : 'in ' + monthName(V.when);
  const about = (small ? 'Leaving ' + leaving : 'One way, per person, in points') + (got ? '. You got these ' + ago(got.at) + '.' : '.');
  let live = '';
  if (got && me.live) {
    const all = current(uniq([...standard(), ...likes()]).flatMap((c) => pricesOf(c) || []));
    live = notLive({ days: S.set.hide, hidden: all.filter(old).length });
  }
  if (got) history();
  /* a computer shows one row of controls: the areas are a list there, and buttons on a phone */
  const pick = !small && !likes().length ? top5() : '';
  let out = `<section class="head cheap"><div><h1>Cheap flights from ${h ? `<button type="button" class="link" id="hm" data-do="sethome" aria-label="${esc(placesName(h))}, change">${esc(placesName(h))}</button>` : 'home'} ${tip('deals')}</h1><p class="mut" role="status">${V.busy ? 'Checking ' + esc(V.busy) + '…' : about + (h && me.live ? ' <a id="anyw" href="#anywhere">Nonstop anywhere</a>' : '')}</p>${small ? '' : live}</div>` +
    tourButton('flights', small) + (got ? `<button type="button" class="btn soft" id="upd" data-do="deals" aria-label="Update prices"${V.busy ? ' disabled' : ''}>${I.refresh}${small ? 'Update' : 'Update prices'}</button>` : '') + '</section>' +
    (V.busy ? `<div class="prog"><i style="width:${Math.max(6, V.part * 100)}%"></i></div>` : coach('cards', !!got && empty()) + coach('mine', !!got && !empty())) +
    /* on a phone the warning comes first, so it is read before the prices it is about */
    (small ? live + top5() + shortTools(got) : (pick ? '' : top5()) + `<div class="tools">${got ? `<select class="inp" id="darea" aria-label="Area">${opts(areaChoices(), V.area)}</select>` : ''}${whenSelect()}${hideSelect()}` +
      (got ? `${V.view === 'map' ? '' : placeSorter()}<span class="pair">${mineChip()}${tip('mine')}</span>${pick}<span class="sp"></span>${seg('dview', [['list', I.list + 'List'], ['map', I.map + 'Map']], V.view, 'Show as')}` : pick) + '</div>');
  if (!got) {
    if (V.busy) return out + `<div class="tiles">${'<div class="tile sk"></div>'.repeat(12)}</div>`;
    return out + `<section class="card empty">${h ? `<h2>No prices saved for this yet</h2><p class="mut">Getting them uses ${cost()}. They stay saved until you update them.</p><button type="button" class="btn" id="getd" data-do="deals">Get prices</button>` : '<h2>Where do you fly from?</h2><p class="mut">Pick your nearest airport to see cheap flights.</p><button type="button" class="btn" id="seth" data-do="sethome">Pick an airport</button>'}</section>`;
  }
  if (small) out += `<div class="chips" role="group" aria-label="Area">${areaChoices().map(([z, n]) => `<button type="button" class="chip" id="ar-${z}" data-do="area" data-v="${z}" aria-pressed="${V.area === z}">${z === 'all' ? 'All' : n}</button>`).join('')}</div>`;
  const list = shown(), fresh = U.fresh ? ' fresh' : '';
  if (!list.length) return out + '<section class="card empty"><h2>Nothing here fits your points</h2><p class="mut">Turn off “Fits my points” to see every price.</p></section>';
  if (V.view === 'map') return out + '<div class="map" id="map"></div>';
  let i = 0;
  const above = small && V.area === 'all' ? topFive().best.map((x) => x.c) : [];
  return out + list.map(([z, l]) => {
    const cut = V.area === 'all' && !V.more[z] ? 8 : 99, priced = l.filter(([, p]) => p), name = D.AREAS.find((a) => a.id === z).n;
    if (small) {
      /* all areas at once: three each, leaving out what your top 5 already shows. An area picked, or “Show all”, lists everything */
      const whole = V.area !== 'all' || V.more[z], mine = priced.filter(([c]) => above.includes(c)).map(([c]) => c);
      const rows = whole ? priced : priced.filter(([c]) => !above.includes(c)).slice(0, 3);
      return `<section class="grp${priced.length ? '' : ' bare'}"><h2>${name}</h2>${!whole && mine.length ? `<p class="mut small also">In your top 5 above: ${esc(mine.join(', '))}</p>` : ''}${rows.length ? `<ul class="card plist${fresh}">${rows.map(shortRow).join('')}</ul>` : ''}${!whole && priced.length > rows.length + mine.length ? `<button type="button" class="btn plain" id="mr-${z}" data-do="moreof" data-v="${z}">Show all ${priced.length}</button>` : ''}${without(z, l.filter(([, p]) => !p))}</section>`;
    }
    return `<section class="grp${priced.length ? '' : ' bare'}"><h2>${name}</h2>${priced.length ? `<div class="tiles four${fresh}">${priced.slice(0, cut).map(([c, p]) => tile(c, p, i++)).join('')}</div>` : ''}${priced.length > cut ? `<button type="button" class="btn plain" id="mr-${z}" data-do="moreof" data-v="${z}">Show all ${priced.length}</button>` : ''}${without(z, l.filter(([, p]) => !p))}</section>`;
  }).join('') + credits();
}
ACT.area = (d) => { V.area = d.v; U.fresh = true; redraw(true); };
ACT.moreof = (d) => { V.more[d.v] = true; redraw(true); };
ACT.none = (d) => { V.none[d.v] = !V.none[d.v]; redraw(true); };
ACT.dmine = () => { if (empty()) return toast('Add your points first, on the My points page.'); learnt('mine'); V.mine = !V.mine; U.fresh = true; redraw(true); };
ACT.dview = (d) => { V.view = d.v; U.fresh = true; redraw(true); };
/* the phone's filter box shows what the page now says */
function sameBox(id) {
  const p = popIs('dfilt') && document.querySelector('.pop.dbox');
  if (p) { p.innerHTML = filterBox(); $(id)?.focus({ preventScroll: true }); }
}
export function dealChange(t) {
  if (t.id === 'darea') { ACT.area({ v: t.value }); return true; }
  if (t.id === 'dhide') { S.set.hide = +t.value; save(); U.fresh = true; redraw(true); sameBox(t.id); return true; }
  /* fcabin and fn are the search box's own: app.js sends them here while Cheap flights is showing */
  const k = { dwhen: 'when', fcabin: 'cabin', fn: 'n' }[t.id]; if (!k) return false;
  V[k] = k === 'n' ? +t.value : t.value; S.set.cheap = { when: V.when, cabin: V.cabin, n: V.n }; save(); U.fresh = true; redraw(true); if (k === 'when') sameBox(t.id); return true;
}
/* cheap flights are one way */
export function openDeal(d) {
  const [d1, d2] = cheapWindow(V.when);
  /* keep the day you pressed inside the dates searched */
  const a = d.day && gap(d1, d.day) > 60 ? addDays(d.day, -30) : d1, b = addDays(a, 60);
  openTrip({ from: home(), to: [D.cityToken(d.c)], d1: a, d2: b > d2 ? d2 : b, cabin: V.cabin, n: V.n, all: false, mix: false }, d.day);
}
export const dealPins = () => shown().flatMap(([, l]) => l.filter((x) => x[1]).map(([c, p]) => [c, p, p.x.date]));
