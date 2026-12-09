/* Turns seats.aero's answers into flights, and drops prices that can't be right. No screen code, so it can be tested on its own. */
import { addDays } from './rules.js';
const D = globalThis.PointsHoggerData;
const CAB = { economy: 'Y', premium: 'W', business: 'J', first: 'F' };
/* rough values, only so taxes in other money can be compared. Shown as "about". */
const RATE = { USD: 1, CAD: 0.72, AUD: 0.66, EUR: 1.16, GBP: 1.33, MXN: 0.055 };
export const pidOf = (source) => D.SOURCE[source] || source;
export const sourceOf = (pid) => Object.keys(D.SOURCE).find((k) => D.SOURCE[k] === pid) || pid;

/* 0 means unknown: every real ticket has some tax */
export function tax(cents, cur) {
  const r = RATE[cur || 'USD'];
  return cents > 0 && r ? { taxes: (cents / 100) * r, approx: r !== 1 } : { taxes: null, approx: false };
}
/* no airline sells a seat for fewer miles than the distance, so "92 miles to Frankfurt" is a mistake */
export const sane = (miles, dist) => miles >= 1000 && miles >= (dist || 0) * 0.9 && miles < 3e6;

/* Cheaper prices some airlines give card holders and members. seats.aero sends them with every answer but doesn't explain them,
   so what each one means comes from its name only and is shown as not confirmed. */
export const PERKS = {
  UACARD: { n: 'United MileagePlus card', pid: 'united' },
  UAELITE: { n: 'United Premier status', pid: 'united' },
  DLAMEX: { n: 'Delta SkyMiles Amex card', pid: 'delta' },
  SMILESCLUB: { n: 'Clube Smiles', pid: 'smiles' },
  LIFEMILESPLUS: { n: 'LifeMiles Plus', pid: 'lifemiles' },
  BASICECONOMY: { n: 'Basic economy fares', pid: null },
};
let HAVE = new Set();
/* the perks you turned on. United's card-and-status price needs both */
export function setPerks(list) {
  const l = (Array.isArray(list) ? list : []).filter((k) => PERKS[k]);
  HAVE = new Set(l.concat(l.includes('UACARD') && l.includes('UAELITE') ? ['UAELITECARD'] : []));
}
/* alt: the price under each perk. The lowest one you have wins; m0 is the plain price */
function lowest(m0, alt) {
  let best = null;
  for (const k in alt || {}) if (HAVE.has(k) && alt[k] >= 1000 && alt[k] < m0 && (!best || alt[k] < best.miles)) best = { miles: alt[k], key: k };
  return best;
}
export function applyPerks(o) {
  const b = lowest(o.m0, o.alt);
  o.miles = b ? b.miles : o.m0; o.perk = b ? b.key : '';
}
/* every stored price in any pile of saved answers, after the perks changed */
export function reprice(x, seen = new Set()) {
  if (!x || typeof x !== 'object' || seen.has(x)) return;
  seen.add(x);
  if (x.alt && x.m0 > 0) applyPerks(x);
  for (const k in x) if (x[k] && typeof x[k] === 'object') reprice(x[k], seen);
}
export const perkWords = (o) => (o?.perk ? (o.perk === 'UAELITECARD' ? 'United card and status price' : PERKS[o.perk]?.n + ' price') + ', not confirmed' : '');
const known = (k) => !!PERKS[k] || k === 'UAELITECARD';
const fromRow = (a, c) => {
  const alt = {};
  for (const k in a.OptionalPricing || {}) { const v = +a.OptionalPricing[k]?.[c]; if (known(k) && v > 0) alt[k] = v; }
  return Object.keys(alt).length ? alt : null;
};

