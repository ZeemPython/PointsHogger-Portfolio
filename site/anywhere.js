/* Anywhere: the cheapest nonstop to every place seats.aero knows from your home airport. One search, and only when you press. */
import { D, esc, num, ACT, I, tip, port, codes, today, glide } from './lib.js';
import { S, me, home, get } from './store.js';
import { redraw, openTrip, sorter } from './search.js';
import { cheapWindow } from './rules.js';
import { flag } from './flags.js';
import { cityPic, credits } from './photos.js';
const A = { cabin: 'economy', area: '', busy: false, err: '', list: null, from: '', shown: 40 };
const origin = () => { const l = codes(home() || []); return l.find((c) => D.BY[c]?.big) || l[0] || ''; };
const areaName = (c) => D.AREAS.find((z) => z.id === D.BY[c]?.area)?.n || '';
const CABS = [['economy', 'Economy'], ['premium', 'Premium'], ['business', 'Business'], ['first', 'First']];
export function anywherePage() {
  const from = origin(), head = `<section class="head"><div><h1>Anywhere from ${from ? esc(port(from)) : 'home'} ${tip('anywhere')}</h1><p class="mut">The cheapest nonstop to every place, in points. One search.</p></div></section>`;
  if (!me.live) return head + '<section class="card empty"><h2>Anywhere needs live searches</h2><p class="mut">Add your seats.aero key to the server to see every place.</p></section>';
  if (!from) return head + '<section class="card empty"><h2>Pick where you fly from</h2><p class="mut">Choose your home airport on Cheap flights first.</p><a class="btn" href="#">Cheap flights</a></section>';
  const cabins = (more) => `<div class="tools cabs"><div class="seg" role="group" aria-label="Cabin">${CABS.map(([k, n]) => `<button type="button" id="an-${k}" data-do="ancabin" data-v="${k}" aria-pressed="${A.cabin === k}">${n}</button>`).join('')}</div>${more}</div>`;
  const go = (soft) => `<button type="button" class="btn${soft}" id="ango" data-do="anygo"${A.busy ? ' disabled' : ''}>${I.search}Show places (1 search)</button>`;
  /* before a search the one button sits in the empty box; after it, beside the cabins */
  return head + (A.busy || (A.list && A.from === from) ? cabins((A.list ? sorter('asort', 'Sort places', [['pts', 'Fewest points'], ['name', 'Name']]) : '') + go(' soft')) + results(from) : cabins('') + results(from) + `<section class="card empty"><h2>Nothing looked up yet</h2><p class="mut">Pick a cabin, then press Show places.</p>${go('')}</section>`);
}
function results(from) {
  if (A.busy) return '<p class="mut" role="status">' + glide() + 'Looking at every place…</p>';
  const err = A.err ? `<p class="bad" role="status">${esc(A.err)}</p>` : '';
  if (!A.list || A.from !== from) return err;
  const all = A.list.filter((x) => x[A.cabin] > 0), areas = [...new Set(all.map((x) => D.BY[x.airport]?.area).filter(Boolean))];
  const named = S.set.asort === 'name', pick = all.filter((x) => !A.area || D.BY[x.airport]?.area === A.area).sort((a, b) => (named ? port(a.airport).localeCompare(port(b.airport)) : a[A.cabin] - b[A.cabin])), list = pick.slice(0, A.shown);
  if (!all.length) return err + '<section class="card empty"><h2>No nonstop places found</h2><p class="mut">Try another cabin.</p></section>';
  const chips = areas.length > 1 ? `<div class="chips" role="group" aria-label="Area"><button type="button" class="chip" id="ar-any" data-do="anarea" data-v="" aria-pressed="${!A.area}">All</button>${areas.map((z) => `<button type="button" class="chip" id="ar-${z}" data-do="anarea" data-v="${z}" aria-pressed="${A.area === z}">${esc(D.AREAS.find((y) => y.id === z).n)}</button>`).join('')}</div>` : '';
  return err + chips + `<p class="mut">${pick.length} place${pick.length === 1 ? '' : 's'} with a nonstop, ${named ? 'by name' : 'cheapest first'}.</p><p class="mut small">Points per person, one way, the cheapest day seen. Press one to see its days. Nothing here is confirmed.</p>` +
    `<ol class="anyl">${list.map((x, i) => `<li><button type="button" id="any-${i}" data-do="anyopen" data-c="${esc(x.airport)}">${cityPic(D.BY[x.airport]?.city ?? x.airport)}<span><b>${flag(D.BY[x.airport]?.city)}${esc(port(x.airport))}</b><small>${esc(areaName(x.airport))}</small></span><span class="pts"><b>${num(x[A.cabin])}</b><small>points</small></span></button></li>`).join('')}</ol>` + credits() +
    (pick.length > list.length ? `<button type="button" class="btn soft" id="anmore" data-do="anmore">Show ${Math.min(40, pick.length - list.length)} more</button>` : '');
}
ACT.ancabin = (d) => { A.cabin = d.v; A.shown = 40; redraw(true); };
ACT.anarea = (d) => { A.area = d.v; A.shown = 40; redraw(true); };
ACT.anmore = () => { A.shown += 40; redraw(true); };
ACT.anygo = async () => {
  const from = origin(); if (!from || A.busy) return;
  Object.assign(A, { busy: true, err: '', shown: 40 }); redraw(true);
  try { A.list = ((await get('reach?from=' + from)).destinations || []).filter((x) => /^[A-Z]{3}$/.test(x.airport)); A.from = from; A.area = ''; } catch (e) { A.err = e.message; }
  A.busy = false; redraw(true);
};
ACT.anyopen = (d) => {
  const [d1, d2] = cheapWindow('90');
  openTrip({ from: home(), to: [d.c], d1, d2, cabin: A.cabin, n: 1, all: false, mix: false });
};
