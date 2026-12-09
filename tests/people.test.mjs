// Asking to join, the owner approving on the People page, the one-time code, required MFA, the lock on the files,
// the log and the email to the owner. The real server code, on a database in memory, a clock the test moves and a pretend inbox.
// Run: node tests/people.test.mjs
import assert from "node:assert/strict";
import { world, wait, enroll, code, inbox, ALERT, K, step, HOUR, DAY } from "./lib/d1.mjs";
import { PUBLIC } from "../worker.js";

const files = { fetch: async (req) => new Response("file " + new URL(req.url).pathname, { headers: { "Content-Type": "text/plain" } }) };
const W = world({ ASSETS: files }), { db, env, call, post, get } = W;
/* the live database already has a log from before banned emails existed: the new parts must be added to it without losing a line */
db.exec(`CREATE TABLE events(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,kind TEXT NOT NULL,uid TEXT,name TEXT,by TEXT,tag TEXT,country TEXT,note TEXT);
  CREATE TRIGGER events_no_edit BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'the log can''t be changed'); END;
  CREATE TRIGGER events_no_delete BEFORE DELETE ON events WHEN old.at>CAST(strftime('%s','now') AS INTEGER)-${90 * DAY} BEGIN SELECT RAISE(ABORT,'the log can''t be changed'); END;
  INSERT INTO events(at,kind,name) VALUES(${Math.floor(Date.now() / 1000)},'signed-in','from before');`);
const SENT = { sent: true };
const ask = (name, o = {}, extra = {}) => post({}, "signup", { name, email: (o.email ?? name + "@example.com"), key: K(o.key ?? "b"), ...extra }, o);
const status = (n) => db.prepare("SELECT status FROM users WHERE name=?").get(n)?.status;
const idOf = (n) => db.prepare("SELECT id FROM users WHERE name=?").get(n).id;
const everything = () => JSON.stringify(["users", "sessions", "invites", "events", "tries", "caps", "banned"].map((t) => db.prepare("SELECT * FROM " + t).all()));
const page = (who, path) => call(env, who, "GET", path, undefined, { page: true });

/* ---------- the owner ---------- */
const owner = { name: "boss" };
assert.deepEqual((await post(owner, "signup", { invite: env.INVITE_CODE, name: "boss", email: "boss@example.com", key: K("a") })).j, { stage: "enroll" });
for (const p of ["data", "calls", "people", "invites", "log"]) assert.equal((await get(owner, p)).status, 401, p);
await enroll(W, owner);
assert.equal((await get(owner, "me")).j.owner, true);
step("the owner is made with INVITE_CODE and must set up MFA before anything opens");
assert.equal(db.prepare("SELECT COUNT(*) n FROM events WHERE name='from before' AND email IS NULL").get().n, 1, "the old log lost a line, or got no email column");
assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name='banned'").get(), "no list of banned emails");
step("an existing database gets the new parts added, and keeps its log");