/* one line per program, day and cabin */
export function offers(rows, all) {
  const out = [], R = all ? 'Raw' : '';
  for (const a of rows) {
    const r = a.Route || {}, pid = pidOf(a.Source || r.Source);
    if (!D.PROG[pid] || !a.Date) continue;
    const base = { id: a.ID, o: r.OriginAirport, d: r.DestinationAirport, date: a.Date, pid, at: Date.parse(a.UpdatedAt) || 0 };
    for (const cab in CAB) {
      const c = CAB[cab], m = +a[c + 'MileageCost' + R], dm = +a[c + 'DirectMileageCost' + R];
      const add = (miles, cents, seats, air, stop, alt) => {
        if (!sane(miles, r.Distance)) return;
        const o = { ...base, cab, miles, ...tax(cents, a.TaxesCurrency), seats: seats || null, air: air || '', stop };
        if (alt) { o.m0 = miles; o.alt = alt; o.perk = ''; applyPerks(o); }
        out.push(o);
      };
      if (m && a[c + 'Available' + R]) add(m, a[c + 'TotalTaxes' + R], a[c + 'RemainingSeats' + R], a[c + 'Airlines' + R], dm === m ? 0 : 1, all ? null : fromRow(a, c));
      if (dm && dm !== m) add(dm, a[c + 'DirectTotalTaxes' + R], a[c + 'DirectRemainingSeats' + R], a[c + 'DirectAirlines' + R], 0);
    }
  }
  return out;
}

/* one line per real flight, with every program that can book it */
export function flights(rows) {
  const out = new Map();
  for (const a of rows) {
    const pid = pidOf(a.Source || a.Route?.Source), dist = a.Route?.Distance;
    if (!D.PROG[pid]) continue;
    for (const t of a.AvailabilityTrips || []) {
      const miles = +t.MileageCost;
      if (!sane(miles, dist) || !CAB[t.Cabin]) continue;
      const k = [t.FlightNumbers, t.DepartsAt, t.Cabin].join('|');
      if (!out.has(k)) out.set(k, { k, cab: t.Cabin, o: t.OriginAirport || a.Route?.OriginAirport, d: t.DestinationAirport || a.Route?.DestinationAirport, date: a.Date, dep: t.DepartsAt, arr: t.ArrivesAt,
        mins: +t.TotalDuration || null, stop: +t.Stops || 0, via: t.Connections || [], air: t.Carriers || '', nums: t.FlightNumbers || '', craft: t.Aircraft || [], mix: t.MixedCabinPct || 0, /* percent of the distance flown below this cabin */ cash: null, opts: [] });
      const f = out.get(k), had = f.opts.find((x) => x.pid === pid), o = { id: a.ID, pid, miles, ...tax(+t.TotalTaxes, t.TaxesCurrency || a.TaxesCurrency), cur: 'USD', seats: +t.RemainingSeats || null, at: Date.parse(t.UpdatedAt || a.UpdatedAt) || 0 };
      const alt = {}; for (const key in t.OptionalPrices || {}) { const v = +t.OptionalPrices[key]?.MileageCost; if (known(key) && !t.OptionalPrices[key].Filtered && v > 0) alt[key] = v; }
      if (Object.keys(alt).length) { o.m0 = miles; o.alt = alt; o.perk = ''; applyPerks(o); }
      /* the plain price decides which of two answers for the same flight is cheaper */
      if (!had) f.opts.push(o); else if (miles < (had.m0 ?? had.miles)) { delete had.alt; delete had.m0; delete had.perk; Object.assign(had, o); }
    }
  }
  return [...out.values()];
}

const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');
/* taxes as words. null means seats.aero didn't give them. fees: a bank's charge for sending points */
export function taxWords(o) {
  if (o.taxes == null) return 'taxes not confirmed' + (o.fees ? ', plus a ' + usd(o.fees) + ' transfer fee' : '');
  return (o.approx ? 'about ' : '') + usd(o.taxes + (o.fees || 0));
}
/* what follows a number of points */
export const plusTax = (o) => (o.taxes == null ? ', ' : ' + ') + taxWords(o);

