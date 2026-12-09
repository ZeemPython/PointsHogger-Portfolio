// Tries to break in. Needs a fresh test copy (see HANDOFF.md).
// Run: node worker.test.mjs http://127.0.0.1:8799
import http from "node:http";
import assert from "node:assert/strict";
import { totp, base32 } from "./worker.js";

const BASE = new URL(process.argv[2] ?? "http://127.0.0.1:8799");
assert.ok(["127.0.0.1", "localhost"].includes(BASE.hostname), "local test copies only");
const K = (c) => c.repeat(64), run = Date.now().toString(36);

function call(who, method, path, body, headers = {}) {
  return new Promise((ok, no) => {
    const text = body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body);
    const h = { "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json", ...headers };
    if (who?.cookie) h.Cookie = who.cookie;
    if (text && !h["Transfer-Encoding"]) h["Content-Length"] = Buffer.byteLength(text);
    const r = http.request({ host: BASE.hostname, port: BASE.port, method, path, headers: h }, (res) => {
      let s = ""; res.on("data", (d) => (s += d)); res.on("end", () => {
        const set = res.headers["set-cookie"]?.[0];
        if (set && who && !who.frozen) who.cookie = set.split(";")[0];
        let j; try { j = JSON.parse(s); } catch { j = s; }
        ok({ status: res.statusCode, j, set, headers: res.headers });
      });
    });
    r.on("error", no); r.end(text);
  });
}
const post = (w, p, b, h) => call(w, "POST", "/api/" + p, b, h), get = (w, p) => call(w, "GET", "/api/" + p);
const unbase32 = (s) => { let v = 0, n = 0; const o = []; for (const c of s) { v = (v << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c); n += 5; if (n >= 8) { o.push((v >>> (n - 8)) & 255); n -= 8; } v &= 255; } return new Uint8Array(o); };
const at = () => Math.floor(Date.now() / 30000);
const step = (name) => console.log("ok  " + name);

// the official test numbers for authenticator codes (RFC 6238)
const rfc = new TextEncoder().encode("12345678901234567890");
for (const [t, c] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [2000000000, "279037"], [20000000000, "353130"]]) assert.equal(await totp(rfc, Math.floor(t / 30)), c);
assert.deepEqual(unbase32(base32(rfc)), rfc);
step("MFA codes match the official examples");

async function make(name, key) {
  const w = { name };
  let r = await post(w, "signup", { invite: "local", name, email: name + "@example.com", key }); assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.match(r.set, /HttpOnly; Secure; SameSite=Strict/);
  assert.equal(r.j.stage, "enroll"); assert.equal((await get(w, "data")).status, 401); assert.deepEqual([(await get(w, "me")).j.stage, (await get(w, "me")).j.mfa], ["enroll", false]);
  const other = {}; assert.equal((await post(other, "login", { name, key })).j.stage, "enroll");
  assert.equal((await get(other, "data")).status, 401);
  w.secret = unbase32((await post(w, "mfa", {})).j.secret);
  assert.equal((await post(w, "mfa/confirm", { code: "000000" })).status, 401);
  w.step = at() - 1;
  const before = w.cookie;
  r = await post(w, "mfa/confirm", { code: await totp(w.secret, w.step) }); assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal(r.j.codes.length, 8); w.codes = r.j.codes;
  assert.equal((await get({ cookie: before, frozen: true }, "data")).status, 401);
  assert.equal((await post(other, "mfa", {})).status, 401); assert.equal((await get(w, "me")).j.mfa, true);
  assert.equal((await post(w, "mfa", {})).status, 401);
  return w;
}
/* a wrong invite code does NOTHING: refused, no account or request saved, nothing a flood could fill the database with. Leaving the code out asks to join (checked in tests/people.test.mjs) */
let r = await post({}, "signup", { invite: "wrong", name: "x" + run, email: "x" + run + "@example.com", key: K("a") });
assert.deepEqual([r.status, r.j.error, r.set], [403, "That invite code isn’t right.", undefined]);
const wrongCode = r.j;
assert.equal((await post({}, "login", { name: "x" + run, key: K("a") })).status, 401);
step("a wrong invite code is refused and saves nothing; the name can't sign in");
const a = await make("alice" + run, K("a")), b = await make("bob" + run, K("b"));
step("MFA must be set up before anything opens, and setting it up signs out everything else");
for (const p of ["data", "search?from=LAX&to=NRT"]) assert.equal((await get({}, p)).status, 401);
for (const p of ["data", "password", "mfa", "mfa/confirm", "activate", "people/approve", "people/revoke"]) assert.equal((await post({}, p, {})).status, 401);
step("without signing in, nothing opens");