/* ---------- asking to join: always the same answer, never a sign-in ---------- */
inbox.length = 0;
const first = await ask("friend", { ip: "1.1.1.1" });
assert.deepEqual([first.status, first.j, first.set], [200, SENT, null]);
assert.equal(status("friend"), "pending");
assert.equal(inbox.length, 1); const mail = inbox[0];
/* from a domain Cloudflare can really send from: example.com's mail is elsewhere, so mail "from" it never left */
assert.equal(mail.from, "pointshogger@example.net"); assert.match(mail.raw, /^From: PointsHogger <pointshogger@example\.net>\r$/m);
assert.equal(mail.to, "owner@example.com"); assert.match(mail.raw, /^To: owner@example\.com\r$/m);
assert.match(mail.raw, /friend asked to join PointsHogger at \d{4}-\d\d-\d\d \d\d:\d\d UTC/); assert.match(mail.raw, /https:\/\/pointshogger\.example\.com\/#people/);
assert.match(mail.raw, /can't approve anyone/);
assert.ok(!mail.raw.includes("friend@example.com") && !mail.raw.includes(K("b")) && !/[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){5}/.test(mail.raw), "the email carries only the name, the time and the link");
assert.ok(!/approve\?|token=|[?&]id=/.test(mail.raw), "nothing in the email approves by itself");
step("asking to join saves a request, signs nobody in, and emails the owner only the name, the time and the People link");

const takenName = await ask("friend", { email: "other@example.com" }), takenMail = await ask("someone", { email: "friend@example.com" });
const bot = await ask("robot", {}, { website: "http://spam.example" });
for (const r of [takenName, takenMail, bot]) assert.deepEqual([r.status, r.j, r.set], [200, SENT, null]);
assert.equal(status("someone"), undefined); assert.equal(status("robot"), undefined);
assert.equal((await ask("Bad Name!")).status, 400); assert.equal((await ask("okname", { email: "nope" })).status, 400);
assert.equal((await ask("okname", { email: "a@b.co\r\nBcc: x@y.z" })).status, 400);
step("a taken username, a taken email and a bot get the very same answer; bad shapes are refused");

/* ---------- caps: 3 a day from one network, 5 waiting, 10 accounts ---------- */
for (const n of ["two", "three"]) await ask(n, { ip: "1.1.1.1" });
const fourth = await ask("four", { ip: "1.1.1.1" });
assert.deepEqual([fourth.j, fourth.set], [SENT, null]); assert.equal(status("four"), undefined);
for (const n of ["five", "six"]) await ask(n);
assert.equal(db.prepare("SELECT COUNT(*) n FROM users WHERE status='pending'").get().n, 5);
const full = await ask("seven");
assert.deepEqual([full.j, full.set], [SENT, null]); assert.equal(status("seven"), undefined);
step("at most 3 requests a day from one network and 5 waiting at once; past that, the same answer and nothing saved");

/* ---------- the owner's inbox can't be flooded ---------- */
assert.equal(inbox.length, 3 + 1, "3 emails an hour, then one saying more are waiting");
assert.match(inbox[3].raw, /more people are waiting/i);
wait(HOUR + 5); inbox.length = 0;
assert.equal((await post(owner, "people/deny", { id: idOf("six") })).status, 200);
ALERT.fail = true;
const down = await ask("eight");
assert.deepEqual([down.status, down.j], [200, SENT]); ALERT.fail = false;
assert.equal(inbox.length, 0); assert.equal(status("eight"), "pending", "the request is saved even when the email fails");
step("at most 3 emails an hour, then one summary; when sending fails, asking still works");

/* ---------- waiting, approved, revoked: nothing opens ---------- */
const ROUTES = [["GET", "data"], ["POST", "data"], ["GET", "calls"], ["POST", "calls"], ["GET", "where"], ["POST", "password"], ["GET", "search?from=LAX&to=LHR"], ["GET", "reach?from=LAX"],
  ["POST", "recheck"], ["GET", "trip?id=AAAAAAAAAAAA"], ["GET", "alerts"], ["GET", "hotels"], ["GET", "people"], ["GET", "log"], ["POST", "people/approve"], ["POST", "invite"], ["POST", "mfa"], ["POST", "mfa/confirm"], ["POST", "activate"]];
const shut = async (who, allowed = []) => { for (const [m, p] of ROUTES) if (!allowed.includes(m + " " + p)) assert.equal((await call(env, who, m, p, m === "POST" ? {} : undefined)).status, 401, `${m} ${p}`); };
/* a failed sign-in never says why: a wrong password, a name that doesn't exist, and a RIGHT password on an account still waiting all get the very same answer, so nobody can use it to check a password */
const SAME = "Wrong username or password, or not approved yet.";
const fails = [await post({}, "login", { name: "friend", key: K("b") }), await post({}, "login", { name: "friend", key: K("c") }), await post({}, "login", { name: "nobody-here", key: K("b") })];
for (const r of fails) assert.deepEqual([r.status, r.j.error, r.set], [401, SAME, null]);
await shut({ cookie: "__Host-pointshogger=" + "a".repeat(64) });
step("someone waiting can't sign in (only the right password hears “not approved yet”), and nothing opens without a full sign-in");

/* ---------- approving needs the owner, signed in, with a fresh MFA code ---------- */
const friendId = idOf("friend");
const other = { name: "five" };
for (const who of [{}, { cookie: "__Host-pointshogger=" + "b".repeat(64) }]) assert.equal((await post(who, "people/approve", { id: friendId })).status, 401);
const halfOwner = {}; assert.equal((await post(halfOwner, "login", { name: "boss", key: K("a") })).j.stage, "code");
assert.equal((await post(halfOwner, "people/approve", { id: friendId })).status, 401);
assert.equal((await get(halfOwner, "people")).status, 401);
const noCode = await post(owner, "people/approve", { id: friendId });
assert.deepEqual([noCode.status, status("friend")], [403, "pending"]);
assert.equal((await post(owner, "people/approve", { id: friendId, code: "000000" })).status, 403);
assert.equal(status("friend"), "pending");
const list = await get(owner, "people");
assert.equal(list.j.unlocked, false); assert.deepEqual(list.j.waiting.map((u) => u.name), ["friend", "two", "three", "five", "eight"]);
const ok = await post(owner, "people/approve", { id: friendId, code: await code(owner) });
assert.equal(ok.status, 200, JSON.stringify(ok.j)); assert.match(ok.j.code, /^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){5}$/); assert.equal(ok.j.to, "friend@example.com");
assert.equal(status("friend"), "approved"); assert.equal((await get(owner, "people")).j.unlocked, true);
const access = ok.j.code;
assert.ok(!everything().includes(access) && !everything().includes(access.replace(/-/g, "")), "the code is stored in the clear");
assert.ok(!everything().includes(K("b")) && !everything().includes(K("a")), "a password is stored in the clear");
assert.ok(!everything().includes("1.1.1.1"), "an internet address is stored");
assert.equal((await post(owner, "people/approve", { id: friendId })).status, 409);
step("approving: not signed out, not half signed in, not without a fresh MFA code; then a one-time code shown once, stored only as a fingerprint");

/* ---------- the one-time code ---------- */
const friend = { name: "friend" };
assert.deepEqual((await post(friend, "login", { name: "friend", key: K("b") })).j, { stage: "gate" });
await shut(friend, ["POST activate"]);
{ const r = await post({}, "signup", { invite: access, name: "thief", email: "thief@example.com", key: K("d") }); assert.deepEqual([r.status, r.j.stage, r.j.error], [403, undefined, "That invite code isn’t right."], "a person's code must never work as an invite"); }
assert.equal(status("thief"), undefined, "a wrong code saves nothing: no account and no request");
// another approved person can't use it
const fiveId = idOf("five"), fiveCode = (await post(owner, "people/approve", { id: fiveId })).j.code;
assert.ok(fiveCode, "within 10 minutes no new MFA code is needed");
const five = {}; assert.equal((await post(five, "login", { name: "five", key: K("b") })).j.stage, "gate");
assert.equal((await post(five, "activate", { code: access })).status, 403);
for (let i = 0; i < 3; i++) assert.equal((await post(friend, "activate", { code: fiveCode })).status, 403);
assert.match((await post(friend, "activate", { code: "nonsense" })).j.error, /isn’t right/);
const good = await post(friend, "activate", { code: access.toLowerCase().replace(/-/g, " ") });
assert.deepEqual([good.status, good.j], [200, { stage: "enroll" }]);
assert.equal(status("friend"), "active");
await shut(friend, ["POST mfa", "POST mfa/confirm"]);
await enroll(W, friend);
assert.equal((await get(friend, "data")).status, 200);
assert.equal((await get(friend, "me")).j.owner, false);
step("the code needs that person's password first, works once for that person only, never as an invite; then MFA, then the app");

for (let i = 0; i < 5; i++) assert.equal((await post(five, "activate", { code: access })).status, 403);
const dead = await post(five, "activate", { code: fiveCode });
assert.deepEqual([dead.status, dead.j.error], [403, "That code no longer works. Ask for a new one."]);
assert.equal(status("five"), "approved");
wait(11 * 60);
assert.equal((await post(owner, "people/code", { id: fiveId })).status, 403, "after 10 minutes a fresh code is needed again");
const again = await post(owner, "people/code", { id: fiveId, code: await code(owner) });
assert.equal(again.status, 200);
const five2 = {}; await post(five2, "login", { name: "five", key: K("b") });
wait(7 * DAY + 60);
const five3 = {}; await post(five3, "login", { name: "five", key: K("b") });
assert.equal((await post(five3, "activate", { code: again.j.code })).status, 403, "a code is dead after 7 days");
step("5 wrong tries end a code, a new code replaces the old, and every code ends after 7 days");

/* ---------- searches: only the admin sets them, for anyone, its own account included ---------- */
let c = (await get(friend, "calls")).j;
assert.deepEqual([c.max, c.hotels], [30, 10], "a new person gets 30 flight and 10 hotel searches a day");
for (const max of [900, 100, 30, 10]) assert.equal((await post(friend, "calls", { max })).status, 403, "a person changed their own limit to " + max);
for (const max of [900, 200, 10]) assert.equal((await post(owner, "calls", { max })).status, 403, "the admin changed its own limit from Settings to " + max);
assert.deepEqual([(await get(friend, "calls")).j.max, (await get(owner, "calls")).j.max], [30, 450]);
assert.equal((await post(friend, "people/cap", { id: friendId, flights: 900, hotels: 60 })).status, 403);
assert.equal((await post(owner, "people/cap", { id: friendId, flights: 100, hotels: 30 })).status, 403, "changing searches needs a fresh code");
assert.equal((await post(owner, "people/cap", { id: friendId, flights: 100, hotels: 30, code: await code(owner) })).status, 200);
assert.equal((await post(owner, "people/cap", { id: friendId, flights: 9000, hotels: 30 })).status, 400);
c = (await get(friend, "calls")).j; assert.deepEqual([c.max, c.hotels], [100, 30]);
/* someone who lowered their own limit before this change isn't stuck below what the admin sets */
db.prepare("UPDATE caps SET max=10 WHERE uid=?").run(friendId);
assert.equal((await get(friend, "calls")).j.max, 100, "an old choice of the person's own still counts");
await post(owner, "people/cap", { id: friendId, flights: 50, hotels: 5 });
c = (await get(friend, "calls")).j; assert.deepEqual([c.max, c.hotels], [50, 5]);
/* the admin's own: 450 flight and 60 hotel searches to start, changed on People like anyone's, with the same fresh code */
c = (await get(owner, "calls")).j; assert.deepEqual([c.max, c.hotels], [450, 60]);
assert.equal((await post(owner, "people/cap", { id: idOf("boss"), flights: 900, hotels: 30 })).status, 200);
c = (await get(owner, "calls")).j; assert.deepEqual([c.max, c.hotels], [900, 30]);
assert.equal((await get(owner, "people")).j.people.find((u) => u.owner).max, 900);
/* the admin's own choice from Settings, made before this change, stays its limit until it is changed on People */
db.prepare("UPDATE caps SET max=200,top=NULL WHERE uid=?").run(idOf("boss"));
assert.equal((await get(owner, "calls")).j.max, 200);
await post(owner, "people/cap", { id: idOf("boss"), flights: 450, hotels: 60 });
assert.equal((await get(owner, "calls")).j.max, 450);
assert.ok(db.prepare("SELECT 1 FROM events WHERE kind='limits' AND uid=? AND by='boss'").get(idOf("boss")), "the admin's own limit change isn't logged");
step("nobody changes their own limit, the admin included; the admin sets anyone's on People, its own too, with a fresh code");

/* ---------- revoke, restore, reset MFA, delete ---------- */
const friendPhone = { ...friend };
wait(11 * 60);
assert.equal((await post(owner, "people/revoke", { id: friendId })).status, 403);
assert.equal((await post(owner, "people/revoke", { id: friendId, code: await code(owner) })).status, 200);
assert.equal((await get(friendPhone, "data")).status, 401, "a revoked person is out on the very next request");
assert.equal(db.prepare("SELECT COUNT(*) n FROM sessions WHERE uid=?").get(friendId).n, 0);
{ const r = await post({}, "login", { name: "friend", key: K("b") }); assert.deepEqual([r.status, r.j.error, r.set], [401, "Wrong username or password, or not approved yet.", null], "an account with access taken away answers exactly like a wrong password"); }
assert.equal((await post(owner, "people/restore", { id: friendId })).status, 200);
const back = {}; assert.equal((await post(back, "login", { name: "friend", key: K("b") })).j.stage, "code");
friend.cookie = back.cookie;
assert.equal((await post(friend, "code", { code: await code(friend) })).status, 200);
assert.equal((await get(friend, "data")).status, 200);
step("taking access away signs the person out everywhere at once; giving it back lets them in with their own MFA");

await post(friend, "data", { ver: 0, data: { points: { chase: 4242 } } });
const reset = await post(owner, "people/mfa", { id: friendId });
assert.equal(reset.status, 200); assert.ok(reset.j.code);
assert.equal((await get(friend, "data")).status, 401);
const lost = {}; assert.equal((await post(lost, "login", { name: "friend", key: K("b") })).j.stage, "gate");
assert.equal((await post(lost, "activate", { code: reset.j.code })).j.stage, "enroll");
await enroll(W, lost);
assert.equal((await get(lost, "data")).j.data.points.chase, 4242);
step("resetting someone's MFA signs them out, gives a new code, and keeps their saved data");

for (const p of ["revoke", "delete", "mfa", "ban"]) assert.equal((await post(owner, "people/" + p, { id: idOf("boss") })).status, 403, p);
assert.equal((await post(owner, "people/deny", { id: idOf("two") })).status, 200);
assert.equal(status("two"), undefined);
assert.deepEqual((await ask("two", { ip: "2.2.2.2" })).j, SENT); assert.equal(status("two"), "pending", "a denied name can ask again");
await post(owner, "people/revoke", { id: idOf("five") });
assert.equal((await post(owner, "people/delete", { id: idOf("five") })).status, 200);
assert.equal(status("five"), undefined);
assert.equal(db.prepare("SELECT COUNT(*) n FROM events WHERE name='five'").get().n > 0, true, "the log keeps its lines");
step("the owner can't revoke, delete, reset or ban itself; deny frees the name; delete removes the account but not the log");

/* ---------- only one owner, ever ---------- */
const late = { name: "late" };
assert.equal((await post(late, "signup", { invite: env.INVITE_CODE, name: "late", email: "late@example.com", key: K("e") })).j.stage, "enroll");
assert.equal(db.prepare("SELECT role FROM users WHERE name='late'").get().role, "user");
assert.throws(() => db.prepare("UPDATE users SET role='owner' WHERE name='late'").run(), /UNIQUE/);
assert.equal((await post(owner, "mfa/off", {})).status, 404, "MFA can't be turned off");
assert.equal((await post(owner, "mfa", {})).status, 401, "MFA set-up is only for someone who hasn't got it yet");
step("INVITE_CODE never makes a second owner (the database refuses one too), and MFA can't be turned off");

/* ---------- requests nobody answers go after 14 days ---------- */
assert.equal(status("three"), "pending");
wait(15 * DAY);
await post({}, "login", { name: "boss", key: K("a") });
assert.equal(status("three"), undefined);
assert.ok(db.prepare("SELECT 1 FROM events WHERE kind='expired' AND name='three' AND email='three@example.com'").get(), "an expired request leaves no line in the log");
step("a request nobody answers is removed after 14 days, and the log says so");

/* ---------- banning an email ---------- */
const owner2 = {}; await post(owner2, "login", { name: "boss", key: K("a") }); await post(owner2, "code", { code: await code(owner) }); Object.assign(owner, { cookie: owner2.cookie });
const invite = async () => (await post(owner, "invite", { label: "someone" })).j.code;
const mate = { name: "mate" };
assert.equal((await post(mate, "signup", { invite: await invite(), name: "mate", email: "mate@example.com", key: K("d") })).status, 200); await enroll(W, mate);
assert.deepEqual((await ask("pest", { email: "Pest@Example.com", ip: "3.3.3.3" })).j, SENT); assert.equal(status("pest"), "pending");
const pestId = idOf("pest"), mateId = idOf("mate");
for (const who of [{}, halfOwner]) assert.equal((await post(who, "people/ban", { id: pestId })).status, 401);
for (const [p, b] of [["people/ban", { id: pestId }], ["people/unban", { email: "x@example.com" }]]) assert.equal((await post(mate, p, { ...b, code: await code(mate) })).status, 403, p);
assert.equal((await call(env, mate, "GET", "people/log?id=" + mateId)).status, 403);
assert.equal((await post(owner, "people/ban", { id: pestId })).status, 403, "banning needs a fresh code");
assert.equal(status("pest"), "pending");
const banPest = await post(owner, "people/ban", { id: pestId, code: await code(owner) });
assert.equal(banPest.status, 200, JSON.stringify(banPest.j)); assert.deepEqual([banPest.j.to, banPest.j.name], ["pest@example.com", "pest"]);
assert.equal(status("pest"), undefined, "the waiting request is still there");
assert.deepEqual((await get(owner, "people")).j.bans.map((x) => x.email), ["pest@example.com"]);
step("banning needs the admin, signed in, with a fresh code; banning a waiting request drops it");

/* the same answers as before, and nothing saved: asking, a good invite code (not used up), a wrong one */
const before = (await ask("pest2", { email: " PEST@example.COM ", ip: "3.3.3.4" })); assert.deepEqual([before.status, before.j, before.set], [200, SENT, null]);
assert.equal(status("pest2"), undefined);
assert.ok(db.prepare("SELECT 1 FROM events WHERE kind='request-dropped' AND name='pest2' AND email='pest@example.com' AND note LIKE '%banned%'").get(), "the admin can't see the banned email was turned away");
const goodCode = await invite();
const taken = await post({}, "signup", { invite: goodCode, name: "newname", email: "mate@example.com", key: K("e") });
const banned = await post({}, "signup", { invite: goodCode, name: "newname", email: "pest@example.com", key: K("e") });
assert.deepEqual([banned.status, banned.j, banned.set], [taken.status, taken.j, taken.set], "a banned email gets a different answer from a taken one");
assert.equal(banned.status, 409);
/* a wrong code still saves nothing at all: only the flood counters move */
const saved = () => everything().replace(/\{"k":"signup(?:s|:[^"]*)"[^}]*\},?/g, "");
const wrongBefore = saved();
const wrong = await post({}, "signup", { invite: "Z".repeat(24), name: "newname", email: "pest@example.com", key: K("e") });
assert.deepEqual([wrong.status, wrong.j], [403, { error: "That invite code isn’t right." }]);
assert.equal(saved(), wrongBefore, "a wrong invite code saved something");
const after = await post({ name: "fresh" }, "signup", { invite: goodCode, name: "fresh", email: "fresh@example.com", key: K("f") });
assert.equal(after.status, 200, "the good invite code was used up by the banned email");
step("a banned email gets the same answers as before: asking says sent and saves nothing, a good code says can't be used and isn't used up");

/* typed in any case or with spaces; out at once; giving access back waits for unbanning */
const mateOther = { ...mate };
const banMate = await post(owner, "people/ban", { email: "  MATE@Example.com " });
assert.equal(banMate.status, 200); assert.deepEqual([banMate.j.to, banMate.j.name], ["mate@example.com", "mate"]);
assert.equal(status("mate"), "revoked");
assert.equal((await get(mateOther, "data")).status, 401, "a banned person is out on the very next request");
assert.equal(db.prepare("SELECT COUNT(*) n FROM sessions WHERE uid=?").get(mateId).n, 0);
{ const r = await post({}, "login", { name: "mate", key: K("d") }); assert.deepEqual([r.status, r.j.error, r.set], [401, SAME, null]); }
assert.equal((await post(owner, "people/restore", { id: mateId })).status, 409, "access was given back to a banned email");
assert.equal(status("mate"), "revoked");
assert.equal((await post(owner, "people/ban", { email: "mate@example.com" })).status, 200, "banning twice isn't an error");
assert.equal((await get(owner, "people")).j.bans.length, 2);
assert.equal((await get(owner, "people")).j.people.find((u) => u.name === "mate").banned, true);
step("banning a typed email, in any case and with spaces, takes access away at once; access can't be given back while it is banned");

/* never the admin's own address or account */
for (const e of ["boss@example.com", " BOSS@Example.COM", "boss@EXAMPLE.com  "]) assert.equal((await post(owner, "people/ban", { email: e })).status, 403, e);
assert.equal((await post(owner, "people/ban", { id: idOf("boss") })).status, 403);
assert.equal(db.prepare("SELECT COUNT(*) n FROM banned WHERE email LIKE 'boss%'").get().n, 0);
assert.equal((await get(owner, "people")).status, 200, "the admin was locked out");
for (const e of ["", "nope", "a@b", "x@y.z\r\nBcc: a@b.co", "a,b@example.com"]) assert.equal((await post(owner, "people/ban", { email: e })).status, 400, e);
assert.equal((await post(owner, "people/unban", { email: "nobody@example.com" })).status, 404);
step("the admin's own address and account can never be banned; odd addresses are refused");

/* unbanning: the email can ask again, but access isn't given back by itself */
assert.equal((await post(owner, "people/unban", { email: " Mate@Example.com" })).status, 200);
assert.equal(status("mate"), "revoked");
assert.equal((await post(owner, "people/restore", { id: mateId })).status, 200);
assert.deepEqual((await get(owner, "people")).j.bans.map((x) => x.email), ["pest@example.com"]);
assert.ok(db.prepare("SELECT 1 FROM events WHERE kind='unbanned' AND email='mate@example.com' AND by='boss'").get());
step("unbanning lets the email ask again, and doesn't give access back by itself");

/* the list can't grow without end */
db.exec("INSERT INTO banned(email,at,by) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<499) SELECT 'x'||i||'@example.com',1,'boss' FROM n");
assert.equal((await post(owner, "people/ban", { email: "one-more@example.com" })).status, 409);
assert.equal((await post(owner, "people/ban", { email: "x7@example.com" })).status, 200, "banning an email already on a full list stopped working");
db.exec("DELETE FROM banned WHERE email LIKE 'x%'");
step("at most 500 banned emails");

/* one person's own lines, beside their controls */
const mine = await get(owner, "people/log?id=" + mateId);
assert.equal(mine.status, 200); assert.ok(mine.j.events.length > 2 && mine.j.events.length <= 50);
assert.ok(mine.j.events.every((e) => db.prepare("SELECT uid FROM events WHERE id=?").get(e.id).uid === mateId), "another person's lines are in it");
assert.ok(mine.j.events[0].id > mine.j.events.at(-1).id);
for (const k of ["joined", "mfa-on", "banned", "unbanned", "restored"]) assert.ok(mine.j.events.some((e) => e.kind === k), "not in mate's lines: " + k);
assert.ok(!/"(pass|secret|codes|ip)"|3\.3\.3\.|10\.0\.0\./.test(JSON.stringify(mine.j)));
for (const q of ["", "?id=", "?id=../x", "?id=" + "z".repeat(36)]) assert.equal((await get(owner, "people/log" + q)).status, 400, q);
assert.equal((await get({}, "people/log?id=" + mateId)).status, 401);
step("one person's log lines: only theirs, newest first, at most 50, admin only");

/* who tried to join: asked, approved, denied, expired and turned away, with the email, newest first, at most 20 */
const tried = (await get(owner, "people")).j.tried;
assert.ok(tried.length > 5 && tried.length <= 20 && tried[0].id > tried.at(-1).id);
const kindsTried = new Set(tried.map((e) => e.kind));
for (const k of ["asked", "request-dropped", "expired", "joined"]) assert.ok(kindsTried.has(k), "not in the list of tries: " + k);
assert.ok(tried.every((e) => ["asked", "approved", "denied", "expired", "request-dropped", "joined"].includes(e.kind)));
assert.ok(tried.some((e) => e.email === "pest@example.com" && /banned/.test(e.note)));
step("People shows a short list of who tried to join, turned away ones included");

/* ---------- the log ---------- */
const kinds = new Set(db.prepare("SELECT kind FROM events").all().map((x) => x.kind));
for (const k of ["owner-made", "asked", "request-dropped", "approved", "code-new", "code-used", "code-failed", "mfa-on", "signed-in", "signin-failed", "signin-blocked", "revoked", "restored", "mfa-reset", "denied", "deleted", "limits"]) assert.ok(kinds.has(k), "not logged: " + k);
const log = await get(owner, "log");
assert.equal(log.status, 200); assert.ok(log.j.events.length <= 50 && log.j.events[0].id > log.j.events.at(-1).id);
assert.equal((await get(friend, "log")).status, 401); assert.equal((await get(lost, "log")).status, 403);
for (const e of db.prepare("SELECT tag FROM events WHERE tag IS NOT NULL").all()) assert.match(e.tag, /^[0-9a-f]{16}$/);
assert.ok(!JSON.stringify(db.prepare("SELECT * FROM events").all()).match(/1\.1\.1\.1|2\.2\.2\.2|10\.0\.0\./), "an internet address is in the log");
assert.throws(() => db.prepare("UPDATE events SET note='x'").run(), /can't be changed/);
assert.throws(() => db.prepare("DELETE FROM events").run(), /can't be changed/);
db.prepare("INSERT INTO events(at,kind) VALUES(1,'old line')").run();
await post({}, "login", { name: "boss", key: K("a") });
assert.equal(db.prepare("SELECT COUNT(*) n FROM events WHERE kind='old line'").get().n, 0, "lines over 90 days old are cleared");
const people = await get(owner, "people");
assert.ok(people.j.people.every((u) => !("pass" in u) && !("secret" in u) && !("codes" in u)));
step("the log has every kind of line, only network fingerprints, can't be changed or cut short, and keeps 90 days");

/* ---------- the owner hears about a sign-in from a new network ---------- */
inbox.length = 0; wait(2 * HOUR);
const away = {}; await post(away, "login", { name: "boss", key: K("a") }, { ip: "9.9.9.9" });
assert.equal((await post(away, "code", { code: await code(owner) }, { ip: "9.9.9.9" })).status, 200);
assert.equal(inbox.length, 1); assert.match(inbox[0].raw, /signed in .* from a network it hasn't used lately/);
const home = {}; await post(home, "login", { name: "boss", key: K("a") }, { ip: "9.9.9.9" });
await post(home, "code", { code: await code(owner) }, { ip: "9.9.9.9" });
assert.equal(inbox.length, 1);
step("the owner gets an email when its account signs in from a new network, and not again from the same one");

/* ---------- the lock on the files ---------- */
const APP = ["/app.js", "/data.js", "/style.css", "/planner.js", "/index.html", "/people.js", "/door", "/door.html", "/anything"];
const halfFriend = {}; await post(halfFriend, "login", { name: "friend", key: K("b") });
for (const who of [{}, { cookie: "__Host-pointshogger=" + "a".repeat(64) }, halfFriend, five3]) {
  for (const p of APP) { const r = await page(who, p); assert.deepEqual([p, r.status, r.text], [p, 404, "Not found."]); }
  for (const p of PUBLIC.filter((x) => x !== "/")) assert.equal((await page(who, p)).text, "file " + p);
  const home = await page(who, "/"); assert.equal(home.text, "file /door");
  assert.equal(home.headers.get("vary"), "Cookie"); assert.equal(home.headers.get("cache-control"), "private, no-cache");
}
assert.equal((await page(lost, "/")).text, "file /");
for (const p of ["/app.js", "/style.css", "/data.js"]) assert.equal((await page(lost, p)).text, "file " + p);
assert.equal((await page(lost, "/people.js")).status, 404, "people.js is the owner's only");
assert.equal((await page(owner, "/people.js")).text, "file /people.js");
assert.equal((await call(env, {}, "POST", "/app.js", {}, { page: true })).status, 404);
step("anyone not fully signed in gets the sign-in page and its few files, nothing else; people.js goes to the owner only");

/* ---------- when the database hiccups, a page visit gets words and a way to retry, not raw code ---------- */
const broken = { ...env, DB: { prepare() { throw new Error("D1_ERROR: pretend hiccup"); }, batch: async () => { throw new Error("D1_ERROR: pretend hiccup"); } } };
const said = [], wasSaying = console.error; console.error = (x) => said.push(String(x));
const visit = await call(broken, lost, "GET", "/", undefined, { page: true }), asked = await call(broken, lost, "GET", "me");
console.error = wasSaying;
assert.equal(visit.status, 500); assert.match(visit.headers.get("content-type"), /^text\/html/, "a page visit got raw code: " + visit.text);
assert.match(visit.text, /Something went wrong\./); assert.match(visit.text, /<a href="\/">Try again<\/a>/);
assert.ok(!/D1_ERROR|hiccup/.test(visit.text), "the page gives away what broke");
assert.ok(visit.headers.get("content-security-policy") && visit.headers.get("cache-control") === "private, no-cache");
assert.deepEqual([asked.status, asked.j], [500, { error: "Something went wrong. Try again." }], "the app’s own requests still get their answer");
assert.equal(said.filter((x) => x.includes("pretend hiccup")).length, 2, "the cause is written to the server’s log");
step("a server fault on a page visit shows a plain page with Try again, and says nothing about the cause");
console.log("\nAsking, approving and the lock: all checks passed.");
