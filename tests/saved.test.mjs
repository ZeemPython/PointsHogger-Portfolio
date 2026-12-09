// Saved answers and price history, on the real server code with a database in memory, a clock the test moves,
// a pretend seats.aero, a pretend KV store and a pretend data-centre cache. Free: no real search is made.
// Run: node tests/saved.test.mjs
import assert from "node:assert/strict";
import { world, wait, enroll, K, step, HOUR, DAY } from "./lib/d1.mjs";
import { upgrade } from "../worker.js";

/* ---------- pretend Cloudflare pieces ---------- */
/* KV as Cloudflare gives it: values with metadata, removed once their time is up. fail: every write throws */
const kv = { m: new Map(), writes: 0, fail: false,
  async put(k, v, o) { if (this.fail) throw new Error("KV is full"); this.writes++; this.m.set(k, { v: v.slice(0), meta: o.metadata, until: Date.now() + o.expirationTtl * 1000, ttl: o.expirationTtl }); },
  async getWithMetadata(k) { const x = this.m.get(k); return x && x.until > Date.now() ? { value: x.v.slice(0), metadata: x.meta } : { value: null, metadata: null }; } };
/* the data centre's cache: kept for its max-age */
const cache = { m: new Map(), on: true,
  async match(k) { const x = this.m.get(k); return this.on && x && x.until > Date.now() ? new Response(x.body, { headers: x.headers }) : undefined; },
  async put(k, res) { const age = +res.headers.get("Cache-Control").match(/max-age=(\d+)/)[1]; this.m.set(k, { body: await res.arrayBuffer(), headers: Object.fromEntries(res.headers), until: Date.now() + age * 1000 }); } };
