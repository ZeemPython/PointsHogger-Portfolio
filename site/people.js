/* People (#people): the admin's page. Who is waiting, who is in, who tried to join, banned emails, and what happened.
   One person opens with their controls beside their own log lines. The server sends this file to the admin only, and checks again on every call. */
import { $, esc, num, plural, ago, opts, glide, ACT, toast, shortDate } from './lib.js';
import { redraw } from './search.js';
import { readCalls } from './store.js';

const L = window.PointsHoggerLogin;
const V = { list: null, log: [], loading: false, shown: null, armed: '', open: '', mine: null, mail: null };
const STATUS = { approved: 'Approved, hasn’t got in yet', active: 'In', revoked: 'Access taken away' };
const when = (sec) => (sec ? ago(sec * 1000) : 'never');
const KINDS = { asked: 'asked to join', 'request-dropped': 'turned away', 'owner-made': 'admin account made', joined: 'joined', approved: 'approved', denied: 'denied', expired: 'not answered in 14 days', 'code-new': 'new one-time code', 'code-used': 'one-time code used', 'code-failed': 'wrong one-time code',
  'mfa-on': 'authenticator set up', 'mfa-reset': 'authenticator reset', 'recovery-used': 'recovery code used', password: 'password changed', revoked: 'access taken away', restored: 'access given back', deleted: 'account deleted', limits: 'searches changed',
  banned: 'email banned', unbanned: 'email unbanned', 'signed-in': 'signed in', 'signin-failed': 'wrong password', 'signin-blocked': 'right password, but no access', 'signin-failed-more': 'many more wrong passwords', 'signed-out': 'signed out', search: 'searched' };

/* the owner's own mail app, filled in: this address, a subject and a short message, nothing else. Only a plain address gets a link,
   and the words are encoded, so nothing stored in an address or a name can add a header or another person */