const CODE = /^[A-Z]{3}$/, DAY = /^\d{4}-\d{2}-\d{2}$/;
/* the route and day a /trips answer is about, if all its flights agree */
function tripOf(answer) {
  const l = Array.isArray(answer?.data) ? answer.data : [], of = (y) => [y?.OriginAirport, y?.DestinationAirport, String(y?.DepartsAt ?? '').slice(0, 10)];
  if (!l.length) return null;
  const [o, d, date] = of(l[0]);
  return CODE.test(o) && CODE.test(d) && DAY.test(date) && l.every((y) => of(y).join() === [o, d, date].join()) ? { o, d, date } : null;
}
/* Is it a day earlier here than in London, at London's midnight? */
const behind = (date) => new Date(date + 'T00:00:00Z').getTimezoneOffset() > 0;
/* Two airlines' links don't get there as seats.aero sends them (tried on their sites, Dec 5, 2026).
   Qatar sometimes sends only its home page: its award page is built from the flight instead.
   Qantas reads the date as midnight in London, so west of there it showed the day before. */
function arrive(u, answer, { cab, n = 1, west = behind }) {
  if (u.hostname === 'www.qatarairways.com' && u.pathname.endsWith('/homepage.html')) {
    const t = tripOf(answer);
    if (t) return new URL('https://booking.qatarairways.com/nsp/views/showBooking.action?' + new URLSearchParams({ widget: 'QR', searchType: 'F', addTaxToFare: 'Y', minPurTime: 0, upsellCallId: 100, tripType: 'O', bookingClass: cab === 'business' || cab === 'first' ? 'B' : 'E', allowRedemption: 'Y', flexibleDate: 'Off', selLang: 'EN', fromStation: t.o, from: t.o, toStation: t.d, to: t.d, departingHidden: t.date, departing: t.date, adults: n, children: 0, infants: 0, teenager: 0, ofw: 0, promoCode: '', qmilesFlow: true, paymentMode: 'qmiles' }));
  }
  const date = u.searchParams.get('departureDate');
  if (u.hostname === 'www.qantas.com' && DAY.test(date) && west(date)) u.searchParams.set('departureDate', addDays(date, 1));
  return u;
}
/* booking links from a /trips/{id} answer. They come from outside, so only ordinary https addresses get through.
   how: the cabin and travelers asked for */
/* “Look up cash price”: a plain Google Flights search in words, for one flight's route, day, cabin and travelers. Nothing is sent from here
   and nothing comes back: you read the price there and type it in. (Allowed for this file only in tests/audit.test.mjs, the owner's yes Dec 6, 2026) */
