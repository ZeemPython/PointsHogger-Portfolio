/* Starts the app: the top bar, which page is showing, and passing presses to the right place. */
import { $, esc, num, I, ACT, keep, closePop, openPop, popIs, toast, routeName, PHONE } from './lib.js';
import { S, me, load, whenCalls } from './store.js';
import { U, onDraw, tabNow, form, bar, tabs, submit, barChange, redoBar, sortChange } from './search.js';
import { dealsPage, dealChange } from './deals.js';
import { tripPage, tripChange, maps, opened, goStep } from './trip.js';
import { PAGES, pageChange, unread, lowness, canDo, keyLeft, callPop, hotelsLeft } from './pages.js';

let page = '', last = null; /* last: the search you were on among the flights, if any */
const NAV = [['', I.plane, 'Flights'], ['hotels', I.bed, 'Hotels'], ['tracked', I.track, 'Tracked'], ['points', I.wallet, 'My points']];
function top() {
  /* from another page, Flights goes back to the search you were on. Pressed again, it goes to Cheap flights */
  const back = page && S.tabs.some((t) => t.id === last) ? 's-' + last : '';
  $('nav').innerHTML = NAV.map(([p, i, n]) => `<a href="#${p || back}"${page === p ? ' aria-current="page"' : ''}>${i}<span>${n}</span></a>`).join('');
  /* when running low, show what this account can still do, which may be less than what the key has */
  /* on Hotels the count is hotel searches, which are kept apart from flights */
  const hot = page === 'hotels' && me.live, n = unread(), low = hot ? (hotelsLeft() < 1 ? 'out' : hotelsLeft() <= 5 ? 'low' : '') : lowness(), left = hot ? hotelsLeft() : low || !me.owner ? canDo() : keyLeft(), shown = left == null ? '' : num(left), what = hot ? 'hotel searches' : 'searches';
  $('tools').innerHTML = (me.live ? `<button type="button" class="pill ${low}" id="calls" data-do="calls" aria-haspopup="dialog" aria-label="${left == null ? 'Searches left: not known yet' : shown + ' ' + what + ' left today'}"><i style="--p:${(left ?? 0) / (hot ? me.calls.hotels || 1 : 1000)}"></i><b>${shown}</b><span>${left == null ? 'Searches' : what + ' left'}</span></button>`: '<span class="pill low"><b class="say">Sample<span> flights</span></b></span>') +
    `<button type="button" class="icon" id="bell" data-do="bell" aria-haspopup="dialog" aria-label="Price drops${n ? ', ' + n + ' new' : ''}">${I.bell}${n ? `<b class="dotn">${n}</b>` : ''}</button><a class="icon" href="#settings" aria-label="Settings"${page === 'settings' ? ' aria-current="page"' : ''}>${I.gear}</a>`;
}
/* only: true redraws the page and leaves the search bar alone, 'top' redraws just the top bar */
function draw(only) {
  const t = tabNow();
  keep(() => {
    top(); if (only === 'top') return;
    if (!only) { $('search').innerHTML = page ? '' : bar(); $('tabs').innerHTML = page ? '' : tabs(); }
    $('view').innerHTML = page ? PAGES[page][0]() : t ? tripPage(t) : dealsPage();
  });
  if (only === 'top') return;
  U.fresh = U.freshList = false;
  document.title = page ? PAGES[page][1] : t ? routeName(t.q) : 'Cheap flights';
  if (page) PAGES[page][2]?.(); else { maps(); opened(); }
}
function route() {
  const h = decodeURIComponent(location.hash.slice(1)); closePop();
  page = PAGES[h] ? h : ''; U.tab = h.startsWith('s-') && S.tabs.some((t) => t.id === h.slice(2)) ? h.slice(2) : null;
  if (!page) last = U.tab;
  U.edit = false; U.fresh = true; form(); draw(); scrollTo(0, 0);
  /* a new page eases in (not on every redraw: only when you move between pages) */
  const v = $('view'); v.classList.remove('turn'); void v.offsetWidth; v.classList.add('turn');
  document.querySelector('.tab[data-on]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

let was = '';
whenCalls(() => {
  const low = lowness(); draw('top');
  if (low && low !== was) toast(low === 'out' ? 'No searches left today.' : 'Running low: ' + num(canDo()) + ' searches left today.');
  was = low;
  if (popIs('calls')) document.querySelector('.callbox')?.replaceChildren(document.createRange().createContextualFragment(callPop()));
  if (page === 'settings' && !$('view').contains(document.activeElement)) draw(true);
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (b && !b.disabled && ACT[b.dataset.do]) ACT[b.dataset.do](b.dataset, b);
  else if (e.target.closest('.pop a')) closePop();
});
document.addEventListener('submit', (e) => { if (e.target.id === 'bar') { e.preventDefault(); submit(); } });
document.addEventListener('change', (e) => { const t = e.target; if (!S) return; if (barChange(t)) { if (!U.tab) { dealChange(t); redoBar(); } return; } dealChange(t) || sortChange(t) || pageChange(t) || tripChange(t); });
addEventListener('hashchange', () => { if (S) route(); });
/* flights and My points are laid out differently on a phone. Boxes that only a phone opens would double what a computer shows */
matchMedia(PHONE).addEventListener('change', () => {
  if (!S) return;
  if (popIs('dfilt') || popIs('alld')) closePop();
  if (page === '' || page === 'points' || page === 'hotels') draw(true);
});
let w = innerWidth; addEventListener('resize', () => { if (S && innerWidth !== w) { w = innerWidth; maps(); } });

onDraw(draw);
window.PointsHoggerLogin.start(async () => {
  try { await load(() => draw()); goStep(history.state); /* after a reload, stay on the place that was open */ route(); } catch (e) { $('view').innerHTML = `<section class="card empty"><h2>Can’t open the app</h2><p class="mut">${esc(e.message)}</p><a class="btn" href="/">Try again</a></section>`; }
});
