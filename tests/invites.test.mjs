// Invite codes and the owner, on the real server code with a throwaway database in memory and a clock the test can move.
// An invite code skips the wait for someone the owner already trusts; everyone else asks and waits (see tests/people.test.mjs).
// Run: node tests/invites.test.mjs
import assert from "node:assert/strict";
import { world, wait, enroll, K, step, HOUR, DAY } from "./lib/d1.mjs";

const W = world(), { db, env, call, post, get } = W;
const BOOT = env.INVITE_CODE;
const shut = { ...env, INVITE_CODE: undefined };
const CODE = /^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){5}$/;
let mails = 0;
const signup = (invite, name, o) => post({}, "signup", { invite, name, email: `${name}.${++mails}@example.com`, key: K("a") }, o);
/* signing up with a code: in, but only as far as setting up MFA */
async function join(who, invite, name = who.name) {
  const r = await post(who, "signup", { invite, name, email: name + "@example.com", key: K("a") });
  assert.equal(r.status, 200, JSON.stringify(r.j)); assert.deepEqual(r.j, { stage: "enroll" });
  await enroll(W, who); return who;
}
const make = async (label = "Someone") => { const r = await post(owner, "invite", { label }); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j; };
const open = async () => (await get(owner, "invites")).j.invites.filter((x) => !x.used && x.exp > Date.now() / 1000);
const SENT = { sent: true };
/* a code that is typed but wrong does nothing at all: refused, and nothing is saved */
const NOPE = { error: "That invite code isn’t right." };
const pending = (n) => db.prepare("SELECT status FROM users WHERE name=?").get(n)?.status;

/* ---------- the owner is the first account made with INVITE_CODE ---------- */
const owner = { name: "owner" }, second = { name: "second" };
await join(owner, BOOT);
wait(1);
await join(second, BOOT);
assert.equal((await get(owner, "me")).j.owner, true); assert.equal((await get(second, "me")).j.owner, false);
assert.equal((await get({}, "me")).j.owner, false);
assert.deepEqual(db.prepare("SELECT name,role FROM users ORDER BY made").all().map((x) => [x.name, x.role]), [["owner", "owner"], ["second", "user"]]);
step("the first account made with INVITE_CODE is the owner; INVITE_CODE then still lets someone skip the wait, never as a second owner");

assert.equal((await get({}, "me")).j.live, false); assert.equal((await get(owner, "me")).j.live, true);
step("someone signed out isn't told whether seats.aero is set up");

/* ---------- only the owner, checked on the server every time ---------- */
for (const [m, p, b] of [["POST", "invite", { label: "x" }], ["GET", "invites"], ["POST", "invite/revoke", { id: "a".repeat(16) }]]) {
  assert.equal((await call(env, {}, m, p, b)).status, 401, p);
  assert.equal((await call(env, { cookie: "__Host-pointshogger=" + "a".repeat(64) }, m, p, b)).status, 401, p);
  assert.equal((await call(env, second, m, p, b)).status, 403, p);
}
const half = {};
assert.equal((await post(half, "login", { name: "owner", key: K("a") })).j.stage, "code");
assert.equal((await post(half, "invite", { label: "x" })).status, 401); assert.equal((await get(half, "invites")).status, 401);
assert.equal((await get(half, "me")).j.owner, false);
assert.equal((await get(owner, "invites")).j.invites.length, 0);
step("signed out gets 401, half signed in gets 401, anyone but the owner gets 403");

/* ---------- a code is shown once, and only its fingerprint is kept ---------- */
const one = await make("Mum");
assert.match(one.code, CODE); assert.match(one.id, /^[a-z2-7]{16}$/);
assert.ok(Math.abs(one.exp - one.made - 7 * DAY) < 2, "a code lasts 7 days");
const plain = one.code.replace(/-/g, ""), forms = [one.code, plain, plain.toLowerCase(), one.code.toLowerCase()];
const rows = db.prepare("SELECT * FROM invites").all();
assert.equal(rows.length, 1); assert.match(rows[0].hash, /^[0-9a-f]{64}$/);
for (const r of rows) for (const v of Object.values(r)) for (const f of forms) assert.ok(!String(v).includes(f), "the code itself is in the database");
const list = await get(owner, "invites");
assert.deepEqual(Object.keys(list.j.invites[0]).sort(), ["exp", "id", "label", "made", "used"]);
assert.equal(list.j.invites[0].label, "Mum"); assert.equal(list.j.invites[0].used, false);
for (const r of [list, await get(owner, "me"), await get(owner, "data"), await get(second, "me")]) for (const f of forms) assert.ok(!r.text.includes(f), "a code was sent again");
step("a code is about 119 bits, shown once, never listed, and only a fingerprint is stored");