globalThis.caches = { default: cache };
/* seats.aero: answers what it is asked, counts every ask. next: what the next answer should be instead */
const asked = []; let next = null;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, o) => {
  if (!String(url).startsWith("https://pretend.seats")) return realFetch(url, o);
  const path = String(url).slice("https://pretend.seats".length); asked.push(path);
  const h = { "Content-Type": "application/json", "x-ratelimit-remaining": "900", "x-ratelimit-reset": "36000" };
  const n = next; next = null;
  if (n === "cut") return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"data":[{"ID":"x"')); c.error(new Error("connection dropped")); } }), { headers: h });
  if (n === "broken") return new Response('{"data":[{"ID":"x"},', { headers: h });
  if (n) return new Response(n, { headers: h });
  return Response.json({ data: [], asked: path, n: asked.length }, { headers: h });
};

const W = world({ SEATS_AERO_BASE: "https://pretend.seats", SAVED: kv }), { db, env, post, get } = W;
const a = { name: "alice" }, b = { name: "second" };
/* the live database already has the first shape of price history (cheapest program only): it must move over with its lines */
db.exec("CREATE TABLE prices(o TEXT NOT NULL,d TEXT NOT NULL,cab TEXT NOT NULL,seen TEXT NOT NULL,day TEXT NOT NULL,miles INTEGER NOT NULL,taxes INTEGER,prog TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(o,d,cab,seen,day)) WITHOUT ROWID");
db.prepare("INSERT INTO prices VALUES('SFO','HKG','economy',?,?,44000,5600,'united',1)").run(new Date().toISOString().slice(0, 10), new Date().toISOString().slice(0, 10));
for (const w of [a, b]) { assert.equal((await post(w, "signup", { invite: env.INVITE_CODE, name: w.name, email: w.name + "@example.com", key: K("a") })).status, 200); await enroll(W, w); wait(1); }
const day = (n) => new Date(Date.now() + n * DAY * 1000).toISOString().slice(0, 10);
/* fixed dates: the clock moves past midnight during the test */
const D5 = day(5), D40 = day(40), q = (to, extra = "") => `search?from=LAX&to=${to}&start=${D5}&end=${D40}${extra}`;
const used = async (w) => (await get(w, "calls")).j.used;

/* ---------- one answer, any account, for 12 hours ---------- */
let r = await get(a, q("LHR"));
assert.equal(r.status, 200); assert.equal(asked.length, 1); assert.equal(r.headers.get("X-Saved-At"), null, "a new answer said it was saved");
assert.equal(kv.writes, 1); const [key, row] = [...kv.m][0];
assert.equal(row.ttl, 12 * HOUR); assert.deepEqual(Object.keys(row.meta), ["at"]);
assert.ok(!JSON.stringify([key, row.meta]).match(/alice|second|[0-9a-f]{8}-[0-9a-f]{4}/), "the saved answer records who asked");
step("a search answer is saved for 12 hours under the question only, never who asked");

r = await get(b, q("LHR"));
assert.equal(asked.length, 1, "the other account paid for a search already made"); assert.equal(r.j.n, 1);
assert.ok(Math.abs(+r.headers.get("X-Saved-At") - Date.now() / 1000) < 5, "a reused answer must say when it was searched");
assert.equal(await used(b), 0, "a reused answer was counted"); assert.equal(await used(a), 1);
cache.on = false; wait(11 * HOUR);
r = await get(b, q("LHR")); assert.equal(asked.length, 1, "KV didn't give the saved answer after the 30-minute cache"); assert.equal(await used(b), 0);
assert.ok(Date.now() / 1000 - +r.headers.get("X-Saved-At") > 11 * HOUR - 10, "the age must be the search's, not the reuse's");
step("another account gets it free, with its age, from the cache and then from KV; nothing is counted");

wait(HOUR + 60);
r = await get(b, q("LHR")); assert.equal(asked.length, 2, "an answer over 12 hours old was given as current"); assert.equal(r.headers.get("X-Saved-At"), null);
assert.equal(await used(b), 1);
/* a 12-hour-old one still in KV (Cloudflare removes it late) is never given either */
kv.m.get(key).until = Date.now() + DAY; kv.m.get(key).meta.at = Math.floor(Date.now() / 1000) - 12 * HOUR - 1;
assert.equal((await get(a, q("LHR"))).headers.get("X-Saved-At"), null); assert.equal(asked.length, 3);
step("after 12 hours it is searched again (and counted), even if the store still holds the old one");

cache.on = true;
r = await get(b, q("LHR", "&fresh=1")); assert.equal(asked.length, 4, "Search again didn't ask seats.aero"); assert.equal(await used(b), 2);
assert.equal(r.headers.get("X-Saved-At"), null);
r = await get(a, q("LHR")); assert.equal(asked.length, 4); assert.equal(r.j.n, 4, "Search again didn't replace the saved answer");
step("“Search again” (fresh=1) spends one search, and its answer replaces the saved one for everyone");

/* everything that changes the answer is part of the question */
for (const extra of ["&cabin=business", "&nonstop=1", "&sources=united", "&carriers=UA", "&all=1", "&mix=1", "&skip=1000&cursor=123"]) { const n = asked.length; await get(a, q("LHR", extra)); assert.equal(asked.length, n + 1, extra); }
const n0 = asked.length; await get(a, `search?from=LAX&to=LHR&start=${D5}&end=${day(41)}`); assert.equal(asked.length, n0 + 1, "another end date reused the answer");
step("a different cabin, filter, page or date range is a different question");

for (const p of ["reach?from=LAX", "trip?id=" + "A".repeat(20)]) {
  const n = asked.length; await get(a, p); await get(b, p); assert.equal(asked.length, n + 1, p);
  await get(b, p + "&fresh=1"); assert.equal(asked.length, n + 2, p + " fresh");
}
const n1 = asked.length; await get(a, "alerts"); await get(a, "alerts"); assert.equal(asked.length, n1 + 1);
assert.ok(![...kv.m.values()].some((x) => new TextDecoder().decode(x.v).includes("/alerts")), "the seats.aero alerts were kept in KV");
step("places from one airport and flight details are saved and reused the same way; seats.aero alerts only for 30 minutes");

/* ---------- broken answers: never saved, and the search still answers ---------- */
const writes = kv.writes;
next = "cut"; r = await get(a, q("CDG")); assert.equal(r.status, 502); assert.match(r.j.error, /Couldn’t reach seats\.aero/);
next = "broken"; r = await get(a, q("CDG")); assert.equal(r.status, 502); assert.match(r.j.error, /broken answer/);
assert.equal(kv.writes, writes, "a cut-off or broken answer was saved"); assert.equal(asked.length, n1 + 3);
r = await get(a, q("CDG")); assert.equal(r.status, 200); assert.equal(asked.length, n1 + 4, "a broken answer was reused");
step("an answer cut off part way, or not whole, is never saved or reused");

/* the store refusing a write prints its error once below: that is expected */
kv.fail = true; r = await get(a, q("FRA")); assert.equal(r.status, 200, "a failed save failed the search"); kv.fail = false;
const big = '{"data":"' + "x".repeat(25e6) + '"}'; next = big; r = await get(a, q("NRT")); assert.equal(r.status, 200); assert.equal(r.text.length, big.length);
assert.ok(![...kv.m.values()].some((x) => x.v.byteLength > 25e6), "an answer over KV's 25 MB limit was sent to KV");
step("a failed save, or an answer too big to save, never fails the search");

db.prepare("UPDATE tries SET n=900 WHERE k LIKE 'saves:%'").run();
let w = kv.writes; await get(a, q("SYD")); assert.equal(kv.writes, w, "more than 900 saves a day");
db.prepare("UPDATE tries SET n=0 WHERE k LIKE 'saves:%'").run(); db.prepare("UPDATE tries SET n=450000000 WHERE k LIKE 'savebytes:%'").run();
w = kv.writes; await get(a, q("MEL")); assert.equal(kv.writes, w, "more than 450 MB saved a day");
db.prepare("UPDATE tries SET n=0 WHERE k LIKE 'save%'").run();
step("at most 900 saves and 450 MB a day, inside KV's free 1,000 writes a day and 1 GB");

delete env.SAVED; cache.on = false;
const n2 = asked.length; assert.equal((await get(a, q("BOS"))).status, 200); assert.equal((await get(b, q("BOS"))).status, 200); assert.equal(asked.length, n2 + 2, "KV was used without its binding");
cache.on = true; assert.equal((await get(a, q("BOS"))).status, 200); assert.equal(asked.length, n2 + 2); env.SAVED = kv;
step("without the KV store the app still works, reusing answers for 30 minutes");

/* ---------- price history ---------- */
const t = () => Math.floor(Date.now() / 1000);
const line = (o) => ["LAX", "LHR", "economy", day(o.d ?? 20), o.m ?? 30000, o.tax ?? 5600, o.p ?? "virginatlantic", o.at ?? t() - 3600];
const send = (rows, w = a) => post(w, "prices", { rows });
const seen = async (to = "LHR", cab = "economy", from = "LAX") => (await get(a, `prices?from=${from}&to=${to}&cab=${cab}`)).j;
assert.equal((await post({}, "prices", { rows: [line({})] })).status, 401);
r = await send([line({}), line({ d: 21, m: 40000 })]); assert.deepEqual(r.j, { kept: 2, skipped: 0 });
assert.equal(asked.length, n2 + 2, "price history asked seats.aero");
assert.deepEqual(await seen(), { n: 2, days: 1, since: day(0), p: [[30000, 1], [40000, 1]] });
step("each flight day's lowest price is kept from searches already made, and read back without a search");

const bad = [["LAX", "LHR", "sofa", day(20), 1, null, "united", t()], ["LAX", "LAX", "economy", day(20), 9000, null, "united", t()], ["lax", "LHR", "economy", day(20), 9000, null, "united", t()],
  line({ m: 100 }), line({ m: 3e6 }), line({ m: 12000.5 }), line({ tax: -1 }), line({ tax: 2e7 }), line({ p: "<b>" }), line({ d: 500 }), line({ at: t() - 181 * DAY }), line({ at: t() + DAY }),
  ["LAX", "LHR", "economy", "2027-02-30", 9000, null, "united", t()], line({ d: -3, at: t() }), "nonsense", [1, 2, 3]];
r = await send([...bad, line({ d: 22, m: 35000 })]); assert.deepEqual(r.j, { kept: 1, skipped: bad.length });
assert.equal((await seen()).n, 3, "an odd line was kept");
for (const body of [{ rows: "x" }, { rows: Array(501).fill(line({})) }, {}]) assert.equal((await post(a, "prices", body)).status, 400);
assert.equal((await post(a, "prices", { rows: [], pad: "x".repeat(48_001) })).status, 413, "a huge upload was read");
step("odd lines (cabin, airport, miles, taxes, program, a date that doesn't exist or is out of range, seen too long ago or later than the flight) are skipped and counted; a wrong shape is refused");

await send([line({}), line({})]); await send([line({ m: 30000 })], b);
assert.equal((await seen()).n, 3, "the same sighting sent again counted twice");
await send([line({ m: 25000 })]); assert.deepEqual((await seen()).p[0], [25000, 1], "a lower price seen the same day didn't replace");
await send([line({ m: 50000 })]); assert.deepEqual((await seen()).p[0], [25000, 1], "a higher price the same day replaced the lowest");
await send([line({ at: t() - DAY - 3600, m: 31000 })]); assert.deepEqual([(await seen()).n, (await seen()).days], [4, 2], "a sighting on another day isn't its own line");
step("the same sighting counts once, the day's lowest wins, and a sighting on another day adds one");

await send([line({ p: "united", m: 12000 }), ["LAX", "LGW", "economy", day(20), 11000, null, "british", t() - 7200]]);
const both = await seen("LHR,LGW");
assert.equal(both.p[0][0], 11000, "two airports of one city are one route, cheapest wins"); assert.equal(both.n, 4);
assert.equal((await seen("LHR", "business")).n, 0, "cabins were mixed");
assert.equal((await seen("JFK")).n, 0); assert.equal((await get(a, "prices?from=LAX&to=lhr&cab=economy")).status, 400); assert.equal((await get(a, "prices?from=LAX&to=LHR&cab=sofa")).status, 400);
step("a city's airports are counted together, per flight day; cabins and routes are never mixed");

/* ---------- every program, and who flies it ---------- */
const kept = (to) => db.prepare("SELECT prog,miles,air,low FROM prices WHERE d=? ORDER BY prog").all(to).map((x) => Object.values(x).join(" "));
const old = db.prepare("SELECT miles,prog,air,low FROM prices WHERE o='SFO' AND d='HKG'").all();
assert.deepEqual(old.map((x) => ({ ...x })), [{ miles: 44000, prog: "united", air: "", low: 1 }], "the old price history didn't move over");
assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='prices_old'").get().n, 0);
step("price history from before this change is moved to the new shape, line for line");

const fare = (p, m, air, low = 1) => ["LAX", "SIN", "business", day(20), m, 5600, p, t() - 3600, air, low];
r = await send([fare("united", 90000, "UA, NH"), fare("krisflyer", 81000, "SQ"), fare("aeroplan", 75000, "<script>")]);
assert.deepEqual(r.j, { kept: 3, skipped: 0 });
assert.deepEqual(kept("SIN"), ["aeroplan 75000  1", "krisflyer 81000 SQ 1", "united 90000 UA,NH 1"], "each program keeps its own line and airlines; a strange airline value is left empty");
assert.deepEqual((await seen("SIN", "business")).p, [[75000, 1]], "the verdict is still about the day's lowest");
await send([fare("united", 95000, "NH")]); assert.equal(kept("SIN")[2], "united 90000 UA,NH 1", "a dearer price the same day replaced the program's lowest");
await send([fare("united", 60000, "NH")]); assert.equal(kept("SIN")[2], "united 60000 NH 1");
step("every program's price and airlines are kept, not just the cheapest");

/* from a cut-off answer: a price above where it was cut may not be that day's lowest */
await send([["LAX", "BKK", "business", day(20), 99000, null, "united", t() - 3600, "UA", 0]]);
assert.deepEqual(kept("BKK"), ["united 99000 UA 0"]); assert.equal((await seen("BKK", "business")).n, 0, "a price that may not be the lowest was counted in the verdict");
await send([["LAX", "BKK", "business", day(20), 99000, null, "united", t() - 3600, "UA", 1]]);
assert.equal((await seen("BKK", "business")).n, 1, "a full answer with the same price didn't count it");
await send([["LAX", "BKK", "business", day(20), 88000, null, "united", t() - 3600, "UA", 0]]);
assert.deepEqual((await seen("BKK", "business")).p, [[88000, 1]], "a cheaper price from a cut-off answer dropped the day out of the verdict");
step("a price above a cut-off is kept for comparing, but left out of the day's-lowest verdict; a cheaper one never takes a day out");

/* the database fails for a moment while the server is asking which shape it has: nothing may be moved a second time. The refused move prints one error below */
const all = () => db.prepare("SELECT * FROM prices ORDER BY o,d,cab,seen,day,prog").all(), was = all();
await upgrade({ DB: { ...env.DB, prepare: (sql) => (/SELECT air,low FROM prices/.test(sql) ? { first: () => Promise.reject(new Error("Network connection lost")) } : env.DB.prepare(sql)) } });
assert.deepEqual(all(), was, "moving the price history twice lost airlines or marks");
assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='prices_old'").get().n, 0);
step("a database hiccup, or two servers moving it at once, can't move the price history twice");

/* seats.aero's own answers hold prices it saw weeks ago (77 days in the first real search): they are real, and filed under the day it saw them */
assert.deepEqual((await send([["LAX", "ICN", "economy", day(20), 45000, null, "united", t() - 100 * DAY, "UA", 1]])).j, { kept: 1, skipped: 0 }, "a price seen 100 days ago was refused");
assert.equal((await seen("ICN")).since, new Date((t() - 100 * DAY) * 1000).toISOString().slice(0, 10));
step("a price seats.aero saw up to 180 days ago is kept under that day");

/* sightings from long ago, put straight in the database (moving the clock years ahead would trip the log's own guard) */
const ago = (days) => new Date(Date.now() - days * DAY * 1000).toISOString().slice(0, 10);
const plant = (seen, m) => db.prepare("INSERT INTO prices(o,d,cab,seen,day,miles,taxes,prog,at) VALUES('LAX','LHR','economy',?,?,?,NULL,'united',0)").run(seen, seen, m);
const before = await seen(); plant(ago(366), 1000); plant(ago(364), 900000);
const after = await seen(); assert.equal(after.n, before.n + 1, "a sighting over a year old was used"); assert.deepEqual(after.p.at(-1), [900000, 1]); assert.equal(after.since, ago(364));
db.prepare("UPDATE tries SET n=50000 WHERE k LIKE 'prices:%'").run();
r = await send([line({ d: 30 })]); assert.deepEqual(r.j, { kept: 0, skipped: 0 }); assert.equal((await seen()).n, after.n, "more than 50,000 lines a day");
db.prepare("UPDATE tries SET n=0 WHERE k LIKE 'prices:%'").run(); db.prepare("INSERT INTO tries(k,n,exp) VALUES('prices-full',1,?)").run(t() + HOUR);
r = await send([line({ d: 30 })]); assert.equal(r.j.kept, 0, "lines added with the database full");
wait(2 * HOUR); assert.equal((await send([line({ d: 30 })])).j.kept, 1);
step("the verdict reads only the last year; at most 50,000 lines a day, and none once the database is full");

/* Cloudflare says how big the database is after each write: past 250 MB, nothing more is added for a day */
const prep = env.DB.prepare;
env.DB.prepare = (sql) => { const x = prep(sql); if (!/INSERT INTO prices/.test(sql)) return x; return { bind: (...v) => ({ run: async () => ({ meta: { ...(await x.bind(...v).run()).meta, size_after: 251e6 } }) }) }; };
assert.equal((await send([line({ d: 32 })])).j.kept, 1); env.DB.prepare = prep;
assert.equal((await send([line({ d: 33 })])).j.kept, 0, "lines were added after the database passed 250 MB");
db.prepare("DELETE FROM tries WHERE k='prices-full'").run();
step("once the database passes 250 MB (half the free 500 MB), price history stops growing");

plant(ago(3 * 365 + 1), 5000); plant(ago(3 * 365 - 1), 6000);
db.prepare("DELETE FROM tries WHERE k LIKE 'prices-tidy:%'").run();
await send([line({ d: 37 })]);
assert.deepEqual(db.prepare("SELECT miles FROM prices WHERE miles IN (5000,6000) ORDER BY miles").all().map((x) => x.miles), [5000, 6000], "price history is kept for good: the owner's choice");
assert.deepEqual(Object.keys(db.prepare("SELECT * FROM prices").get()).sort(), ["air", "at", "cab", "d", "day", "low", "miles", "o", "prog", "seen", "taxes"], "price history records who searched");
step("price history is never deleted for its age; nothing about who searched is kept");

/* ---------- the admin's data health card ---------- */
const health = async (w = a) => (await get(w, "people")).j.health;
assert.equal((await get(b, "people")).status, 403); assert.equal((await get({}, "people")).status, 401);
let h = await health();
assert.equal(h.broken, 2, "the cut-off and the broken answer"); assert.ok(h.unsaved >= 4, "the refused save, the 25 MB answer and the two daily limits");
assert.ok(h.saved.n >= 1 && h.saved.at && h.saved.b > 0, "saved answers kept now"); assert.ok(h.prices.n === db.prepare("SELECT COUNT(*) n FROM prices").get().n && h.prices.f && h.prices.on, "price history count left out the day’s first answer");
assert.equal(h.skip, bad.length); assert.equal(h.warn, false);
assert.ok(!/LAX|LHR|FRA|alice|second|economy/.test(JSON.stringify(h)), "the card shows a route or who searched: " + JSON.stringify(h));
r = await post(a, "prices", { rows: [line({ d: 40 })], bad: 60 }); assert.deepEqual(r.j, { kept: 1, skipped: 0 });
h = await health(); assert.equal(h.skip, bad.length + 60); assert.equal(h.warn, true, "much of the data skipped and no warning");
assert.equal(h.problem.text, "60 of 61 prices from a search were skipped as impossible."); assert.ok(Math.abs(h.problem.at - Date.now() / 1000) < 5);
assert.equal((await post(a, "prices", { rows: [], bad: 1001 })).status, 400);
step("the admin's health card: saved answers, price history, skipped lines, unsaved answers and the last problem, with a warning when much is skipped; others get nothing");
console.log("\nSaved answers and price history: all good.");
