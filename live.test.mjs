// Checks the live-search calls against a pretend seats.aero, so it costs no real searches.
// Run: node live.test.mjs   (it starts its own empty test copy and stops it afterwards)
import assert from "node:assert/strict";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { totp } from "./worker.js";

const PORT = 8797, FAKE = 8813, KEY = "pretend-key-for-tests", run = Date.now().toString(36);
const seen = []; let left = 900, fail = 0, secs = 8, seat = "succeeded";
const fake = http.createServer(async (q, r) => {
  let body = ""; for await (const c of q) body += c;
  seen.push({ url: q.url, key: q.headers["partner-authorization"], body });
  const status = fail || 200; fail = 0;
  r.writeHead(status, { "Content-Type": "application/json", "x-ratelimit-remaining": String(--left), "x-ratelimit-reset": String(secs) });
  r.end(JSON.stringify(q.url.startsWith("/refresh") ? { items: [{ status: seat, updated_at: "2026-12-01T10:00:00Z" }], complete: true } : { data: [], asked: q.url }));
}).listen(FAKE, "127.0.0.1");

const STORE = mkdtempSync(join(tmpdir(), "pointshogger-live-"));
const app = spawn(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), "start.mjs")], { stdio: "ignore",
  env: { ...process.env, PORT: String(PORT), POINTSHOGGER_STORE: STORE, SEATS_AERO_API_KEY: KEY, SEATS_AERO_BASE: `http://127.0.0.1:${FAKE}` } });
function stop() {
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(app.pid), "/T", "/F"], { stdio: "ignore" }); else app.kill();
  fake.close(); fake.closeAllConnections();
}

async function call(who, method, path, body) {
  const r = await fetch(`http://127.0.0.1:${PORT}/api/${path}`, { method, body: body && JSON.stringify(body),
    headers: { "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json", ...(who.cookie && { Cookie: who.cookie }) } });
  const set = r.headers.get("set-cookie"); if (set) who.cookie = set.split(";")[0];
  const text = await r.text(); assert.ok(!text.includes(KEY), "the key reached the browser: " + path);
  return { status: r.status, j: JSON.parse(text), saved: r.headers.get("x-saved-at") };
}
const get = (w, p) => call(w, "GET", p), post = (w, p, b) => call(w, "POST", p, b);
const step = (s) => console.log("ok  " + s);
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const search = (to, extra = "") => `search?from=LAX&to=${to}&start=${day(5)}&end=${day(40)}${extra}`;
const ID = "A".repeat(27);