const many = new Set(); for (let i = 0; i < 4; i++) { const x = await make("Batch " + i); many.add(x.code); await post(owner, "invite/revoke", { id: x.id }); }
assert.equal(many.size, 4); for (const c of many) assert.ok(!/[01ILO]/.test(c));
step("codes are all different and leave out 0, 1, I, L and O");

/* ---------- the label ---------- */
assert.equal((await post(owner, "invite", { label: "" })).status, 400);
assert.equal((await post(owner, "invite", { label: "   " })).status, 400);
assert.equal((await post(owner, "invite", { label: "x".repeat(41) })).status, 400);
assert.equal((await post(owner, "invite", {})).status, 400);
const odd = await make("<b>Dad</b>‮\u0007  \"x\"");
assert.equal(odd.label, "<b>Dad</b> \"x\""); await post(owner, "invite/revoke", { id: odd.id });
const forty = await make("y".repeat(40)); assert.equal(forty.label.length, 40); await post(owner, "invite/revoke", { id: forty.id });
step("a label is 1 to 40 characters of plain text, with hidden control characters taken out (the page shows it as text)");

/* ---------- signing up with a code ---------- */
const wrong = await signup(["ABCD", "EFGH", "JKMN", "PQRS", "TUVW", "XYZ2"].join("-"), "wrong1");
assert.deepEqual([wrong.status, wrong.j, wrong.set], [403, NOPE, null]);
assert.equal(pending("wrong1"), undefined, "a wrong code saved something");
const junk = await signup("not a code at all", "wrong2");
assert.deepEqual([junk.status, junk.j, junk.set], [wrong.status, wrong.j, null]);
{ /* a flood of wrong codes can't fill the database: no users, no requests, no log lines, no sessions, no invites change */
  const count = () => JSON.stringify(["users", "events", "sessions", "invites", "data", "caps"].map((t) => db.prepare("SELECT COUNT(*) n FROM " + t).get().n));
  const before = count();
  for (let i = 0; i < 4; i++) assert.equal((await signup("wrong code number " + i, "flood" + i)).status, 403);
  assert.equal(count(), before, "wrong codes changed the database");
}
step("typing a wrong invite code does nothing at all: nothing saved anywhere");
const guest1 = { name: "guest1" };
const lower = await post(guest1, "signup", { invite: " " + plain.toLowerCase().match(/.{4}/g).join(" ") + " ", name: "guest1", email: "Guest1@Example.com", key: K("a") });
assert.deepEqual([lower.status, lower.j], [200, { stage: "enroll" }]);
assert.equal(db.prepare("SELECT email FROM users WHERE name='guest1'").get().email, "guest1@example.com");
assert.equal((await get(guest1, "data")).status, 401, "nothing works before MFA is set up");
await enroll(W, guest1); assert.equal((await get(guest1, "data")).status, 200);
const used = await signup(one.code, "wrong3");
assert.deepEqual([used.status, used.j, used.set], [wrong.status, wrong.j, null], "a used code must get the same answer as a wrong one");
assert.equal((await get(owner, "invites")).j.invites.find((x) => x.id === one.id).used, true);
assert.equal((await post(owner, "invite/revoke", { id: one.id })).status, 404);
step("a code works once, in small letters and with spaces too; a wrong or used one becomes a plain request, with the same answer and no sign-in");