export const cashLink = (x, n) => 'https://www.google.com/travel/flights?q=' + encodeURIComponent(`Flights from ${x.o} to ${x.d} on ${x.date} one way ${(D.CABIN[x.cab]?.label || 'Economy').toLowerCase()} ${n} adult${n === 1 ? '' : 's'}`);
export function bookLinks(answer, how = {}) {
  const out = new Map();
  for (const x of Array.isArray(answer?.booking_links) ? answer.booking_links : []) {
    if (typeof x?.link !== 'string' || !/^https:\/\//i.test(x.link)) continue;
    let u; try { u = new URL(x.link); } catch { continue; }
    if (u.protocol !== 'https:' || u.username || u.password) continue;
    u = arrive(u, answer, how);
    if (out.has(u.href)) continue;
    const site = u.hostname.replace(/^www\w?\./, '');
    out.set(u.href, { url: u.href, site, label: (typeof x.label === 'string' && x.label.trim().slice(0, 80)) || 'Book on ' + site, primary: x.primary === true });
  }
  return [...out.values()].sort((a, b) => b.primary - a.primary).slice(0, 6);
}
/* what a fresh /trips/{id} answer says about a flight, for n people */
export function seatCheck(answer, flight, n) {
  const same = (Array.isArray(answer?.data) ? answer.data : []).filter((y) => y.Cabin === flight.cab && (!flight.nums || y.FlightNumbers === flight.nums) && +y.MileageCost > 0);
  if (!same.length) return { gone: true };
  const room = same.filter((y) => !(+y.RemainingSeats > 0) || +y.RemainingSeats >= n);
  return room.length ? { miles: Math.min(...room.map((y) => +y.MileageCost)) } : { seats: Math.max(...same.map((y) => +y.RemainingSeats)) };
}

/* what /refresh said about one seat. null: seats.aero really did look, or had looked recently. Anything else confirms nothing. */
const STILL = 'The airline is still checking. Try again in a few minutes.';
const NOT_CHECKED = {
  queued: STILL,
  processing: STILL,
  failed: 'The airline didn’t answer. Try again in a few minutes.',
  skipped_outage: 'seats.aero can’t reach this airline right now.',
  not_refreshable: 'This seat can’t be checked again from here.',
  not_found: 'seats.aero no longer lists this seat. Search again.',
  insufficient_quota: 'There are no live searches left today.',
};
export const checkProblem = (status) => (status === 'succeeded' || status === 'fresh' ? null : NOT_CHECKED[status] || 'seats.aero didn’t check this seat.');

/* each flight of a connection, from a /trips/{id} answer, with the wait before it in minutes */
export function legsOf(answer, flight) {
  const t = (Array.isArray(answer?.data) ? answer.data : []).find((y) => y.Cabin === flight.cab && y.FlightNumbers === flight.nums && (!flight.dep || y.DepartsAt === flight.dep));
  const l = [...(t?.AvailabilitySegments || [])].sort((a, b) => a.Order - b.Order);
  return l.map((s, i) => {
    const was = l[i - 1], wait = was ? Math.round((Date.parse(s.DepartsAt) - Date.parse(was.ArrivesAt)) / 6e4) : null;
    return { num: s.FlightNumber || '', o: s.OriginAirport, d: s.DestinationAirport, dep: s.DepartsAt, arr: s.ArrivesAt, mins: +s.Duration || null, plane: s.AircraftName || s.AircraftCode || '', cab: String(s.Cabin || '').toLowerCase(),
      wait: wait >= 0 && wait < 4320 ? wait : null, landed: was && was.DestinationAirport !== s.OriginAirport ? was.DestinationAirport : null };
  });
}

/* every mileage program seats.aero covers, by its own name */
const COVERED = 'eurobonus virginatlantic aeromexico american delta etihad united emirates aeroplan alaska velocity qantas connectmiles azul smiles flyingblue jetblue qatar turkish singapore ethiopian saudia finnair lufthansa'.split(' ');
export const programs = () => COVERED.map(pidOf).filter((p) => D.PROG[p]);
/* the filters seats.aero can apply itself. A long answer only brings back the cheapest rows, so filtering here alone can miss flights. */
export function askFor(f, cabin) {
  const p = {};
  if (f.stops === 0) p.nonstop = '1';
  const air = (f.airs || []).flatMap((n) => { const c = Object.keys(D.AIRNAME).filter((k) => D.AIRNAME[k] === n); return c.length ? c : [n]; }).filter((c) => /^[A-Z0-9]{2}$/.test(c));
  if (air.length) p.carriers = air.sort().join();
  if (f.progs?.length) p.sources = f.progs.map(sourceOf).sort().join();
  return Object.keys(p).length ? { ...p, cabin } : null;
}

/* times come as the local clock at each airport */
export const clock = (s) => { const h = +s.slice(11, 13), m = s.slice(14, 16); return (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM'); };
export const later = (dep, arr) => Math.round((Date.parse(arr.slice(0, 10)) - Date.parse(dep.slice(0, 10))) / 864e5);
/* evening runs on through the night, so no flight is left out of all three */
export const partOfDay = (s) => { const h = +s.slice(11, 13); return h < 5 || h >= 18 ? 'evening' : h < 12 ? 'morning' : 'afternoon'; };
export const hours = (m) => (m ? Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm' : '');
