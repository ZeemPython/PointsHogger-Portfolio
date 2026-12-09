// The server, on a throwaway copy: every address checked for locks and safety headers, then the break-in tests.
// Run: node tests/server.test.mjs
import assert from "node:assert/strict";
import { CITY_PHOTOS } from "../city-photos.js";
import { spawn } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { suite, ROOT } from "./lib/check.mjs";
import { startCopy, FAKE_KEY } from "./lib/copy.mjs";
import { startSeats } from "./lib/seats.mjs";
import { totp, PUBLIC } from "../worker.js";

const s = suite("server", "Server");
/* every address the server answers, read from the server itself, so a new one is checked without being added here */
const ROUTES = [...readFileSync(ROOT + "/worker.js", "utf8").matchAll(/"(GET|POST) (\/api\/[a-z/]+)"/g)].map((m) => [m[1], m[2]]);
/* the only ones that may answer someone who isn't signed in */
const OPEN = ["GET /api/me", "POST /api/signup", "POST /api/login", "POST /api/logout"];

const seats = await startSeats(); let app;
try {
  app = await startCopy({ seats });
  const call = (method, path, headers = {}) => fetch(app.url + path, { method, headers: { "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json", ...headers }, ...(method === "POST" && { body: "{}" }) });

  await s.check("every address that isn't public refuses someone who isn't signed in", async () => {
    assert.ok(ROUTES.length >= 15, "couldn't read the list of addresses from worker.js");
    for (const [m, p] of ROUTES) {
      if (OPEN.includes(`${m} ${p}`)) continue;
      for (const headers of [{}, { Cookie: "__Host-pointshogger=" + "a".repeat(64) }]) {
        const r = await call(m, p + "?from=LAX&to=LHR&id=" + "A".repeat(20), headers);
        assert.equal(r.status, 401, `${m} ${p} answered ${r.status}`);
      }
    }
    assert.equal(seats.log.length, 0, "seats.aero was asked for someone who wasn't signed in");
    return ROUTES.length + " addresses";
  });
  await s.check("other websites can't send anything that changes your account", async () => {
    for (const [m, p] of ROUTES.filter(([m]) => m === "POST")) {
      assert.equal((await call(m, p, { "Sec-Fetch-Site": "cross-site" })).status, 403, p);
      assert.equal((await call(m, p, { "Content-Type": "text/plain" })).status, 403, p);
    }
  });
  /* a signed-out visitor gets a 404 for the app's files: the headers must be on that answer too */
  await s.check("safety headers are on every kind of answer", async () => {
    for (const p of ["/", "/app.js", "/style.css", "/robots.txt", "/api/me", "/api/nothing", "/nothing-here"]) {
      const h = (await call("GET", p)).headers;
      assert.match(h.get("content-security-policy") ?? "", /default-src 'none'.*frame-ancestors 'none'/, p);
      assert.equal(h.get("x-content-type-options"), "nosniff", p); assert.equal(h.get("referrer-policy"), "no-referrer", p);
      assert.equal(h.get("x-robots-tag"), "noindex, nofollow", p);
      assert.match(h.get("cache-control"), p.startsWith("/api/") ? /no-store/ : /^private, no-cache$/, p);
      if (!p.startsWith("/api/")) assert.equal(h.get("vary"), "Cookie", p);
      assert.ok(!(h.get("access-control-allow-origin")), p);
    }
  });
  await s.check("search engines are asked to stay out: robots.txt turns everything away", async () => {
    const r = await call("GET", "/robots.txt");
    assert.equal(r.status, 200); assert.match(r.headers.get("content-type"), /^text\/plain/);
    assert.match(await r.text(), /^User-agent: \*\r?\nDisallow: \/\r?$/m);
  });
  await s.check("someone signed out learns nothing from /api/me: not the owner, not whether seats.aero is set up", async () => {
    const j = await (await call("GET", "/api/me")).json();
    assert.deepEqual(j, { name: null, stage: null, mfa: false, live: false, owner: false });
  });
  await s.check("the icons are sent as pictures", async () => {
    for (const [p, type] of [["/icon.svg", /^image\/svg\+xml/], ["/icon-192.png", /^image\/png/]]) {
      const r = await call("GET", p);
      assert.equal(r.status, 200, p); assert.match(r.headers.get("content-type"), type, p); assert.equal(r.headers.get("x-content-type-options"), "nosniff", p);
    }
  });
  await s.check("nothing outside the site folder can be downloaded, and the key is never sent out", async () => {
    for (const p of ["/worker.js", "/start.mjs", "/wrangler.jsonc", "/HANDOFF.md", "/tests/known.json", "/..%2fworker.js", "/.wrangler/local/secret.txt"]) {
      const t = await (await call("GET", p)).text();
      assert.ok(!/APP_SECRET|ratiosChecked|CREATE TABLE/.test(t) && !t.includes(FAKE_KEY), p);
    }
    assert.ok(!(await (await call("GET", "/api/me")).text()).includes(FAKE_KEY));
  });
  await s.check("break-in tests (worker.test.mjs) all fail to get in", () => run(["worker.test.mjs", app.url]));
} finally { await app?.stop(); }