const race = await make("Race");
const both = await Promise.all(["race1", "race2", "race3"].map((n) => signup(race.code, n)));
assert.equal(both.filter((r) => r.j.stage === "enroll").length, 1, "one code let in more than one person");
for (const r of both.filter((r) => !r.j.stage)) assert.deepEqual([r.status, r.j, r.set], [403, NOPE, null]);
step("three people sending one code at the same moment: only one gets in");
/* people waiting count towards the 10 accounts: clear the ones this test made */
const clearWaiting = () => db.prepare("DELETE FROM users WHERE status='pending'").run();
clearWaiting();

const taken = await make("Taken");
assert.equal((await signup(taken.code, "second")).status, 409);
assert.equal((await post({}, "signup", { invite: taken.code, name: "fresh1", email: "second@example.com", key: K("a") })).status, 409, "an email already used");
assert.equal((await open()).some((x) => x.id === taken.id), true, "the code wasn't put back");
assert.equal((await signup(taken.code, "Bad Name!")).status, 400);
assert.equal((await post({}, "signup", { invite: taken.code, name: "fresh2", email: "not an email", key: K("a") })).status, 400);
{ const g3 = await signup(taken.code, "guest3"); assert.equal(g3.j.stage, "enroll", JSON.stringify(g3.j)); }
step("a username or email that's taken (or not allowed) doesn't use up the code");

/* ---------- expiry and revoking ---------- */
const late = await make("Late"), early = await make("Early");
wait(7 * DAY - 5);
{ const g4 = await signup(early.code, "guest4"); assert.equal(g4.j.stage, "enroll", JSON.stringify(g4.j)); }
wait(10);
const expired = await signup(late.code, "wrong5");
assert.deepEqual([expired.status, expired.j, expired.set], [wrong.status, wrong.j, null], "an expired code must get the same answer as a wrong one");
assert.equal((await open()).some((x) => x.id === late.id), false);
step("a code works until 7 days are up, then gets the same answer as a wrong one");

const gone = await make("Gone");
assert.equal((await post(owner, "invite/revoke", { id: gone.id })).status, 200);
const revoked = await signup(gone.code, "wrong6");
assert.deepEqual([revoked.status, revoked.j, revoked.set], [wrong.status, wrong.j, null]);
assert.equal((await post(owner, "invite/revoke", { id: gone.id })).status, 404);
for (const id of ["", "short", "A".repeat(16), "a".repeat(17), gone.code]) assert.equal((await post(owner, "invite/revoke", { id })).status, 400, id);
assert.equal((await get(owner, "invites")).j.invites.some((x) => x.id === gone.id), false);
step("a revoked code stops working, and revoking needs the invite's public id, not the code");

/* ---------- limits ---------- */
wait(2 * HOUR);
const made = [];
for (let i = 0; i < 10; i++) made.push(await make("Cap " + i));
const eleventh = await post(owner, "invite", { label: "Too many" });
assert.equal(eleventh.status, 409); assert.match(eleventh.j.error, /10 open/);
await post(owner, "invite/revoke", { id: made.pop().id });
made.push(await make("Cap again"));
step("at most 10 open invites at a time");
for (const x of made) await post(owner, "invite/revoke", { id: x.id });
for (let i = 0; i < 8; i++) { const x = await make("Hour " + i); await post(owner, "invite/revoke", { id: x.id }); }
assert.equal((await post(owner, "invite", { label: "Twenty-first" })).status, 429);
wait(HOUR + 1); await post(owner, "invite/revoke", { id: (await make("Next hour")).id });
step("at most 20 invite codes an hour");

wait(2 * HOUR);
for (let i = 0; i < 60; i++) assert.notEqual((await signup("nope", "ab", { ip: "172.16.1." + i })).status, 429, "attempt " + i);
assert.equal((await signup("nope", "ab", { ip: "172.16.2.1" })).status, 429);
step("at most 60 sign-up tries an hour across every internet address");
wait(2 * HOUR);
for (let i = 0; i < 10; i++) assert.notEqual((await signup("nope", "ab", { ip: "172.16.3.1" })).status, 429);
assert.equal((await signup("nope", "ab", { ip: "172.16.3.1" })).status, 429);
step("still at most 10 sign-up tries an hour from one address");

