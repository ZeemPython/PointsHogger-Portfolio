/* A short guided tour: one step at a time, pointing at the real thing, with Back, Next and Skip, and "Step 2 of 6". Always one press away, and brighter until it has been taken or skipped. */
import { esc, ACT, phone, I } from './lib.js';
import { S, save } from './store.js';
import { redraw } from './search.js';

/* at: what the step points at (a step with none, or one that isn't on screen, sits in the middle) */
export const TOURS = {
  flights: [
    { at: '#ffrom', t: 'Where from', p: 'Pick where you are leaving from. A whole city works, and so do all the airports near it.' },
    { at: '#fto', t: 'Where to', p: 'Pick where you want to go. The plus on a place adds it, so you can compare several at once.' },
    { at: '#fdates', t: 'When', p: 'Press one day, or the first and last day you could leave. A wider window finds cheaper days.' },
    { at: '#bar .go', t: 'Search', p: 'One press is one live search, and it shows the cheapest days with points and taxes together.' },
    { at: '#calls', t: 'Searches left', p: 'Live searches are limited each day. This counter shows how many you have left. Looking at saved prices is free.' },
    { at: '#nav a[href="#points"]', t: 'Add your cards', p: 'Put your cards and points in My points, and every price says which of your cards can pay for it.' },
  ],
  hotels: [
    { at: '#hloc', t: 'Where to stay', p: 'Pick a city or type any place. Nicknames like NYC and DC work too.' },
    { at: '#hdate', t: 'Check in and out', p: 'Hotels are searched for 1 to 5 nights. Choose “Start later” to look at a few more days.' },
    { at: '#hnear', t: 'Where you want to be', p: 'Optional. Type a sight or an address and the stays are measured and sorted from it. Without one, they are measured from the centre.' },
    { at: '#hgo', t: 'Search', p: 'One press is one hotel search. Hotel searches are counted on their own, and the counter above shows what is left.' },
    { at: '', t: 'After you search', p: 'Stays are listed beside a map with the points on each pin. Press a stay to open it: a calendar of the cheapest nights, where to book, room types, and Save or Track.' },
  ],
};
const NAMES = { flights: 'flights', hotels: 'hotels' };
let T = null, from = null;
const seen = (id) => S.set.tours?.[id];
const mark = (id, how) => { S.set.tours = { ...S.set.tours, [id]: how }; save(); };

/* short: just the icon, where the heading has no room for words (a phone) */
export const tourButton = (id, short) => `<button type="button" class="btn${seen(id) ? ' soft' : ''} tourbtn" id="tour-${id}" data-do="tour" data-id="${id}" aria-label="Take the tour">${short ? I.tour : 'Take the tour'}</button>`;

const target = () => { const e = T.at && document.querySelector(T.at); return e && e.getClientRects().length ? e : null; };
function place() {
  const box = document.getElementById('tour'); if (!box) return;
  const hole = box.querySelector('.tourhole'), card = box.querySelector('.tourcard'), e = target();
  box.classList.toggle('mid', !e);
  if (!e) { hole.style.cssText = 'display:none'; card.style.cssText = ''; return; }
  const r = e.getBoundingClientRect(), pad = 6;
  hole.style.cssText = `left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + 2 * pad}px;height:${r.height + 2 * pad}px`;
  if (phone()) { card.style.cssText = ''; return; }
  const w = card.offsetWidth, h = card.offsetHeight, below = r.bottom + pad + 12 + h <= innerHeight || r.top - pad - 12 - h < 0;
  card.style.cssText = `left:${Math.max(12, Math.min(r.left, innerWidth - w - 12))}px;top:${Math.max(12, below ? r.bottom + pad + 12 : r.top - pad - 12 - h)}px`;
}
function draw() {
  const list = TOURS[T.id], s = list[T.i], last = T.i === list.length - 1;
  Object.assign(T, { at: s.at });
  document.getElementById('tour')?.remove();
  const box = document.createElement('div'); box.id = 'tour'; box.className = 'tour'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'tour-h'); box.setAttribute('aria-describedby', 'tour-p');
  box.innerHTML = `<div class="tourhole" aria-hidden="true"></div><div class="tourcard"><p class="tourstep" role="status">Step ${T.i + 1} of ${list.length}</p><p class="tourdots" aria-hidden="true">${list.map((x, i) => `<i${i === T.i ? ' class="on"' : ''}></i>`).join('')}</p><h2 id="tour-h">${esc(s.t)}</h2><p id="tour-p">${esc(s.p)}</p>` +
    `<div class="tourbtns"><button type="button" class="btn plain" id="tour-skip" data-do="tourskip">Skip tour</button><span class="sp"></span>${T.i ? '<button type="button" class="btn soft" id="tour-back" data-do="tourback">Back</button>' : ''}<button type="button" class="btn" id="tour-next" data-do="tournext">${last ? 'Done' : 'Next'}</button></div></div>`;
  document.body.append(box);
  const e = target(); if (e) e.scrollIntoView({ block: 'center' });
  place(); document.getElementById('tour-next').focus({ preventScroll: true });
}
function close(how) {
  if (!T) return; const id = T.id; T = null; document.getElementById('tour')?.remove();
  removeEventListener('resize', place); removeEventListener('keydown', keys); removeEventListener('hashchange', gone);
  if (how && !seen(id)) mark(id, how);
  from?.isConnected ? from.focus({ preventScroll: true }) : document.querySelector('h1')?.focus?.({ preventScroll: true }); from = null;
  redraw(true);
}
const gone = () => close('');
function keys(e) {
  if (e.key === 'Escape') { e.preventDefault(); close('skipped'); }
  /* the tour keeps the keyboard to itself: Tab stays on its three buttons */
  if (e.key === 'Tab') { const b = [...document.querySelectorAll('#tour button')]; const i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length]?.focus(); }
}
ACT.tour = (d, b) => {
  if (T) return; from = b || null; T = { id: d.id, i: 0 };
  addEventListener('resize', place); addEventListener('keydown', keys); addEventListener('hashchange', gone); draw();
};
ACT.tournext = () => { if (!T) return; if (T.i === TOURS[T.id].length - 1) close('done'); else { T.i++; draw(); } };
ACT.tourback = () => { if (T && T.i) { T.i--; draw(); } };
ACT.tourskip = () => close('skipped');