export function mailto(to, name, banned) {
  if (typeof to !== 'string' || to.length > 254 || !/^[a-z0-9._+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(to)) return '';
  const body = (/^[a-z0-9_.-]{3,30}$/.test(name ?? '') ? 'Hi ' + name + ',' : 'Hi,') + '\r\n\r\n' + (banned ? 'This email address can no longer be used for PointsHogger.' : 'Your access to PointsHogger has been taken away.');
  return 'mailto:' + to + '?subject=' + encodeURIComponent('Your PointsHogger access') + '&body=' + encodeURIComponent(body);
}
const mailBtn = (id, to, name, banned) => { const h = mailto(to, name, banned); return h ? `<a class="btn soft" id="${id}" href="${esc(h)}">Email them</a>` : ''; };

async function load() {
  if (V.loading) return;
  V.loading = true;
  try { const [p, l] = await Promise.all([L.api('people'), L.api('log')]); V.list = p; V.log = l.events; } catch (e) { toast(e.message); V.list ??= { waiting: [], people: [], tried: [], bans: [], unlocked: false }; }
  /* someone deleted elsewhere closes their page */
  if (V.open && !V.list.people.some((u) => u.id === V.open)) V.open = '';
  V.loading = false; redraw(true);
  if (V.open) mine();
}
async function mine() {
  try { V.mine = (await L.api('people/log?id=' + V.open)).events; } catch (e) { V.mine = []; toast(e.message); }
  redraw(true);
}
const lines = (list) => (list.length ? `<ul class="invs log">${list.map((e) => `<li><div><b>${esc(e.name || e.email || 'Someone')}</b> ${esc(KINDS[e.kind] ?? e.kind)}${e.by ? ' by ' + esc(e.by) : ''}${e.note ? ' <small class="mut">(' + esc(e.note) + ')</small>' : ''}<small class="mut">${when(e.at)}${e.country ? ' · ' + esc(e.country) : ''}${e.tag ? ' · network ' + esc(e.tag.slice(0, 6)) : ''}</small></div></li>`).join('')}</ul>` : '<p class="mut">Nothing yet.</p>');
const btn = (act, id, words, soft) => `<button type="button" class="btn ${soft ? 'soft' : 'plain'}" id="${act}-${id}" data-do="${act}" data-id="${id}">${words}</button>`;
const searches = (u) => `<small>Flight searches today: ${num(u.used)} of ${num(u.max)} · hotel searches: ${num(u.hused)} of ${num(u.hotels)}</small>`;

/* one person: what can be done, and what happened to them */
function one(u) {
  const k = u.owner ? '' : (u.status === 'approved' ? btn('pnew', u.id, 'New code') + btn('prev', u.id, 'Take access away')
    : u.status === 'active' ? btn('pmfa', u.id, 'Reset their authenticator') + btn('prev', u.id, 'Take access away')
      : (u.banned ? '' : btn('pback', u.id, 'Give access back')) + btn('pdel', u.id, V.armed === u.id ? 'Yes, delete for good' : 'Delete account', V.armed === u.id)) +
    (u.banned || !u.email ? '' : btn('pban', u.id, 'Ban this email')) + (u.banned || u.status === 'revoked' ? mailBtn('pmail', u.email, u.name, u.banned) : '');
  return `<section class="head"><div><h1>${esc(u.name)}</h1><p class="mut">${u.owner ? 'This is the admin account. It’s yours.' : esc(u.email || 'No email')}</p></div><button type="button" class="btn soft" id="pshut" data-do="pshut">All people</button></section>` + top() +
    `<div class="pone"><section class="card"><h2>Account</h2><p class="mut">${STATUS[u.status] ?? esc(u.status)}${u.banned ? ' · email banned' : ''} · joined ${when(u.made)} · last signed in ${when(u.seen)}${u.code ? ' · code waiting' : ''}${u.country ? ' · from ' + esc(u.country) : ''}</p>${searches(u)}` +
    `<div class="pcap"><label>Flights a day<select class="inp" id="pf-${u.id}" data-cap="${u.id}">${opts([10, 30, 50, 100, 200, 450, 900].concat(u.max).filter((n, i, a) => a.indexOf(n) === i).sort((a, b) => a - b).map((n) => [n, num(n)]), u.max)}</select></label>` +
    `<label>Hotels a day<select class="inp" id="ph-${u.id}" data-cap="${u.id}">${opts([5, 10, 30, 60].concat(u.hotels).filter((n, i, a) => a.indexOf(n) === i).sort((a, b) => a - b).map((n) => [n, n]), u.hotels)}</select></label></div>${k ? `<div class="chips">${k}</div>` : ''}</section>` +
    `<section class="card mine"><h2>What happened</h2>${V.mine ? lines(V.mine) + '<p class="mut small">Their newest 50 lines.</p>' : `<p class="mut">${glide()}Loading…</p>`}</section></div>`;
}
/* the code box, a one-time code just made, and an email to offer after a ban */
const top = () => (V.list.unlocked ? '' : `<section class="card"><h2>Your authenticator code</h2><p class="mut">Approving, taking access away, banning, deleting and changing searches need a fresh code from your authenticator app. One code works here for 10 minutes.</p>${L.input('pcode', 'Code from your authenticator app', L.CODE)}</section>`) +
  (V.shown ? `<section class="card"><h2>One-time code for ${esc(V.shown.name)}</h2><div class="invbox" role="status"><code id="pcodeout">${esc(V.shown.code)}</code><button type="button" class="btn soft" id="pcopy" data-do="pcopy">Copy</button></div><p class="mut small">Shown once. Pass it on to them yourself${V.shown.to ? ' (' + esc(V.shown.to) + ')' : ''}. It works once, for 7 days. They sign in with their own password, type it, then set up an authenticator app.</p></section>` : '') +
  (V.mail && !V.open ? `<section class="card"><h2>${esc(V.mail.to)} is banned</h2><p class="mut">Want to tell them? This opens your own mail app with a short message to check before sending.</p>${mailBtn('pmailnow', V.mail.to, V.mail.name, true)}</section>` : '');

/* counts and plain words only, never a route or who searched */
const health = (h) => (h ? `<section class="card" id="hlth"><h2>Saved searches and price history</h2>${h.warn ? '<p class="bad">Much of what seats.aero sent lately couldn’t be used. It may have changed how it sends answers: don’t trust price history until this is checked.</p>' : ''}` +
  `<p class="mut">${plural(h.saved.n, 'saved answer')} now${h.saved.n ? ', the oldest from ' + when(h.saved.at) : ''}. ${h.prices?.n ? `${plural(h.prices.n, 'price')} in the history, since ${shortDate(h.prices.f)}` : 'Price history not counted yet'}.</p>` +
  `<p class="mut small">Today and yesterday: ${plural(h.kept, 'price')} kept, ${num(h.skip)} skipped as impossible, ${plural(h.broken, 'broken answer')} from seats.aero, ${num(h.unsaved)} not saved. ${h.problem ? `Last problem, ${when(h.problem.at)}: ${esc(h.problem.text)}` : 'No problems.'}</p></section>` : '');
export function peoplePage() {
  const p = V.list;
  if (!p) return `<section class="head"><div><h1>People</h1></div></section><section class="card empty"><p class="mut">${glide()}Loading…</p></section>`;
  const u = V.open && p.people.find((x) => x.id === V.open);
  if (u) return one(u);
  const row = (u) => `<li><div><b>${esc(u.name)}</b>${u.owner ? ' <small class="mut">(you, the admin)</small>' : ''}<small class="mut">${esc(u.email || 'No email')} · ${STATUS[u.status] ?? esc(u.status)}${u.banned ? ' · email banned' : ''} · last signed in ${when(u.seen)}${u.code ? ' · code waiting' : ''}</small>${searches(u)}</div><div class="chips">${btn('popen', u.id, 'Open', true)}</div></li>`;
  /* who tried: Ban beside the newest line of an email that has no account, isn't waiting and isn't banned yet */
  const known = new Set([...p.waiting, ...p.people].map((x) => x.email).concat(p.bans.map((x) => x.email))), offered = new Set();
  const tried = p.tried.map((e, i) => { const ban = e.email && e.kind !== 'joined' && !known.has(e.email) && !offered.has(e.email) && offered.add(e.email);
    return `<li><div><b>${esc(e.name || 'Someone')}</b> ${esc(KINDS[e.kind] ?? e.kind)}${e.note ? ' <small class="mut">(' + esc(e.note) + ')</small>' : ''}<small class="mut">${e.email ? esc(e.email) + ' · ' : ''}${when(e.at)}${e.country ? ' · from ' + esc(e.country) : ''}</small></div>${ban ? `<button type="button" class="btn plain" id="pbt-${i}" data-do="pban" data-email="${esc(e.email)}">Ban</button>` : ''}</li>`; });
  return `<section class="head"><div><h1>People</h1><p class="mut">Only you see this page.</p></div></section>` + top() +
    `<section class="card"><h2>Waiting</h2>${p.waiting.length ? `<ul class="invs pwait">${p.waiting.map((u) => `<li><div><b>${esc(u.name)}</b><small class="mut">${esc(u.email)} · asked ${when(u.made)}${u.country ? ' · from ' + esc(u.country) : ''}</small></div><div class="chips">${btn('pok', u.id, 'Approve', true)}${btn('pdeny', u.id, 'Deny')}${btn('pban', u.id, 'Ban')}</div></li>`).join('')}</ul>` : '<p class="mut">Nobody is waiting. Requests not answered go after 14 days.</p>'}</section>` +
    `<section class="card"><h2>Everyone with an account</h2><ul class="invs ppl">${p.people.map(row).join('')}</ul></section>` + health(p.health) +
    `<section class="card"><h2>Who tried to join</h2>${tried.length ? `<ul class="invs tried">${tried.join('')}</ul>` : '<p class="mut">Nobody yet.</p>'}<p class="mut small">The newest 20. A wrong invite code saves nothing, so it isn’t listed.</p></section>` +
    `<section class="card"><h2>Banned emails</h2><p class="mut">They can’t ask to join or sign up, even with an invite code, and aren’t told why.</p><div class="banrow">${L.input('banmail', 'Email to ban', 'type="email" autocomplete="off" spellcheck="false" maxlength="254"')}<button type="button" class="btn plain" id="bango" data-do="pbanto">Ban</button></div>` +
    (p.bans.length ? `<ul class="invs bans">${p.bans.map((x, i) => `<li><div><b>${esc(x.email)}</b><small class="mut">Banned ${when(x.at)}${x.by ? ' by ' + esc(x.by) : ''}</small></div><div class="chips">${mailBtn('pbm-' + i, x.email, '', true)}<button type="button" class="btn plain" id="pun-${i}" data-do="punban" data-email="${esc(x.email)}">Unban</button></div></li>`).join('')}</ul>` : '') + '</section>' +
    `<section class="card"><h2>What happened</h2>${lines(V.log)}${V.log.length ? '<p class="mut small">The newest 50. Kept for 90 days, and can’t be changed.</p>' : ''}</section>`;
}
export function peopleReady() { if (!V.list) load(); }

/* every admin action sends the code box too: the server asks for a fresh code unless one was given in the last 10 minutes */
async function act(path, id, extra = {}) {
  try {
    const r = await L.api('people/' + path, { id, code: $('pcode')?.value ?? '', ...extra });
    const u = [...V.list.waiting, ...V.list.people].find((x) => x.id === id);
    V.shown = r.code ? { name: u?.name ?? '', code: r.code, to: r.to } : null;
    V.mail = path === 'ban' && !V.open ? { to: r.to, name: r.name } : null;
    if (path === 'cap' && u?.owner) readCalls();
    await load(); return true;
  } catch (e) { toast(e.message); load(); return false; }
}
/* asked for again every time the page is opened: requests come in, and the code's 10 minutes run out, while it is away */
addEventListener('hashchange', () => { if (location.hash !== '#people') Object.assign(V, { list: null, open: '', mail: null }); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && V.list && location.hash === '#people') load(); });
ACT.popen = (d) => { Object.assign(V, { open: d.id, mine: null, mail: null, armed: '' }); redraw(true); scrollTo(0, 0); mine(); };
ACT.pshut = () => { Object.assign(V, { open: '', shown: null }); redraw(true); scrollTo(0, 0); };
ACT.pok = (d) => act('approve', d.id).then((ok) => ok && toast('Approved. Pass on the code.'));
ACT.pdeny = (d) => act('deny', d.id).then((ok) => ok && toast('Request denied.'));
ACT.pnew = (d) => act('code', d.id).then((ok) => ok && toast('New code made. The old one no longer works.'));
ACT.prev = (d) => act('revoke', d.id).then((ok) => ok && toast('Access taken away. They were signed out everywhere.'));
ACT.pback = (d) => act('restore', d.id).then((ok) => ok && toast('Access given back.'));
ACT.pmfa = (d) => act('mfa', d.id).then((ok) => ok && toast('Authenticator reset. Pass on the new code.'));
/* a ban from a person or a request (id), or from an email (who tried, or typed) */
const BANNED = 'Banned. That email can’t ask or join again.';
ACT.pban = (d) => act('ban', d.id, d.email ? { email: d.email } : {}).then((ok) => ok && toast(BANNED));
ACT.pbanto = () => act('ban', undefined, { email: $('banmail').value }).then((ok) => ok && toast(BANNED));
ACT.punban = (d) => act('unban', undefined, { email: d.email }).then((ok) => ok && toast('Unbanned. They can ask to join again.'));
/* the first press asks, the second deletes: it can't be undone */
ACT.pdel = (d) => { if (V.armed !== d.id) { V.armed = d.id; return redraw(true); } V.armed = ''; act('delete', d.id).then((ok) => ok && toast('Account and its saved data deleted.')); };
ACT.pcopy = () => { const b = $('pcopy'); navigator.clipboard.writeText(V.shown.code).then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Couldn’t copy. Select it instead.'; }); };
document.addEventListener('change', (e) => {
  const t = e.target, id = t.dataset?.cap;
  if (!id || !$('pf-' + id)) return;
  act('cap', id, { flights: +$('pf-' + id).value, hotels: +$('ph-' + id).value }).then((ok) => ok && toast('Searches saved.'));
});