/* The lock on the files, on its own fresh copy (the break-in tests need to make its first account, the owner, themselves).
   Every file in site/ is tried, read from the folder, so a new file is covered without being added here */
let lock;
try {
  lock = await startCopy({ seats });
  const SITE = readdirSync(ROOT + "/site");
  const go = (path, cookie, method = "GET", body) => fetch(lock.url + path, { method, redirect: "manual", headers: { "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json", ...(cookie && { Cookie: cookie }) }, ...(body && { body: JSON.stringify(body) }) });
  const cookieOf = (r, was) => (r.headers.get("set-cookie") || "").split(";")[0] || was;
  const unbase32 = (t) => { let v = 0, n = 0; const o = []; for (const c of t) { v = (v << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c); n += 5; if (n >= 8) { o.push((v >>> (n - 8)) & 255); n -= 8; } v &= 255; } return new Uint8Array(o); };
  /* an account fully signed in: asked with the local invite code, then MFA set up */
  async function account(name) {
    let c = cookieOf(await go("/api/signup", null, "POST", { invite: "local", name, email: name + "@example.com", key: "c".repeat(64) }));
    const secret = unbase32((await (await go("/api/mfa", c, "POST", {})).json()).secret);
    c = cookieOf(await go("/api/mfa/confirm", c, "POST", { code: await totp(secret, Math.floor(Date.now() / 30000)) }), c);
    return { c, secret };
  }
  const owner = await account("lockowner");
  const enrolling = cookieOf(await go("/api/signup", null, "POST", { invite: "local", name: "lockhalf", email: "lockhalf@example.com", key: "d".repeat(64) }));
  const halfIn = cookieOf(await go("/api/login", null, "POST", { name: "lockowner", key: "c".repeat(64) }));
  const site = (f) => readFileSync(ROOT + "/site/" + f, "utf8");
  await s.check("signed out, setting up MFA, or with only the password: every file but the sign-in page's few answers 404, with none of its text", async () => {
    assert.deepEqual(PUBLIC, ["/", "/door.css", "/login.js", "/qr.js", "/look.js", "/icon.svg", "/icon-192.png", "/robots.txt"]);
    for (const [who, cookie] of [["signed out", null], ["a made-up ticket", "__Host-pointshogger=" + "a".repeat(64)], ["setting up MFA", enrolling], ["password only", halfIn]]) {
      assert.equal((await (await go("/api/me", cookie)).json()).stage === "full", false, who);
      for (const f of SITE) {
        const r = await go("/" + f, cookie), t = await r.text();
        if (PUBLIC.includes("/" + f)) { assert.equal(r.status, 200, `${who}: /${f}`); continue; }
        assert.equal(r.status, 404, `${who}: /${f} answered ${r.status}`); assert.equal(t, "Not found.", `${who}: /${f}`);
      }
      for (const p of ["/index.html", "/door", "/app", "/people", "/.well-known/x"]) assert.notEqual((await go(p, cookie)).status, 200, `${who}: ${p}`);
      const home = await (await go("/", cookie)).text();
      assert.ok(home.includes("PointsHogger") && home.includes("login.js"), who + ": / must be the sign-in page");
      for (const f of ["app.js", "data.js", "style.css", "planner.js"]) assert.ok(!home.includes(f), `${who}: the sign-in page names ${f}`);
    }
    return SITE.length + " files, 4 kinds of visitor";
  });
  await s.check("fully signed in, / is the app and its files open; people.js goes only to the owner", async () => {
    const home = await (await go("/", owner.c)).text();
    assert.equal(home, site("index.html"));
    for (const f of SITE.filter((f) => f !== "index.html" && f !== "door.html")) { const r = await go("/" + f, owner.c); assert.equal(r.status, 200, f); }
    const guest = await account("lockguest");
    assert.equal((await go("/people.js", guest.c)).status, 404); assert.equal((await go("/app.js", guest.c)).status, 200);
    assert.equal((await go("/", null)).headers.get("vary"), "Cookie");
  });
  await s.check("the People page's addresses refuse everyone but the owner", async () => {
    const someone = "/api/people/log?id=" + "0".repeat(8) + "-0000-0000-0000-" + "0".repeat(12);
    for (const p of ["/api/people", "/api/log", someone]) { assert.equal((await go(p, null)).status, 401, p); assert.equal((await go(p, owner.c)).status, 200, p); }
    for (const p of ["people/approve", "people/deny", "people/code", "people/revoke", "people/restore", "people/delete", "people/mfa", "people/cap", "people/ban", "people/unban"]) assert.equal((await go("/api/" + p, halfIn, "POST", {})).status, 401, p);
    /* someone fully signed in who isn't the admin */
    const other = await account("lockother");
    for (const p of ["/api/people", "/api/log", someone]) assert.equal((await go(p, other.c)).status, 403, p);
    for (const p of ["people/ban", "people/unban", "people/cap"]) assert.equal((await go("/api/" + p, other.c, "POST", { id: "0".repeat(36), email: "x@example.com", flights: 50, hotels: 5 })).status, 403, p);
    assert.equal((await go("/api/calls", owner.c, "POST", { max: 100 })).status, 403, "the admin changed its own limit outside People");
  });
  await s.check("the price bar's address: signed in only, plain airport codes only, and quiet until a route has 30 prices on 5 days", async () => {
    const ask = { from: ["LAX"], cab: "economy", places: [["FRA"], ["CDG"]] };
    assert.equal((await go("/api/levels", null, "POST", ask)).status, 401);
    for (const bad of [{ cab: "any" }, { from: [] }, { from: ["lax"] }, { places: "FRA" }, { places: [["FRA' OR 1=1"]] }, { places: Array(121).fill(["FRA"]) }, { places: [Array(11).fill("FRA")] }])
      assert.equal((await go("/api/levels", owner.c, "POST", { ...ask, ...bad })).status, 400, JSON.stringify(bad).slice(0, 80));
    const t = Math.floor(Date.now() / 1000), on = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const rows = (to, days) => Array.from({ length: 40 }, (_, i) => ["LAX", to, "economy", on(20 + i), 20000 + (i % 4) * 5000, null, "united", t - (i % days) * 86400 - 60]);
    assert.equal((await go("/api/prices", owner.c, "POST", { rows: [...rows("FRA", 5), ...rows("CDG", 4)] })).status, 200);
    const got = await (await go("/api/levels", owner.c, "POST", ask)).json();
    assert.deepEqual(Object.keys(got), ["0"], "4 days of prices is not enough to judge by"); assert.equal(got[0].n, 40); assert.equal(got[0].days, 5);
    assert.deepEqual(got[0].p.sort((a, b) => a[0] - b[0]), [[20000, 10], [25000, 10], [30000, 10], [35000, 10]]);
  });
  await s.check("hotel prices arrive from rooms.aero a night at a time, and reach the page for the whole stay", async () => {
    const was = seats.hotels, at = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const one = (id, pts, cash, nights) => ({ hotel: { id, source: "ihg", name: id }, lowest_award_standard: pts, lowest_cash_standard: cash, currency_code: "USD", standard_date: at, standard_nights: nights, cpp: 0.5 });
    seats.hotels = [one("thirds", 18666, 9100, 3), one("exact", 33750, 20000, 3), one("single", 19333, 9600, 1)];
    try {
      const got = (await (await go(`/api/hotels?location=Nightly&start=${at}&end=${at}&nights=3`, owner.c)).json()).hotels;
      assert.deepEqual(got.map((h) => [h.id, h.pts, h.night, h.cash]), [["thirds", 56000, 18666, 27300], ["exact", 101250, 33750, 60000], ["single", 19333, 19333, 9600]]);
    } finally { seats.hotels = was; }
  });
  await s.check("one hotel's nights, room types, pictures and booking links: only plain https addresses come through, one search each", async () => {
    const on = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), ask = (p) => go("/api/" + p, owner.c);
    const before = seats.log.length, found = (await (await ask(`hotels?location=Pictures&start=${on(30)}&end=${on(30)}&nights=3`)).json()).hotels;
    assert.deepEqual([found[0].lat, found[0].lng, found[0].img, found[0].addr], [37.789, -122.407, "https://img.hotels.invalid/h1.jpg", "345 Stockton St"]);
    assert.equal(found.find((h) => h.id === "h5").img, "", "a picture that isn't https got through");
    assert.deepEqual([found.find((h) => h.id === "h7").lat, found.find((h) => h.id === "h7").lng], [null, null]);
    const got = (await (await ask(`hotel?id=h1&start=${on(30)}&end=${on(57)}`)).json()).nights;
    const q = seats.log.at(-1).query; assert.deepEqual([q.hotel_id, q.nights, q.start_date, q.end_date], ["h1", "1", on(30), on(57)], "with no length given, one night");
    assert.ok(got.length > 20 && got.every((n) => n.pts > 0 && n.date), "nights with nothing on points are left out");
    assert.ok(got.every((n) => !("link" in n)), "the list of nights has no booking link: rooms.aero sends it with one night");
    const roomAnswer = await (await ask(`rooms?id=${got[0].id}`)).json(), rooms = roomAnswer.rooms;
    assert.deepEqual([roomAnswer.link, roomAnswer.label, roomAnswer.date], [`https://www.example.com/hotel/h1?in=${got[0].date}`, "Book on the pretend site", got[0].date].map((x, i) => (i === 0 && got[0].date.endsWith("1") ? "" : x)), "the booking link comes with the room answer, https only");
    assert.deepEqual(rooms.map((r) => [r.name, r.pts, r.img]), [["1 King Bed", 6500, "https://img.hotels.invalid/room1.jpg"], ["<b>Odd</b> Room", 7000, ""], ["Junior Suite", 13000, ""]]);
    assert.equal(seats.log.length, before + 3);
    await ask(`hotel?id=h1&start=${on(30)}&end=${on(57)}`); await ask(`rooms?id=${got[0].id}`); assert.equal(seats.log.length, before + 3, "asking again within half an hour cost a search");
    /* a stay of three nights asks for three-night prices, as the list does (a real hotel lists some arrival days for 3 nights and not for 1) */
    const three = (await (await ask(`hotel?id=h1&start=${on(30)}&end=${on(40)}&nights=3`)).json()).nights; assert.equal(seats.log.at(-1).query.nights, "3"); assert.ok(three.length > 3);
    for (const bad of ["nights=0", "nights=6", "nights=x"]) assert.equal((await ask(`hotel?id=h1&start=${on(30)}&end=${on(31)}&${bad}`)).status, 400, bad);
    for (const bad of [`hotel?id=../x&start=${on(30)}&end=${on(31)}`, `hotel?id=h1&start=${on(30)}&end=${on(90)}`, "hotel?id=h1&start=2027-02-30&end=2027-03-01", "rooms?id=a/b", "rooms?id=..%2Fsearch", "spot?q=<script>", "photo?city="])
      assert.equal((await ask(bad)).status, 400, bad);
    assert.equal(seats.log.length, before + 4, "something refused was still asked outside");
  });
  await s.check("looking up a spot isn't a search, sends no key and nothing about who asked, and is kept", async () => {
    const ask = (p) => go("/api/" + p, owner.c), before = seats.log.length;
    assert.deepEqual(await (await ask("spot?q=Ferry%20Building&near=San%20Francisco")).json(), { lat: 37.7955, lng: -122.3937, name: "Ferry Building, San Francisco" });
    assert.deepEqual(await (await ask("spot?q=nowhere%20at%20all")).json(), { none: true });
    const sent = seats.log.slice(before);
    assert.ok(sent.length === 2 && sent.every((x) => !x.key && x.agent === "personal-travel-search/1.0"), "the key or a telling name went to an outside lookup");
    assert.equal(sent[0].query.q, "Ferry Building, San Francisco");
    await ask("spot?q=Ferry%20Building&near=San%20Francisco"); assert.equal(seats.log.length, before + 2, "asked again for something already looked up");
  });
  /* the owner's hotel searches were counted but never shown, so the top bar sat at 1,000 (Dec 8) */
  await s.check("each hotel search is counted on its own and told to the page, and a repeat within half an hour is free", async () => {
    const at = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10), calls = async () => (await go("/api/calls", owner.c)).json(), q = `/api/hotels?location=Counting&start=${at}&end=${at}&nights=3`;
    const one = await calls(); assert.ok(Number.isInteger(one.hused) && one.hused >= 0 && one.hotels > one.hused, JSON.stringify(one));
    await go(q, owner.c); const two = await calls(); assert.equal([two.hused - one.hused, two.used - one.used].join(), "1,0", "a hotel search wasn't counted, or counted as a flight");
    await go(q, owner.c); assert.equal((await calls()).hused, two.hused, "a repeat was counted");
  });
  await s.check("a place rooms.aero can't find, or one with too many hotels, is said in plain words and not as a fault", async () => {
    const at = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), ask = (p) => go(`/api/hotels?location=${p}&start=${at}&end=${at}&nights=3`, owner.c);
    for (const [place, words] of [["Nowhereland", "rooms.aero couldn’t find that place."], ["Everywhere", "That place has too many hotels for one search. Try a smaller area."]]) {
      const r = await ask(place); assert.equal(r.status, 400, place); assert.equal((await r.json()).error, words, place);
    }
    /* a place as big as a state is answered, but cut short (real answer for "California": 100 hotels, has_more and hotels_limited true): the page is told */
    const [big, small] = await Promise.all(["California", "Oakland"].map(async (p) => (await ask(p)).json()));
    assert.deepEqual([big.more, small.more], [true, false], "a cut short list wasn't flagged");
  });
  /* Wikipedia refuses an app that asks for dozens of photos at once: the first full test found it */
  await s.check("a city's picture comes from the kept list: nothing outside is asked, however many are wanted at once", async () => {
    const before = seats.log.length, cities = Object.keys(CITY_PHOTOS).slice(0, 60);
    const got = await Promise.all(cities.map(async (c) => (await go("/api/photo?city=" + encodeURIComponent(c), owner.c)).json()));
    got.forEach((p, i) => assert.deepEqual([p.img, p.by, p.license, p.page], CITY_PHOTOS[cities[i]], cities[i]));
    for (const none of ["Nowhere", "constructor", "toString"]) assert.deepEqual(await (await go("/api/photo?city=" + none, owner.c)).json(), { none: true }, none);
    assert.equal(seats.log.length, before, "something outside was asked");
    assert.doesNotMatch(readFileSync(new URL("../worker.js", import.meta.url), "utf8"), /wikipedia\.org|wikimedia\.org/, "the server calls Wikipedia while the app is in use");
  });
} finally { await lock?.stop(); seats.stop(); }

await s.check("live-search calls and limits (live.test.mjs)", () => run(["live.test.mjs"]));
await s.check("the preview copy for looking at changes starts (tests/preview.mjs)", () => run(["tests/preview.mjs", "--once"]));
s.done();

function run([file, ...args]) {
  return new Promise((ok, no) => {
    const env = { ...process.env }; delete env.SEATS_AERO_API_KEY; delete env.POINTSHOGGER_REAL_KEY;
    const c = spawn(process.execPath, [ROOT + "/" + file, ...args], { cwd: ROOT, env });
    let out = ""; for (const x of [c.stdout, c.stderr]) x.on("data", (d) => (out += d));
    const t = setTimeout(() => c.kill(), 180000);
    c.on("exit", (code) => { clearTimeout(t); code === 0 ? ok(out.split("\n").filter((l) => l.startsWith("ok")).length + " steps") : no(new Error(out.split("\n").filter(Boolean).slice(-14).join("\n"))); });
  });
}
