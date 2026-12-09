/* Pictures that answer a question faster than words: where a flight stops, how much of your points it takes, whose points they are,
   whether you like a place, and where its price sits. The words stay, for anyone who can't see the picture. */
import { D, esc, num, and, port, medDate } from './lib.js';
import { S, canPay, empty } from './store.js';
import { hours, clock } from './flights.js';

/* one colour per bank, always beside its name */
export const dot = (bank) => `<i class="bdot b-${esc(bank)}" aria-hidden="true"></i>`;

/* waits worth a second look: easy to miss under an hour, a long sit from six */
export const TIGHT = 60, LONG = 360;

/* the flight as a line: a filled dot at each end, a hollow one for each stop. A search only names the airports stopped at;
   the waits are known once the legs have been asked for */
export function route(x, legs, words) {
  const mids = legs?.length > 1 ? legs.slice(1).map((s) => ({ at: s.o, wait: s.wait, landed: s.landed })) : x.stop ? (x.via.length ? x.via : ['']).map((at) => ({ at })) : [];
  const note = (m) => (m.landed ? 'change airports' : m.wait == null ? '' : hours(m.wait) + (m.wait < TIGHT ? ', tight' : ' wait'));
  const warn = (m) => !!m.landed || (m.wait != null && (m.wait < TIGHT || m.wait >= LONG));
  const end = (code) => `<span class="at"><i></i><b>${esc(code)}</b></span>`;
  return `<span class="route" aria-hidden="true">${end(x.o)}${mids.map((m) => `<u></u><span class="at mid${warn(m) ? ' warn' : ''}"><i></i><b>${esc(m.at || '1 stop')}</b>${note(m) ? `<small>${esc(note(m))}</small>` : ''}</span>`).join('')}<u>${mids.length ? '' : '<small>Nonstop</small>'}</u>${end(x.d)}</span>` +
    `<span class="sr">${esc(x.o)} to ${esc(x.d)}, ${esc(words)}</span>`;
}

/* each flight of a connection in full, with the waits between */
const clockOn = (t) => medDate(t.slice(0, 10)) + ', ' + clock(t);
export function legList(l, x) {
  const wait = (s) => (s.wait == null && !s.landed ? '' : `<li class="wait${s.landed ? ' bad' : ''}">${s.wait == null ? '' : hours(s.wait) + ' layover'}${s.landed ? `. Change airports: you land at ${esc(port(s.landed))} and leave from ${esc(port(s.o))}` : ' at ' + esc(port(s.o))}</li>`);
  const cabin = (s) => (D.CABIN[s.cab] ? (s.cab === x.cab ? D.CABIN[s.cab].label : `<b class="bad">${D.CABIN[s.cab].label} on this leg</b>`) : '');
  return `<ol class="hopl">${l.map((s) => wait(s) + `<li><b>${esc(port(s.o))} to ${esc(port(s.d))}</b><span>${clockOn(s.dep)} to ${clockOn(s.arr)}</span><small>${[esc(s.num), s.mins ? hours(s.mins) : '', esc(s.plane), cabin(s)].filter(Boolean).join(', ')}</small></li>`).join('')}</ol>`;
}

/* a ring: the slice of your balance this takes, or in amber how close you are */
const ringOf = (share, cls) => `<i class="ring ${cls}" style="--p:${Math.max(3, Math.min(100, Math.round(share * 100)))}" aria-hidden="true"></i>`;
const taken = (w) => (w.sends.length ? [w.sends.reduce((s, x) => s + x.pts, 0), w.sends.reduce((s, x) => s + x.left, 0)] : [w.own, w.ownLeft]);
/* the ring alone, for a way to pay that is already in words beside it */
export const slice = (w) => { const [used, left] = taken(w); return ringOf(used / (used + left || 1), w.sends.length ? 'b-' + w.sends[0].bank : 'b-own'); };
/* which of your cards the bank's points are on. A bank is one balance on My points, however many cards feed it */
const onCards = (sends) => { const l = sends.flatMap((s) => D.BANK[s.bank].cards.filter((c) => S.cards.includes(c.id)).map((c) => c.n)); return l.length > 1 ? and(l) + ', combined' : l[0] || ''; };
export function ring(p) {
  if (!p || empty()) return '';
  const w = p.best, many = p.n > 1 ? ` for ${p.n} travelers` : '';
  if (canPay(p)) {
    const l = w.sends;
    const name = 'Your ' + (l.length ? and(l.map((s) => D.BANK[s.bank].name)) + ' points' : D.PSHORT[w.pid] + ' miles'), cards = onCards(l);
    return `<span class="rg">${slice(w)}<span><span class="pay ok">${l.map((s) => dot(s.bank)).join('')}${esc(name)}</span>${cards ? `<small>${esc(cards)}</small>` : ''}<small>${num(taken(w)[1])} left after</small></span></span>`;
  }
  if (!w?.reach) return '<span class="pay">Not with your points</span>';
  return `<span class="rg">${ringOf(w.points / (w.points + w.short || 1), 'short')}<span><span class="pay short">${num(w.short)} ${esc(w.of === 'miles' ? D.PSHORT[w.pid] + ' miles' : D.BANK[w.of] ? D.BANK[w.of].name + ' points' : 'points')} short${many}</span></span></span>`;
}

/* a heart on a place: the same list as “Your top 5”. And on a hotel: hearted ones are marked wherever they show up */
const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-8-4.6-8-11a4.4 4.4 0 0 1 8-2.5A4.4 4.4 0 0 1 20 9c0 6.4-8 11-8 11z"/></svg>';
const love = (id, act, key, name, list, on) => `<button type="button" class="heart" id="${id}" data-do="${act}" ${key} aria-pressed="${on}" aria-label="${on ? 'Remove ' + name + ' from' : 'Add ' + name + ' to'} ${list}">${HEART}</button>`;
export const heart = (city, on) => love('like-' + esc(city.replace(/\W/g, '')), 'heart', `data-c="${esc(city)}"`, esc(city), 'places you like', on);
export const hotelHeart = (h, on) => love('hlike', 'hlike', `data-id="${esc(h.id)}"`, esc(h.name), 'hotels you like', on);

/* where a price sits among those seen on this route. Nothing is drawn until there is enough to go on: the same bar as the trip page's sentence */
export function dealBar(s, miles) {
  if (!s || s.n < 30 || s.days < 5) return '';
  let lower = 0, same = 0; for (const [m, k] of s.p) { lower += m < miles ? k : 0; same += m === miles ? k : 0; }
  const at = (lower + same / 2) / s.n, word = at < 0.33 ? 'Cheap' : at < 0.67 ? 'Usual' : 'High';
  return priceBar(at, word + ' for this route');
}
export const priceBar = (at, words) => `<span class="bar3"><span class="scale" aria-hidden="true"><i style="left:${Math.round(4 + at * 92)}%"></i></span><small>${words}</small></span>`;