/* invites: one-time codes made by the owner (the first account). Sign-ups from one address are limited to 10 an hour, so few are tried here */
const own = (await get(a, "me")).j.owner ? a : b, guest = own === a ? b : a;
assert.deepEqual([(await get(own, "me")).j.owner, (await get(guest, "me")).j.owner], [true, false]);
for (const [m, p, body] of [["POST", "invite", { label: "x" }], ["GET", "invites"], ["POST", "invite/revoke", { id: "a".repeat(16) }]]) {
  assert.equal((await call({}, m, "/api/" + p, body)).status, 401, p);
  assert.equal((await call(guest, m, "/api/" + p, body)).status, 403, p);
}
step("only the owner can make, list or revoke invites");
const CODE = /^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){5}$/;
const inv = await post(own, "invite", { label: "<b>Mum</b>" }); assert.equal(inv.status, 200, JSON.stringify(inv.j)); assert.match(inv.j.code, CODE);
const listed = JSON.stringify((await get(own, "invites")).j);
assert.ok(listed.includes("<b>Mum</b>") && !listed.includes(inv.j.code) && !listed.includes(inv.j.code.replace(/-/g, "")), "the list must never carry a code");
const race = await Promise.all(["inv1", "inv2"].map((n) => post({ name: n + run }, "signup", { invite: inv.j.code, name: n + run, email: n + run + "@example.com", key: K("e") })));
assert.equal(race.filter((x) => x.j.stage === "enroll").length, 1, "one invite code let two people in");
assert.deepEqual(race.find((x) => !x.j.stage).j, wrongCode, "a used code must get the same answer as a wrong one");
step("an invite code is shown once, works once even when sent twice at the same moment, and a used one looks like a wrong one");
const inv2 = (await post(own, "invite", { label: "Taken" })).j;
assert.equal((await post({}, "signup", { invite: inv2.code, name: a.name, email: "new" + run + "@example.com", key: K("e") })).status, 409);
const newbie = {}; assert.equal((await post(newbie, "signup", { invite: inv2.code.toLowerCase().replace(/-/g, " "), name: "inv3" + run, email: "inv3" + run + "@example.com", key: K("e") })).j.stage, "enroll");
assert.equal((await get(newbie, "me")).j.owner, false);
step("a taken username gives the code back, and small letters with spaces work");
const inv3 = (await post(own, "invite", { label: "Gone" })).j;
assert.equal((await post(own, "invite/revoke", { id: inv3.id })).status, 200);
assert.ok(!JSON.stringify((await get(own, "invites")).j).includes(inv3.id));
assert.equal((await post(own, "invite/revoke", { id: inv3.id })).status, 404);
step("a revoked invite is gone");

assert.equal((await post({}, "signup", { invite: "local", name: "ALICE" + run, email: "alice2" + run + "@example.com", key: K("c") })).status, 409);
assert.equal((await post(a, "data", { ver: 0, data: { points: { chase: 111 } } })).status, 200);
assert.equal((await post(b, "data", { ver: 0, data: { points: { chase: 222 } } })).status, 200);
assert.equal((await post(b, "data", { ver: 1, uid: a.name, name: a.name, data: { points: { chase: 333 } } })).status, 200);
assert.equal((await get(a, "data")).j.data.points.chase, 111);
assert.equal((await get(b, "data")).j.data.points.chase, 333);
assert.equal((await post(a, "data", { ver: 0, data: {} })).status, 409);
step("each account only sees and changes its own data");

const t1 = { name: a.name };
assert.equal((await post(t1, "login", { name: a.name, key: K("b") })).status, 401);
assert.equal((await post(t1, "login", { name: "nobody" + run, key: K("b") })).j.error, "Wrong username or password, or not approved yet.");
r = await post(t1, "login", { name: a.name, key: K("a") }); assert.equal(r.j.stage, "code");
assert.equal((await get(t1, "data")).status, 401); assert.equal((await post(t1, "mfa", {})).status, 401);
assert.equal((await post(t1, "password", { key: K("a"), next: K("d"), code: "123456" })).status, 401);
step("a stolen password alone opens nothing, and can't reveal or reset MFA");
assert.equal((await post(t1, "code", { code: await totp(a.secret, a.step) })).status, 401);
step("a code that was already used is refused");
assert.equal((await post(t1, "code", { code: b.codes[0] })).status, 401);
assert.equal((await post(t1, "code", { code: a.codes[0] })).j.stage, "full");
assert.equal((await get(t1, "data")).j.data.points.chase, 111);
const t2 = {}; await post(t2, "login", { name: a.name, key: K("a") });
assert.equal((await post(t2, "code", { code: a.codes[0] })).status, 401);
step("recovery codes work once, and only for their own account");