try {
  for (let i = 0; ; i++) {
    try { await get({}, "me"); break; } catch (e) { if (i > 90) throw e; await new Promise((z) => setTimeout(z, 1000)); }
  }
  const a = {}, b = {};
  /* every account sets up MFA before anything opens */
  const unbase32 = (s) => { let v = 0, n = 0; const o = []; for (const c of s) { v = (v << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c); n += 5; if (n >= 8) { o.push((v >>> (n - 8)) & 255); n -= 8; } v &= 255; } return new Uint8Array(o); };
  for (const [w, n] of [[a, "one"], [b, "two"]]) {
    assert.equal((await post(w, "signup", { invite: "local", name: n + run, email: n + run + "@example.com", key: "a".repeat(64) })).j.stage, "enroll");
    w.secret = unbase32((await post(w, "mfa", {})).j.secret);
    assert.equal((await post(w, "mfa/confirm", { code: await totp(w.secret, Math.floor(Date.now() / 30000)) })).status, 200);
  }

  for (const p of [search("LHR"), "reach?from=LAX", "trip?id=" + ID, "calls", "where"]) assert.equal((await get({}, p)).status, 401, p);
  for (const p of ["recheck", "calls"]) assert.equal((await post({}, p, { id: ID, max: 100 })).status, 401, p);
  assert.equal(seen.length, 0); step("nothing is asked of seats.aero without signing in");

  for (const p of ["search?from=LAX", search("lhr"), search("LHR%26take=1"), search("LHR", "&cabin=sofa"), search("LHR", "&sources=a%26b"), search("LHR", "&skip=1"), search("LHR", "&trips=1"),
    `search?from=LAX&to=LHR&start=${day(9)}&end=${day(5)}`, "reach?from=LAXX", "reach", "trip?id=../x"]) assert.equal((await get(a, p)).status, 400, p);
  assert.equal((await post(a, "recheck", { id: "short" })).status, 400);
  assert.equal(seen.length, 0); step("odd questions are refused before they cost a search");

  let r = await get(a, "calls"); assert.deepEqual([r.j.left, r.j.at, r.j.renewed], [null, null, false]);
  r = await get(a, search("LHR", "&cabin=business"));
  assert.equal(r.status, 200); assert.match(seen[0].url, /^\/search\?.*destination_airport=LHR.*take=1000.*cabins=business/); assert.equal(seen[0].key, KEY);
  assert.equal((await get(a, search("LHR", "&cabin=business"))).status, 200); assert.equal(seen.length, 1);
  r = await get(a, "calls"); assert.deepEqual([r.j.used, r.j.left, r.j.max], [1, 899, 450]);
  assert.ok(Math.abs(r.j.at - Date.now() / 1000) < 30 && !r.j.renewed);
  step("a search is counted once, and repeating it is free");
  /* the same question from the other account: the saved answer, with when it was searched, and nothing counted */
  r = await get(b, search("LHR", "&cabin=business")); assert.equal(seen.length, 1); assert.ok(Math.abs(+r.saved - Date.now() / 1000) < 60, "no X-Saved-At on a reused answer");
  assert.equal((await get(b, "calls")).j.used, 0);
  /* the local copy keeps KV values as files, one folder per store */
  const kv = join(STORE, "v3", "kv"), kept = readdirSync(kv).filter((d) => !d.startsWith("miniflare")).flatMap((d) => readdirSync(join(kv, d, "blobs")));
  assert.ok(kept.length >= 1, "the answer wasn't saved in KV");
  r = await get(b, search("LHR", "&cabin=business&fresh=1")); assert.equal(seen.length, 2); assert.equal(r.saved, null); assert.equal((await get(b, "calls")).j.used, 1);
  r = await get(a, search("LHR", "&cabin=business")); assert.equal(seen.length, 2); assert.ok(r.saved);
  step("another account reuses the saved answer free and is told its age; Search again (fresh=1) spends one search and replaces it");
  /* price history: kept from what the app sends, read back without a search */
  const row = ["LAX", "LHR", "economy", day(20), 30000, 5600, "virginatlantic", Math.floor(Date.now() / 1000) - 60];
  assert.deepEqual((await post(a, "prices", { rows: [row, ["LAX", "LHR", "sofa", day(20), 1, null, "x", 0]] })).j, { kept: 1, skipped: 1 });
  assert.deepEqual((await get(b, "prices?from=LAX&to=LHR&cab=economy")).j, { n: 1, days: 1, since: new Date().toISOString().slice(0, 10), p: [[30000, 1]] });
  assert.equal(seen.length, 2); step("price history is kept on the real database and read back without a search");
  assert.equal((await get(a, search("FRA", "&cabin=business&nonstop=1&carriers=DL,AA,B6&sources=delta,american"))).status, 200);
  const asked = new URL(seen.at(-1).url, "http://x").searchParams;
  assert.deepEqual(["only_direct_flights", "carriers", "sources", "cabins"].map((k) => asked.get(k)), ["true", "DL,AA,B6", "delta,american", "business"]);
  for (const bad of ["&carriers=delta", "&carriers=DL%26take=1", "&carriers=D"]) assert.equal((await get(a, search("FRA", bad))).status, 400, bad);
  step("filters are passed on to seats.aero, and odd ones are refused");

  await new Promise((z) => setTimeout(z, 10000));
  r = await get(a, "calls"); assert.deepEqual([r.j.left, r.j.reset, r.j.renewed], [null, null, true]); assert.ok(r.j.at);
  secs = 3600; step("once seats.aero’s reset time passes, the old count is dropped");

  assert.equal((await get(a, "reach?to=LUN")).status, 200); assert.equal(seen.at(-1).url, "/destinations?destination_airport=LUN");
  assert.equal((await get(a, "trip?id=" + ID)).status, 200); assert.equal(seen.at(-1).url, "/trips/" + ID);
  r = await post(a, "recheck", { id: ID }); assert.deepEqual(r.j, { status: "succeeded", at: "2026-12-01T10:00:00Z", done: true });
  seat = "skipped_outage"; assert.equal((await post(a, "recheck", { id: ID })).j.status, "skipped_outage"); seat = "succeeded";
  const used = (await get(a, "calls")).j.used;
  assert.equal((await post(a, "recheck", { id: ID })).status, 200);
  assert.equal((await get(a, "calls")).j.used, used); step("places, flight times and seat checks work; asking how a check is going isn't counted");

  fail = 500; r = await get(a, search("CDG")); assert.equal(r.status, 502); assert.match(r.j.error, /returned error 500/);
  fail = 401; assert.match((await get(a, search("CDG"))).j.error, /didn’t accept the key/);
  assert.equal((await get(a, search("CDG"))).status, 200); step("errors from seats.aero are explained, and not saved as answers");

  /* nobody sets their own limit: the admin (the first account, a) sets anyone's on People, its own too, with a fresh code */
  for (const max of [10, 9, 901, "lots"]) assert.equal((await post(a, "calls", { max })).status, 403);
  const cap = async (flights) => (await post(a, "people/cap", { id: (await get(a, "people")).j.people.find((u) => u.owner).id, flights, hotels: 60, code: await totp(a.secret, Math.floor(Date.now() / 30000) + 1) })).status;
  assert.equal(await cap(10), 200); assert.equal((await get(a, "calls")).j.max, 10);
  let last; for (let i = 0; i < 12; i++) last = await get(a, search("M" + "AB"[i % 2] + String.fromCharCode(65 + i)));
  assert.equal(last.status, 429); assert.match(last.j.error, /all your searches for today\. You can raise your limit on People/);
  assert.equal((await get(a, "calls")).j.used, 10);
  assert.equal(await cap(20), 200); assert.equal((await get(a, "calls")).j.used, 10); step("refused searches aren’t counted against you");
  assert.equal((await get(b, search("NRT"))).status, 200); step("a daily limit stops that account, and only that one");

  left = 11; assert.equal((await get(b, search("HND"))).status, 200);
  const before = seen.length;
  r = await get(b, search("SYD")); assert.equal(r.status, 429); assert.match(r.j.error, /all the live searches/); assert.equal(seen.length, before);
  assert.equal((await post(b, "recheck", { id: "B".repeat(27) })).status, 429);
  assert.equal((await get(b, search("HND"))).status, 200); step("the last 10 searches on the key are never touched, and saved answers still open");
  console.log("\nLive searches: all good.");
} finally { stop(); }