/* ---------- without INVITE_CODE, and the user cap ---------- */
wait(2 * HOUR);
const shutCall = (invite, name) => call(shut, {}, "POST", "signup", { invite, name, email: name + "@example.com", key: K("c") });
const owners = () => db.prepare("SELECT COUNT(*) n FROM users WHERE role='owner'").get().n;
clearWaiting();
const closed = await shutCall(BOOT, "guest6");
assert.deepEqual([closed.status, closed.j, closed.set], [403, NOPE, null], "without INVITE_CODE its old value must not let anyone in");
assert.equal(pending("guest6"), undefined); assert.equal(owners(), 1);
const after = await make("After");
assert.equal((await shutCall(after.code, "guest7")).j.stage, "enroll");
assert.equal(owners(), 1);
step("with INVITE_CODE removed, its old value is only a request; an invite still works; there is only ever one owner");

const users = () => db.prepare("SELECT COUNT(*) n FROM users").get().n;
while (users() < 10) assert.equal((await post({}, "signup", { invite: BOOT, name: "fill" + users(), email: `fill${users()}@example.com`, key: K("a") })).j.stage, "enroll");
const capped = await make("Capped");
assert.equal((await signup(capped.code, "eleventh")).status, 409);
assert.equal((await open()).some((x) => x.id === capped.id), true, "a refused sign-up used up the code");
await post(owner, "invite/revoke", { id: capped.id });
step("still at most 10 accounts (people waiting count too), and a refused sign-up keeps the code");

/* ---------- cleanup ---------- */
const keep = await make("Keep");
db.prepare("INSERT INTO invites(id,hash,label,made,exp,used,by) VALUES(?,?,?,?,?,?,?)").run("oldusedaaaaaaaaa", "1".repeat(64), "Old used", 0, 7 * DAY, DAY, "x");
db.prepare("INSERT INTO invites(id,hash,label,made,exp,used,by) VALUES(?,?,?,?,?,?,?)").run("oldexpiredaaaaaa", "2".repeat(64), "Old expired", 0, 7 * DAY, null, "x");
const t = Math.floor(Date.now() / 1000);
db.prepare("INSERT INTO invites(id,hash,label,made,exp,used,by) VALUES(?,?,?,?,?,?,?)").run("recentusedaaaaaa", "3".repeat(64), "Recent used", t - 3 * DAY, t + 4 * DAY, t - DAY, "x");
db.prepare("INSERT INTO invites(id,hash,label,made,exp,used,by) VALUES(?,?,?,?,?,?,?)").run("recentexpiredaaa", "4".repeat(64), "Recent expired", t - 20 * DAY, t - 13 * DAY, null, "x");
assert.equal((await post({}, "login", { name: "second", key: K("a") })).status, 200);
const left = db.prepare("SELECT id FROM invites").all().map((x) => x.id);
assert.ok(!left.includes("oldusedaaaaaaaaa") && !left.includes("oldexpiredaaaaaa"), "old invites were kept");
for (const id of ["recentusedaaaaaa", "recentexpiredaaa", keep.id]) assert.ok(left.includes(id), id + " was removed too soon");
step("invites used or expired over 30 days ago are removed at the next sign-in");

/* ---------- a public website's basics ---------- */
const me = await get({}, "me");
assert.equal(me.headers.get("x-robots-tag"), "noindex, nofollow");
assert.equal((await post({}, "login", undefined, { raw: JSON.stringify({ name: "owner", key: K("a"), pad: "x".repeat(20000) }) })).status, 413);
assert.equal((await post(owner, "invite", undefined, { raw: JSON.stringify({ label: "x", pad: "x".repeat(20000) }) })).status, 413);
assert.equal((await post(owner, "data", { ver: (await get(owner, "data")).j.ver, data: { pad: "x".repeat(100000) } })).status, 200);
step("search engines are told to stay away, and only saved data may be a big request");

const nobody = await post({}, "login", { name: "nobody", key: K("a") }), badpw = await post({}, "login", { name: "owner", key: K("f") });
assert.deepEqual([nobody.status, nobody.j], [badpw.status, badpw.j]);
step("a wrong password and an unknown username get the same answer");
console.log("\nInvite codes: all checks passed.");
