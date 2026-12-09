/* Hotel stays: a quality guess and a deal level worked out from the data rooms.aero sends. No screen code, so it can be tested on its own.
   rooms.aero has no star rating or guest score. Both guesses here are ours, and the screen says so. */
export const TIERS = { luxury: 'Luxury', upscale: 'Upscale', midscale: 'Midscale', budget: 'Budget' };
const BUDGET = /super 8|days inn|econo ?lodge|rodeway|travelodge|knights inn|microtel|motel|red roof|studio 6|howard johnson|americinn|baymont/;
const MID = /hampton|holiday inn|courtyard|fairfield|springhill|residence inn|towneplace|aloft|moxy|ac hotel|hyatt place|hyatt house|comfort|sleep inn|la quinta|wyndham garden|ramada|candlewood|staybridge|cambria|hawthorn|tru by|home2|homewood|even hotel|\bavid\b|best western|clarion|quality inn|wingate|extended stay|garden inn|tryp/;
const LUX = /park hyatt|ritz|st\.? regis|waldorf|conrad|four seasons|intercontinental|jw marriott|luxury collection|\bedition\b|regent|raffles|capella|\blxr\b|alila|miraval|mandarin|peninsula|shangri/;
const UP = /grand hyatt|hyatt regency|andaz|hyatt centric|thompson|\bjdv\b|westin|sheraton|\bw hotels?\b|renaissance|autograph|m[eé]ridien|hilton|doubletree|canopy|curio|tapestry|embassy|crowne plaza|kimpton|indigo|voco|vignette|delta hotels|tribute|signia|marriott|hyatt|radisson|sofitel|novotel|fairmont|swissotel|pullman|mgallery/;
/* from the brand and name first. When neither is known, from what a night costs in cash */
export function tierOf(h) {
  const t = `${h.brand || ''} ${h.name || ''}`.toLowerCase();
  const k = BUDGET.test(t) ? 'budget' : MID.test(t) ? 'midscale' : LUX.test(t) ? 'luxury' : UP.test(t) ? 'upscale' : '';
  if (k) return { k, label: TIERS[k], by: 'brand' };
  const night = h.cash > 0 && h.nights > 0 ? h.cash / 100 / h.nights : 0;
  if (!night) return { k: '', label: 'Not rated', by: '' };
  const p = night >= 300 ? 'luxury' : night >= 160 ? 'upscale' : night >= 90 ? 'midscale' : 'budget';
  return { k: p, label: TIERS[p], by: 'price' };
}
export const upscale = (h) => ['luxury', 'upscale'].includes(tierOf(h).k);

/* points are worth different amounts at different chains, so a stay is judged against the same program's stays in the same search.
   Fewer than 6 of a program: judged against all of them. Our own rule, not rooms.aero's. */
export const LEVELS = ['Poor', 'Fair', 'Good', 'Great', 'Excellent'];
const EDGES = [0.65, 0.9, 1.2, 1.5]; /* a stay's value as a share of the usual one */
const median = (l) => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const cpp = (h) => (h.cpp > 0 ? h.cpp : h.cash > 0 && h.pts > 0 ? Math.round((h.cash / h.pts) * 100) / 100 : 0);
export function judge(list) {
  const all = list.map(cpp).filter((c) => c > 0), by = {};
  for (const h of list) if (cpp(h) > 0) (by[h.source] ??= []).push(cpp(h));
  return list.map((h) => {
    const c = cpp(h); if (!(c > 0) || !all.length) return { ...h, cpp: c, level: -1, vs: '' };
    const own = (by[h.source] || []).length >= 6, usual = median(own ? by[h.source] : all), r = c / usual;
    return { ...h, cpp: c, level: EDGES.filter((e) => r >= e).length, vs: own ? h.source : '' };
  });
}
export const reviewLink = (h) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([h.name, h.city, h.state, h.country].filter(Boolean).join(', '));
/* a whole trip idea: a typed round-trip flight cash price per person plus the stay's cash price, less the flights' listed taxes,
   over the flight miles plus the hotel points. Judged against what a point is worth to you (cents): the same edges and words as stays.
   No cash price for the flights or the stay: no worth and no level, never a guess. */
export function tripWorth({ cash, n = 1, taxes, miles, stayCash, stayPts, cents = 1.5 }) {
  if (!(cash > 0) || !(stayCash > 0) || !(miles + stayPts > 0)) return null;
  const c = Math.max(0, ((cash * n + stayCash - (taxes || 0)) / (miles + stayPts)) * 100);
  return { cpp: c, level: EDGES.filter((e) => c / cents >= e).length };
}
/* "compare on Google Hotels": a plain search by the hotel's name, no key, nothing sent from here */
export const googleHotels = (h) => 'https://www.google.com/travel/search?q=' + encodeURIComponent([h.name, h.city, h.state, h.country].filter(Boolean).join(', '));

/* ---------- Where it is ---------- */
/* straight-line miles from your spot, never a walking or driving distance. null when either has no place on the map */
export function milesFrom(h, spot) {
  if (!spot || h.lat == null || h.lng == null) return null;
  const r = (d) => (d * Math.PI) / 180, a = Math.sin(r(h.lat - spot.lat) / 2) ** 2 + Math.cos(r(spot.lat)) * Math.cos(r(h.lat)) * Math.sin(r(h.lng - spot.lng) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(a)));
}
export const milesText = (m) => (m < 0.1 ? 'under 0.1' : m < 10 ? m.toFixed(1) : String(Math.round(m))) + ' mi';

/* ---------- One hotel's nights ---------- */
const priced = (nights) => nights.filter((n) => n.pts > 0).map((n) => n.pts).sort((a, b) => a - b);
/* green, grey or amber for each night: the same rule as the flight calendar */
export function nightLevels(nights) {
  const l = priced(nights), mid = l[l.length >> 1];
  return Object.fromEntries(nights.filter((n) => n.pts > 0).map((n) => [n.date, l.length < 4 ? 'b' : n.pts <= mid * 0.88 ? 'a' : n.pts <= mid * 1.1 ? 'b' : 'c']));
}
/* where one night sits among those shown: the flights' price bar. Nothing under 7 nights */
export function nightPlace(nights, pts) {
  const l = priced(nights); if (l.length < 7 || !(pts > 0)) return null;
  const at = (l.filter((x) => x < pts).length + l.filter((x) => x === pts).length / 2) / l.length;
  return { at, word: at < 0.33 ? 'Cheap' : at < 0.67 ? 'Usual' : 'High' };
}
/* points for a whole stay from a night's average, as the server works it: 18,666 a night for 3 nights is 55,998, and a shortfall smaller than the nights is rounded up to 56,000 */
export const whole = (a, k) => { const t = a * k, up = Math.ceil(t / 100) * 100; return k > 1 && up - t < k ? up : t; };