r = await Promise.all([1, 2, 3, 4].map(async () => { const w = {}; await post(w, "login", { name: a.name, key: K("a") }); return w; }));
const c2 = await totp(a.secret, at() + (at() > a.step + 1 ? 0 : 1));
const won = (await Promise.all(r.map((w) => post(w, "code", { code: c2 })))).filter((x) => x.status === 200).length;
assert.equal(won, 1); step("one code sent four times at once gets in once");

assert.equal((await post(a, "data", { ver: 1, data: {} }, { "Sec-Fetch-Site": "cross-site" })).status, 403);
assert.equal((await post(a, "data", { ver: 1, data: {} }, { "Content-Type": "text/plain" })).status, 403);
assert.equal((await post(a, "data", { ver: 1, data: { x: "y".repeat(550000) } })).status, 413);
assert.equal((await post(a, "data", "y".repeat(700000))).status, 413);
assert.equal((await post({}, "login", "y".repeat(5000000), { "Transfer-Encoding": "chunked" }).catch(() => ({ status: 413 }))).status, 413);
assert.equal((await post(a, "data", "nope")).status, 400);
step("other websites, junk and huge requests are refused");

const full = { ...t1 };
assert.equal((await post(a, "password", { key: K("b"), next: K("d"), code: a.codes[1] })).status, 403);
assert.equal((await post(a, "password", { key: K("a"), next: K("d"), code: a.codes[2] })).status, 200);
assert.equal((await get(full, "data")).status, 401); assert.equal((await get(a, "data")).status, 200);
assert.equal((await post({}, "login", { name: a.name, key: K("a") })).status, 401);
step("changing the password signs out every other device");

const c = { name: "plain" + run }; assert.equal((await post(c, "signup", { invite: "local", name: c.name, email: c.name + "@example.com", key: K("1") })).j.stage, "enroll");
for (const p of ["data", "calls"]) assert.equal((await get(c, p)).status, 401, p);
assert.equal((await post(c, "password", { key: K("1"), next: K("3") })).status, 401);
assert.equal((await post({}, "login", { name: c.name, key: K("1") })).j.stage, "enroll");
step("an account that hasn't set up MFA can't do anything, even after signing in again");
assert.equal((await post(a, "mfa/off", { key: K("d"), code: a.codes[3] })).status, 404);
assert.equal((await post(a, "mfa", {})).status, 401); assert.equal((await post(a, "mfa/confirm", { code: a.codes[3] })).status, 401);
assert.equal((await post({}, "login", { name: a.name, key: K("d") })).j.stage, "code");
step("MFA can't be turned off or set up again over the top");

const g = {}; await post(g, "login", { name: b.name, key: K("b") });
const tries = []; for (let i = 0; i < 12; i++) tries.push((await post(g, "code", { code: "00000" + (i % 10) })).status);
assert.equal(tries.at(-1), 429); assert.equal((await post(g, "code", { code: await totp(b.secret, at() + 1) })).status, 429);
assert.equal((await post(b, "password", { key: K("b"), next: K("e"), code: b.codes[1] })).status, 200);
step("guessing codes gets locked out after 10 tries, and the owner can still change the password");
const lg = []; for (let i = 0; i < 12; i++) lg.push((await post({}, "login", { name: b.name, key: K("f") })).status);
assert.equal(lg.at(-1), 429); step("guessing passwords gets locked out after 10 tries");

const old = { cookie: b.cookie, frozen: true }; await post(b, "logout", {});
assert.equal((await get(old, "data")).status, 401); step("signing out really ends the login");

r = await call({}, "GET", "/"); assert.match(r.headers["content-security-policy"], /frame-ancestors 'none'/);
for (const p of ["/worker.js", "/wrangler.jsonc", "/HANDOFF.md", "/../worker.js", "/.dev.vars"]) assert.ok(!/APP_SECRET/.test(JSON.stringify((await call({}, "GET", p)).j)), p);
step("server files can't be downloaded");
console.log("\nAll break-in tests failed to get in.");
