/* Card deals: sign-up bonuses for the cards the app knows, and limited-time transfer bonuses, as their sources showed them.
   Facts and sources only, never advice, and text only: no links to anywhere. The data is DEALS in data.js; how old it is, FACTS.deals. */
import { D, esc, ACT, today, shortDate, fresh, and, gap } from './lib.js';
import { S } from './store.js';
import { redraw, sorter, viewSeg, fold } from './search.js';
import { dot } from './shapes.js';
const C = { bank: '' };
const HOTELPROG = { marriott: 'Marriott Bonvoy', hilton: 'Hilton Honors', hyatt: 'World of Hyatt', ihg: 'IHG Rewards', choice: 'Choice Privileges', wyndham: 'Wyndham Rewards', iprefer: 'I Prefer' };
const CARD = Object.fromEntries(D.BANKS.flatMap((b) => b.cards.map((c) => [c.id, { ...c, bank: b }])));
const cardName = (id) => CARD[id].bank.name + ' ' + CARD[id].n;
const seen = (d) => `Seen on ${d.src} on ${shortDate(d.on)}.${d.one ? ' Only one site had it.' : ''} Not confirmed: the bank’s own page is the only truth.`;
/* ending soonest first; no end date last */
const soon = (a, b) => (a.end || '9999') < (b.end || '9999') ? -1 : (a.end || '9999') > (b.end || '9999') ? 1 : 0;
/* amber from two weeks before it ends */
const ends = (e) => (gap(today(), e) <= 14 ? `<span class="till">Ends ${shortDate(e)}</span>` : 'Ends ' + shortDate(e));
/* “$0 the first year, then $95” counts as $95 */
const feeOf = (d) => Math.max(0, ...(d.fee.match(/\d+/g) || []).map(Number));
const SORTS = { soon: ['Ending soonest', 'ending soonest first', soon], fee: ['Lowest annual fee', 'lowest annual fee first', (a, b) => feeOf(a) - feeOf(b) || soon(a, b)], name: ['Name', 'by name', (a, b) => cardName(a.c).localeCompare(cardName(b.c))] };
const item = (i, id, name, brief, right, body) => `<li class="card deal" style="--i:${Math.min(i, 8)}">${S.set.cview === 'list' ? fold(id, name, brief, right, body) : body}</li>`;
/* transfer bonuses: those read for this page, and any the app's How to pay counts (BONUS) that aren't among them */
function transfers() {
  const l = D.DEALS.filter((d) => d.bank), got = (x) => l.some((d) => d.bank === x.bank && (x.prog ? d.prog === x.prog : d.pid === x.pid)), mine = (x) => ({ bank: x.bank, x: x.extra, end: x.until, src: D.FACTS.bonus.src, on: D.FACTS.bonus.on });
  return l.concat(D.BONUS.filter((x) => !got(x)).map((x) => ({ ...mine(x), pid: x.pid, to: D.PSHORT[x.pid] })), D.HOTELBONUS.filter((x) => !got(x)).map((x) => ({ ...mine(x), prog: x.prog, to: HOTELPROG[x.prog] })))
    .filter((d) => !d.end || d.end >= today()).sort(soon);
}
const what = (t) => (t === 'full' ? 'Its points can go to airlines. Add the card on My points and How to pay counts them.' : t === 'part' ? 'Its points go to airlines at a lower rate.' : 'Its points can’t go to airlines without another card from this bank.');
function offer(d, i) {
  const c = CARD[d.c], have = S.cards.includes(d.c);
  return item(i, 'dl-' + d.c, dot(c.bank.id) + esc(cardName(d.c)), esc(d.o), `<small class="mut">Fee $${feeOf(d)}</small>`, `<div class="row"><div><h3>${dot(c.bank.id)}${esc(cardName(d.c))}</h3><p class="mut">Annual fee ${esc(d.fee)}${d.end ? '. ' + ends(d.end) : ''}</p></div>${have ? '<span class="lvl l3">You have this card</span>' : ''}</div>` +
    `<p class="stay"><b>${esc(d.o)}</b></p><p>Needs: ${esc(d.s)}.</p>${d.n ? `<p class="mut small">${esc(d.n)}</p>` : ''}<p class="mut small">${esc(what(c.t))}</p><p class="mut small seen">${esc(seen(d))}</p>`);
}
function bonus(d, i) {
  const counted = D.BONUS.some((x) => x.bank === d.bank && x.pid === d.pid && x.until >= today()) || D.HOTELBONUS.some((x) => x.bank === d.bank && x.prog === d.prog && x.until >= today());
  const name = dot(d.bank) + esc(D.BANK[d.bank].name + ' to ' + d.to), more = `<span class="lvl l4">${Math.round(d.x * 100)}% extra</span>`;
  return item(i, 'bn' + (d.from > today() ? 'u' : '') + '-' + i, name, d.end ? ends(d.end) : 'No end date given', more, `<div class="row"><div><h3>${name}</h3><p class="mut">${d.from > today() ? 'Starts ' + shortDate(d.from) + '. ' : ''}${d.end ? ends(d.end) : 'No end date given'}</p></div>${more}</div>` +
    `<p class="${counted ? 'good' : 'mut'}">${counted ? 'How to pay counts it.' : 'How to pay doesn’t count this one.'}</p>${d.n ? `<p class="mut small">${esc(d.n)}</p>` : ''}<p class="mut small seen">${esc(seen(d))}</p>`);
}
export function cardsPage() {
  const all = transfers(), later = all.filter((d) => d.from > today()), now = all.filter((d) => !(d.from > today()));
  const cards = D.DEALS.filter((d) => d.c && CARD[d.c]), shut = cards.filter((d) => d.shut), open = cards.filter((d) => !d.shut && (!d.end || d.end >= today()));
  const banks = [...new Set(open.map((d) => CARD[d.c].bank.id))], by = SORTS[S.set.csort] || SORTS.soon, list = open.filter((d) => !C.bank || CARD[d.c].bank.id === C.bank).sort(by[2]);
  const ul = (l) => `<ul class="hotels${S.set.cview === 'list' ? ' slim' : ''}">${l}</ul>`;
  const chips = `<div class="chips"><button type="button" class="chip" id="cd-all" data-do="cdbank" data-v="" aria-pressed="${!C.bank}">All</button>${banks.map((b) => `<button type="button" class="chip" id="cd-${b}" data-do="cdbank" data-v="${b}" aria-pressed="${C.bank === b}">${esc(D.BANK[b].name)}</button>`).join('')}</div>`;
  return `<section class="head"><div><h1>Card deals</h1><p class="mut">Sign-up and transfer bonuses as banks and blogs showed them: facts and sources, not advice.</p></div><a class="btn soft" id="cd-back" href="#points">My points</a></section>${fresh(['deals', 'bonus'])}<div class="row count"><span class="sp"></span>${viewSeg('cview')}</div>` +
    `<h2 class="sub">Transfer bonuses now</h2>${now.length ? ul(now.map(bonus).join('')) : '<p class="mut">None that we know of right now.</p>'}` +
    (later.length ? `<h2 class="sub">Upcoming</h2><p class="mut">Announced by a source, with its start date.</p>${ul(later.map(bonus).join(''))}` : '') +
    `<h2 class="sub">Sign-up bonuses</h2>${chips}<div class="row count">${sorter('csort', 'Sort offers', Object.entries(SORTS).map(([k, v]) => [k, v[0]]))}</div><p class="mut">${list.length} offer${list.length === 1 ? '' : 's'}${C.bank ? ' from ' + esc(D.BANK[C.bank].name) : ''}, ${by[1]}. Offers change often and can differ from person to person.</p>${ul(list.map(offer).join(''))}` +
    (shut.length ? `<p class="mut small">Not open to new applicants, as sources say: ${esc(and(shut.map((d) => cardName(d.c) + ' (' + d.src + ', ' + shortDate(d.on) + ')')))}. Not confirmed.</p>` : '');
}
ACT.cdbank = (d) => { C.bank = d.v; redraw(true); };
