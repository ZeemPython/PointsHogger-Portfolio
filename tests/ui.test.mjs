// Uses the app like you would, in a hidden browser, against a pretend seats.aero with known flights.
// Every number expected below was worked out by hand from the flights in tests/lib/seats.mjs.
// Run: node tests/ui.test.mjs
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { suite, OUT, ROOT, KNOWN } from "./lib/check.mjs";
import { startCopy, sleep } from "./lib/copy.mjs";
import { startSeats, day, REACH, nightCost } from "./lib/seats.mjs";
import { openBrowser } from "./lib/browser.mjs";
import { lookAtScreen } from "./lib/screen.mjs";
import { totp } from "../worker.js";
import { CITY_PHOTOS } from "../city-photos.js";
import { range, medDate, longDate, shortDate } from "../site/rules.js";

const s = suite("screens", "Screens in a real browser");
const SHOTS = OUT + "/screens";
rmSync(SHOTS, { recursive: true, force: true }); mkdirSync(SHOTS, { recursive: true });
const screens = [], findings = new Map(), only = process.env.POINTSHOGGER_ONLY;

/* no map or city pictures from the real outside sites while testing */
const NO_TILES = ["*tile.openstreetmap.org*", "*wikimedia.org*", "*wikipedia.org*"];
let seats, app, sample, b;
const pw = "T!" + randomBytes(12).toString("base64url"), pw2 = "N!" + randomBytes(12).toString("base64url");

/* ---------- helpers ---------- */
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "");
/* look at the screen as it is: computer and phone, light and dark */
const SIZES_SEEN = [["computer", "light"], ["computer", "dark"], ["phone", "light"], ["phone", "dark"]];
async function look(title, sizes = SIZES_SEEN) {
  const shots = [];
  for (const [size, scheme] of sizes) {
    await b.view(size, scheme); await sleep(120); await b.settle();
    for (const f of await b.run(lookAtScreen, size === "phone")) note(f, size, scheme, title);
    const file = `${slug(title)}-${size}-${scheme}.jpg`; await b.shot(`${SHOTS}/${file}`); shots.push({ size, scheme, file: "screens/" + file });
  }
  screens.push({ title, shots });
  await b.view("computer", "light"); await b.settle();
}
function note(f, size, scheme, title) {
  const key = [f.rule, size, f.rule === "faint" ? scheme : "", f.where].filter(Boolean).join(" | ");
  if (!findings.has(key)) findings.set(key, { key, rule: f.rule, detail: f.detail, where: f.where, size, scheme, screen: title });
}
/* a photo along the top of a card meets its edges: never short of them, never past them */
const photoMeets = async (photo, card) => eq(await b.run((p, c) => [...document.querySelectorAll(p)].filter((e) => e.getClientRects().length).map((e) => { const a = e.closest(c).getBoundingClientRect(), z = e.getBoundingClientRect(); return Math.max(Math.abs(z.left - a.left), Math.abs(a.right - z.right)); }).filter((gap) => gap > 2), photo, card), [], "a photo doesn't meet its card's edges: " + photo);
let broken = false;
async function step(title, fn, { allow = () => false, known } = {}) {
  if (broken) return;
  b.problems.length = 0;
  const ok = await s.check(title, async () => {
    const out = await fn(); const bad = b.problems.filter((p) => !allow(p));
    assert.equal(bad.length, 0, "the browser reported: " + bad.map((p) => p.text).join("; "));
    return out;
  }, { known });
  if (!ok && !known) { broken = true; try { await b.shot(`${SHOTS}/failed-${slug(title)}.jpg`); } catch { /* browser gone */ } }
}
/* each part starts from a freshly opened home page, so one failure doesn't spoil the rest */
async function part(name, fn) {
  if (only && !name.includes(only) && name !== "Signing up") return;
  broken = false;
  try {
    if (name !== "Signing up") { Object.assign(seats, { fail: 0, cut: false, seat: "succeeded", price: {}, gone: "" }); await b.view("computer", "light"); await b.goto(app.url + "/#"); await b.run(() => { sessionStorage.removeItem("testBonus"); sessionStorage.removeItem("testHotelBonus"); sessionStorage.removeItem("testFactsAge"); sessionStorage.removeItem("testDeals"); }); await b.reload(); }
    await fn();
  } catch (e) { await s.check(name, () => { throw e; }); }
}
const has = (text, ...parts) => { for (const p of parts) assert.ok(String(text).toLowerCase().includes(String(p).toLowerCase()), `expected “${p}” in “${String(text).slice(0, 300)}”`); };
const hasNot = (text, p) => assert.ok(!String(text).toLowerCase().includes(p.toLowerCase()), `didn’t expect “${p}” in “${String(text).slice(0, 300)}”`);
const eq = (a, z, what) => assert.deepEqual(a, z, what);
/* a day n days back, written the way the app writes dates */
const daysBack = (n) => new Date(new Date().setDate(new Date().getDate() - n)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const toast = (words) => b.until("the message “" + words + "”", (w) => document.getElementById("toast").textContent.includes(w), [words], 20000);
const see = (sel, words = "", ms) => b.until(`${sel} ${words}`, (x, w) => [...document.querySelectorAll(x)].some((e) => e.getClientRects().length && e.innerText.toLowerCase().includes(w.toLowerCase())), [sel, words], ms);
/* the hotel “Where” box opens the same list the flight boxes do */
const stayAt = async (place) => { await b.click("#hloc"); await b.type("#pk", place, { leave: false }); await b.key("Enter"); };
/* an opened flight keeps its extras folded away: opens them all */
const unfold = () => b.run(() => document.querySelectorAll(".det details").forEach((d) => (d.open = true)));
const saved = async (change) => {
  await sleep(900);
  await b.run(async (patch) => { const d = await (await fetch("/api/data")).json(); const r = await fetch("/api/data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ver: d.ver, data: { ...d.data, ...patch } }) }); if (!r.ok) throw new Error("couldn't set up saved data"); }, change);
  await b.reload();
};
const data = async () => { await sleep(900); return b.run(async () => (await (await fetch("/api/data")).json()).data); };
async function pickDay(date) {
  for (let i = 0; i < 14; i++) {
    if (await b.has("#c-" + date)) return b.click("#c-" + date);
    await b.click(date < (await b.run(() => document.querySelector(".md button").id.slice(2))) ? "#cprev" : "#cnext");
  }
  throw new Error("never found " + date + " in the date picker");
}
async function pickPlace(button, typed) { await b.click(button); await b.type("#pk", typed, { leave: false }); await b.key("Enter"); }
/* fill in the search bar from the home page and press Search */
async function search(to, { kind = "one", n = 1, days, back } = {}) {
  await b.goto(app.url + "/#");
  await b.click("#ftrip-" + kind); await pickPlace("#fto", to);
  if (days) { await b.click("#fdates"); await pickDay(day(days[0])); await pickDay(day(days[1])); await b.click("[data-do=cdone]"); }
  if (back) { await b.click("#fback"); await pickDay(day(back[0])); await pickDay(day(back[1])); await b.click("[data-do=cdone]"); }
  await b.choose("#fcabin", "economy"); await b.choose("#fn", n);
  await b.click(".bar .go");
}
const flights = () => b.texts("ul.fl .fr");
/* after the app is reopened, a saved search waits to be asked for */
const showAgain = async () => { await see("#showf"); await b.click("#showf"); };
const tabNames = () => b.texts(".tab a");
/* "Your top 5": the places listed, in order */
const ranked = () => b.texts(".ranks .rank b.place");
const searches = (from) => seats.log.slice(from).filter((x) => x.path === "/search");
/* the tips on screen now, by id: there is never more than one */
const coaches = () => b.run(() => [...document.querySelectorAll(".coach")].filter((e) => e.getClientRects().length).map((e) => e.id));
/* the colours the icon is wearing now, in the top bar and in the browser tab, and how big it is drawn */
const icons = () => b.run(() => {
  const mark = document.querySelector(".logo .mark"), box = mark.getBoundingClientRect();
  const href = document.querySelector("link[rel=icon]").getAttribute("href");
  const tab = href.startsWith("data:image/svg+xml,") ? new DOMParser().parseFromString(decodeURIComponent(href.slice(19)), "image/svg+xml") : null;
  const parts = [[".i1", "stop-color"], [".i2", "stop-color"], [".i3", "fill"]];
  return { bar: parts.map(([c, a]) => getComputedStyle(mark.querySelector(c)).getPropertyValue(a)), tab: tab && parts.map(([c, a]) => tab.querySelector(c)?.getAttribute(a)), size: [Math.round(box.width), Math.round(box.height)] };
});
const BLUE = ["rgb(56, 189, 248)", "rgb(29, 78, 216)", "rgb(141, 180, 242)"];
/* is that day pressable on the calendar? (moves to its month) */
async function calDay(n) {
  const k = day(n);
  for (let i = 0; i < 4; i++) {
    const m = await b.run(() => document.querySelector(".days button[id], .days button")?.getAttribute("aria-label"));
    if (await b.has("#d-" + k)) return (await b.texts("#d-" + k + " b"))[0];
    const disabled = await b.run((label) => !!document.querySelector(`.days button[disabled][aria-label^="${label},"]`), new Date(k + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }));
    if (disabled) return "no seats";
    await b.click(new Date(k) < new Date(Date.parse(m?.split(",").slice(0, 2).join(",")) || 0) ? "#mp" : "#mn");
  }
  return "month not found";
}
/* MFA is required for every account: each one's secret is read off its set-up screen, and every code is used once */
const secrets = {}, lastStep = {};
const unbase32 = (t) => { let v = 0, n = 0; const o = []; for (const c of t) { v = (v << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c); n += 5; if (n >= 8) { o.push((v >>> (n - 8)) & 255); n -= 8; } v &= 255; } return new Uint8Array(o); };
async function mfaCode(name) {
  for (;;) {
    const at = Math.floor(Date.now() / 30000), next = Math.max((lastStep[name] ?? -9) + 1, at);
    if (next <= at + 1) { lastStep[name] = next; return totp(secrets[name], next); }
    await sleep(30000 - (Date.now() % 30000) + 300);
  }
}
/* the set-up screen every new account gets: read the key, type a code, keep the recovery codes, then the app opens */
async function setUpMfa(name, shots = false) {
  await see("h1", "Set up an authenticator app", 20000); assert.ok(await b.has(".qr svg"), "no QR code");
  if (shots) await look("MFA setup");
  secrets[name] = unbase32((await b.text(".key32")).replace(/\s/g, "")); lastStep[name] = -9;
  await b.type("#c", await mfaCode(name)); await b.click("#lgo"); await see("h1", "Save your recovery codes");
  const list = await b.texts(".codes li"); eq(list.length, 8);
  if (shots) { await look("Recovery codes"); await b.click("#copy"); }
  await b.click("#lgo", "I saved them"); await see("#nav", "Flights", 20000);
  return list;
}
/* from the sign-in page: password, then a code from the authenticator */
async function signInAs(name, password) {
  await see("h1", "Sign in"); await b.type("#u", name); await b.type("#p", password); await b.click("#lgo");
  await see("h1", "Enter your code"); await b.type("#c", await mfaCode(name)); await b.click("#lgo"); await see("#nav", "Flights", 20000);
}
const signOutNow = async () => { await b.goto(app.url + "/#settings"); await see("h1", "Settings"); await b.click("#out"); await see("h1", "Sign in"); };
/* asking to join from the sign-in page */
async function askToJoin(name, password, invite = "") {
  await see("h1", "Sign in"); await b.click("#alt"); await see("h1", "Ask to join");
  await b.type("#u", name); await b.type("#e", name + "@example.com"); await b.type("#p", password); await b.type("#p2", password); if (invite) await b.type("#i", invite); await b.click("#lgo");
}
let testerCodes = [];

try {
  seats = await startSeats(); app = await startCopy({ seats }); b = await openBrowser();
  await b.send("Network.setBlockedURLs", { urls: NO_TILES });
  /* the real limited-time bonuses change with the date, so the screens are tried without them. A step can put in a made-up one */
  await b.send("Page.addScriptToEvaluateOnNewDocument", { source: `Object.defineProperty(window, "PointsHoggerData", { configurable: true, set(v) {
    v.BONUS?.splice(0, v.BONUS.length, ...JSON.parse(sessionStorage.getItem("testBonus") || "[]"));
    v.HOTELBONUS?.splice(0, v.HOTELBONUS.length, ...JSON.parse(sessionStorage.getItem("testHotelBonus") || "[]"));
    /* the card deals on the page change with the date too, so a step can put in made-up ones */
    if (sessionStorage.getItem("testDeals")) v.DEALS?.splice(0, v.DEALS.length, ...JSON.parse(sessionStorage.getItem("testDeals")));
    /* the checked dates move with the calendar, so each block is made to have been checked 5 days ago, or testFactsAge days ago */
    const d = new Date(), two = (n) => String(n).padStart(2, "0");
    d.setDate(d.getDate() - (+sessionStorage.getItem("testFactsAge") || 5));
    for (const f of Object.values(v.FACTS || {})) f.on = d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
    Object.defineProperty(window, "PointsHoggerData", { value: v, writable: true, configurable: true });
  } });` });

  await part("Signing up", async () => {
    await step("a stranger gets only the small sign-in page; a wrong invite code is refused, and asking to join without one says “Request sent”", async () => {
      await b.goto(app.url); await see("h1", "Sign in"); await look("Sign in");
      /* one line says what the app is for; nothing else about it is told to a stranger */
      eq(await b.text(".band"), "PointsHogger Get the most out of your travel card points.");
      eq(await b.run(async () => { const i = new Image(); i.src = "icon.svg"; await i.decode(); return i.naturalWidth > 0; }), true, "icon.svg doesn't draw");
      eq(await b.run(async () => [document.querySelectorAll("#nav, #search, footer").length, (await fetch("/app.js")).status, (await fetch("/style.css")).status, (await fetch("/data.js")).status]), [0, 404, 404, 404], "the app's files before signing in");
      await askToJoin("stranger", pw, "wrong-code"); await see("#lerr", "That invite code isn’t right."); eq(await b.run(() => document.querySelector("h1").textContent), "Ask to join", "a wrong invite code moved on to the next page");
      await b.goto(app.url); await see("h1", "Sign in");
      await askToJoin("stranger", pw); await see("h1", "Request sent"); await look("Request sent");
      has(await b.text("#view"), "If it can be approved"); eq(await b.run(async () => (await (await fetch("/api/me")).json()).stage), null, "asking signed someone in");
      await b.click("#alt", "Back to sign in"); await see("h1", "Sign in");
      await b.type("#u", "stranger"); await b.type("#p", pw); await b.click("#lgo"); await see("#lerr", "Wrong username or password, or not approved yet.");
    }, { allow: (p) => p.status === 401 || p.status === 403 || p.status === 404 });
    await step("an account made with the invite code sets up MFA first, then the app opens", async () => {
      await b.click("#alt"); await see("h1", "Ask to join"); await look("Ask to join");
      await b.type("#u", "tester"); await b.type("#e", "tester@example.com"); await b.type("#p", pw); await b.type("#p2", pw); await b.type("#i", "local"); await b.click("#lgo");
      testerCodes = await setUpMfa("tester", true);
      await see("h1", "Get the most out of your travel card points.", 20000); await look("Home, first time");
      eq(await icons(), { bar: BLUE, tab: BLUE, size: [32, 32] }, "the icon before anyone has chosen a colour");
    });
    await step("the first visit is calm: one sentence, the goals in order, and nothing about prices that aren’t there yet", async () => {
      eq(await b.texts("h1"), ["Get the most out of your travel card points."]); has(await b.text("#search"), "Get the right cards, earn more, and spend points on flights and hotels.");
      has(await b.text(".start"), "What do you want to do?", "Flying from Los Angeles, guessed from your location.", "How it works", "Prices are not confirmed.");
      eq(await b.texts(".start li .btn"), ["Find a card deal", "Add my cards and points", "Find a flight", "Find a hotel on points", "See cheap flights from Los Angeles"], "the goals, in the order points are got and spent");
      /* the owner's own daily limit, not the whole app's 1,000 */ has(await b.text(".start"), "Uses about 7 of your 450 daily searches."); has(await b.text("#ex"), "Show me an example: Los Angeles to London (up to 2 searches)");
      eq(await b.run(() => document.querySelectorAll("#view .top5, #dwhen, .tabs, #view .empty, .coach").length), 0, "the first visit shows things that have nothing to show yet");
      hasNot(await b.text("#view"), "No prices saved"); eq(await b.run(() => document.querySelector("#view .btn:not(.soft):not(.plain)")), null, "a filled button competes with Search");
      /* the box of searches left has no number before the first search: no dash on a computer, and out of the way on a phone */
      eq(await b.text("#calls"), "Searches");
      for (const width of [320, 375]) {
        await b.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: true }); await sleep(250); await b.settle();
        eq(await b.run(() => [document.documentElement.scrollWidth <= innerWidth, getComputedStyle(document.getElementById("calls")).display]), [true, "none"], "the first visit at " + width + " wide");
      }
      await b.view("computer", "light");
    });
    await step("picking where you fly from, by typing an airport code", async () => {
      await b.click("[data-do=sethome]"); await b.type("#pk", "lax", { leave: false }); await look("Place picker"); await b.key("Enter");
      await see(".start", "Flying from Los Angeles LAX."); eq((await data()).home, ["LAX"]); hasNot(await b.text(".start"), "guessed");
      eq((await b.texts(".start li .btn")).at(-1), "See cheap flights from Los Angeles LAX"); has(await b.text("#ex"), "Show me an example: Los Angeles LAX to London (up to 2 searches)");
      await look("Home, first time, with a home airport");
    });
    await step("each goal goes to its place, and “Find a flight” opens the “Where to?” list without a search", async () => {
      const asked = seats.log.length;
      for (const [goal, title] of [["Find a card deal", "Card deals"], ["Add my cards and points", "My points"], ["Find a hotel on points", "Hotels"]]) { await b.click(".start li a", goal); await see("h1", title); await b.goto(app.url + "/#"); await see(".start"); }
      for (const size of ["computer", "phone"]) {
        await b.view(size, "light"); await sleep(250); await b.settle(); await b.click("#go-find"); await see(".pop #pk");
        eq(await b.run(() => document.querySelector(".pop").getAttribute("aria-label")), "Where to?", size); await b.key("Escape");
      }
      await b.view("computer", "light"); await b.reload(); assert.ok(await b.has(".start"), "looking around ended the first visit"); eq(seats.log.length, asked, "a goal used a search");
    });
    await step("the example opens a London search for at most 2 searches, and doing only what each tip says reaches “How to pay”", async () => {
      const asked = seats.log.length; await b.click("#ex"); await see("ul.fl .fr"); has(await b.text("h1"), "Los Angeles LAX to London");
      assert.ok(seats.log.length - asked <= 2, `the example used ${seats.log.length - asked} searches`); eq((await b.texts("h1")).length, 1);
      eq(await coaches(), ["co-day"]); has(await b.text("#co-day"), "Tip", "Press a day");
      await b.click(".best button:not([aria-pressed=true])"); await see("ul.fl .fr"); eq(await coaches(), ["co-flight"]); has(await b.text("#co-flight"), "Press a flight");
      await b.click("ul.fl .fr"); await see(".det h3", "How to pay"); eq(await coaches(), ["co-pay"]); has(await b.text("#co-pay"), "which card’s points to send");
      eq(await b.run(() => { const g = document.querySelector("#co-pay button"); return [g.textContent, g.getAttribute("aria-label")]; }), ["Got it", "Got it, hide this tip"]);
      await look("Example, with a tip");
      let d = await data(); eq([d.set.started, d.set.seen], [true, ["day", "flight"]], "what the account remembers");
      /* “Got it” puts a tip away for good, and the next one has its own reason: nothing is tracked yet */
      await b.click("#co-pay button"); eq(await coaches(), ["co-track"]); has(await b.text("#co-track"), "Track price"); await b.click("#co-track button"); eq(await coaches(), []);
      d = await data(); eq(d.set.seen, ["day", "flight", "pay", "track"]);
    });
    await step("after that the home page is the usual one: no welcome, no tips seen before, and no row for a lone “Cheap flights” tab", async () => {
      await b.goto(app.url + "/#"); await see("h1", "Cheap flights from Los Angeles"); eq((await b.texts("h1")).length, 1);
      assert.ok(!(await b.has(".start")), "the welcome is still there"); eq(await coaches(), []); eq(await tabNames(), ["London"]); assert.ok(await b.has(".tabs"));
      await b.click("[data-do=shut]"); await toast("Closed London"); assert.ok(!(await b.has(".tabs")), "a row with only the “Cheap flights” tab"); has(await b.text("#view"), "No prices saved for this yet");
      await b.reload(); await see("h1", "Cheap flights from Los Angeles"); assert.ok(!(await b.has(".start")), "the welcome came back after reopening");
    });
  });
  if (broken) throw new Error("Couldn't sign up, so nothing else was tried.");

  await part("My points", async () => {
    await step("typed balances count only once their card is added", async () => {
      await b.goto(app.url + "/#points");
      for (const [bank, typed] of [["chase", "100k"], ["amex", "50,000"], ["cap1", "60000"], ["citi", "40k"], ["bilt", "20,000"]]) await b.type("#pt-" + bank, typed);
      has(await b.text(".stats"), "270,000 total points", "20,000 ready to use", "$300 worth about"); has(await b.text(), "Add your card so these points count.");
      for (const [bank, card] of [["chase", "csp"], ["amex", "ago"], ["cap1", "ovx"], ["citi", "tse"]]) await b.choose("#ad-" + bank, card);
      has(await b.text(".stats"), "270,000 ready to use", "$4,050 worth about"); hasNot(await b.text(".stats"), "total points");
    });
    await step("airline miles and cards can be added and removed", async () => {
      await b.choose("#addmiles", "united"); await b.type("#mi-united", "5,000");
      await b.choose("#addmiles", "delta"); await b.click("#rm-delta"); await b.choose("#ad-chase", "cfu"); await b.click("#rc-cfu");
      has(await b.text(".stats"), "275,000 ready to use", "$4,125 worth about"); hasNot(await b.text(".stats"), "total points");
      has((await b.texts("tbody tr")).find((t) => t.startsWith("Aeromexico")), "1,600", "1,000");
      /* one colour a bank, beside its name, on its card and over its column */
      for (const where of [".card.bank h2", "thead th"]) eq(await b.run((w) => [...document.querySelectorAll(w + " .bdot")].map((e) => e.className.split(" ")[1]), where), ["b-chase", "b-amex", "b-cap1", "b-citi", "b-bilt"], where);
      await look("My points");
      /* on a phone every bank fits across the screen: nothing to swipe sideways for */
      for (const width of [320, 375]) {
        await b.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: true }); await sleep(250); await b.settle();
        if (!(await b.has("table"))) await b.click("#where");
        eq(await b.run(() => { const e = document.querySelector("table").parentElement; return Math.max(0, e.scrollWidth - e.clientWidth); }), 0, "the transfer table runs off the side at " + width + " wide");
      }
      await b.view("computer"); await b.reload();
      eq(await b.run(() => document.getElementById("pt-chase").value), "100,000"); const d = await data();
      eq([d.points, d.miles, [...d.cards].sort()], [{ chase: 100000, amex: 50000, cap1: 60000, citi: 40000, bilt: 20000 }, { united: 5000 }, ["ago", "csp", "ovx", "tse"]]);
    });
    await step("the transfer table says when its facts were checked, and warns only once they are old", async () => {
      await b.goto(app.url + "/#points"); await see("h1", "My points"); const on = daysBack(5);
      has(await b.text("#view"), `Transfer rates to airlines checked ${on}`, `Limited-time transfer bonuses checked ${on}`); hasNot(await b.text("#view"), "May be out of date");
      await b.run(() => sessionStorage.setItem("testFactsAge", "45")); await b.reload(); await see("h1", "My points");
      has(await b.text("#view"), "May be out of date: transfer rates to airlines (45 days old) and limited-time transfer bonuses (45 days old). Check with your bank before sending points.");
      eq(await b.run(() => document.querySelectorAll(".fresh.old").length), 1); await look("My points, old facts");
      await b.run(() => sessionStorage.removeItem("testFactsAge")); await b.reload(); await see("h1", "My points");
    });
    await step("travelling with someone: a second wallet, typed by hand in this account, kept apart from yours", async () => {
      await b.goto(app.url + "/#points"); await see("h1", "My points"); hasNot(await b.text("#view"), "Their name");
      await b.click("#duo"); await see("#w2name"); await b.type("#w2name", "Sam"); await see("h2.sub", "Sam’s points");
      await b.type("#pt2-chase", "10k"); await b.choose("#ad2-chase", "cip"); await b.click("#rc2-cip"); await b.choose("#ad2-chase", "cip");
      await b.choose("#addmiles2", "united"); await b.type("#mi2-united", "1,000"); await b.choose("#addmiles2", "delta"); await b.click("#rm2-delta");
      has(await b.text(".stats"), "275,000 ready to use", "$4,125 worth about");
      const d = await data(); eq(d.w2, { on: true, name: "Sam", cards: ["cip"], points: { chase: 10000 }, miles: { united: 1000 } }); eq([d.points.chase, d.miles], [100000, { united: 5000 }], "Sam’s points went into your own wallet");
      await look("My points, travelling with someone");
      await b.click("#duo"); hasNot(await b.text("#view"), "Sam’s points"); eq((await data()).w2.on, false);
    });
  });

  /* the label over results says they are not live or confirmed, and no more: each price carries its own age */
  const plainLabel = async () => { const words = await b.text(".stale"); has(words, "not live", "Not confirmed: check the actual booking"); assert.ok(!/ago|newest|oldest|last checked|when seats.aero|doesn’t say/i.test(words), "the label says more than that: " + words); };
  await part("Cheap flights", async () => {
    const tile = async (city) => (await b.texts(".tile")).find((t) => t.startsWith(city));
    await step("Get prices shows the right cheapest price and taxes for each city", async () => {
      await look("Cheap flights, nothing saved"); const started = Date.now(); await b.click("#getd"); await see(".tile strong");
      has(await tile("London"), "12,000", "+ $159 taxes", "Chase points"); has(await tile("Paris"), "18,000", "+ $99 taxes"); has(await tile("Frankfurt"), "35,000", "+ $6 taxes");
      has(await tile("New York"), "7,500", "+ $6 taxes"); has(await tile("Toronto"), "8,500", "+ about $22 taxes");
      has(await b.text("#calls"), seats.left.toLocaleString("en-US")); await plainLabel();
      /* the “fits your points” line is one line beside its tick: it once wore the hotel “How to pay” box’s style, which shares its name */
      eq(await b.run(() => { const p = document.querySelector(".tile .pay.ok"); return [getComputedStyle(p).marginTop, p.getBoundingClientRect().height < 30]; }), ["0px", true], "the “fits your points” line is laid out like the hotel pay box");
      assert.ok(!(await b.has("#dcabin")) && !(await b.has("#dn")), "cabin and travelers are offered twice"); hasNot(await b.text("#view .head"), "departing");
      return `${((Date.now() - started) / 1000).toFixed(1)} s`;
    });
    await step("the prices come early on a computer: one row of controls, no empty card, and the warning in the heading", async () => {
      const [top, tall] = await b.run(() => [document.querySelector(".tile").getBoundingClientRect().top + scrollY, innerHeight]);
      assert.ok(top < tall * 0.55, `the first price starts ${Math.round(top)} px down a ${tall} px screen`);
      await photoMeets(".tiles .tile .cpic", ".tw");
      eq(await b.run(() => [document.querySelectorAll("#view .chips, #view .tools").length, !!document.querySelector(".head .stale"), !!document.querySelector("#view .top5")]), [1, true, false]);
      const mids = await b.run(() => [...document.querySelector("#view .tools").children].filter((e) => e.getClientRects().length).map((e) => [e.id || e.className, Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2), Math.round(e.getBoundingClientRect().width)]));
      assert.ok(Math.max(...mids.map((m) => m[1])) - Math.min(...mids.map((m) => m[1])) < 12, "the controls take more than one row: " + JSON.stringify(mids));
    });
    await step("a tip shows only for its reason: “Fits my points” with points saved, “Add cards” with none, and neither once seen", async () => {
      eq(await coaches(), ["co-mine"]); has(await b.text("#co-mine"), "Fits my points");
      const had = await data();
      try {
        await saved({ points: {}, miles: {}, cards: [] }); await see(".tile strong"); eq(await coaches(), ["co-cards"]); has(await b.text("#co-cards"), "Add your cards"); await look("Cheap flights, with a tip");
        await b.click("#co-cards a"); await see("h1", "My points");
      } finally { await saved({ points: had.points, miles: had.miles, cards: had.cards }); }
      await b.goto(app.url + "/#"); await see(".tile strong"); eq(await coaches(), ["co-mine"]);
      await b.click("#dmine"); eq(await coaches(), [], "using the button a tip is about puts the tip away"); await b.click("#dmine");
      await sleep(600); await b.reload(); await see(".tile strong"); eq(await coaches(), []); eq((await data()).set.seen, ["day", "flight", "pay", "track", "mine"]);
    });
    await step("area buttons, “show all”, “fits my points” and cabin", async () => {
      await look("Cheap flights");
      await b.choose("#darea", "eu"); assert.ok(!(await tile("New York"))); await b.choose("#darea", "all");
      assert.ok(!(await b.texts(".tile")).some((t) => t.includes("No single ticket")), "places with nothing found are full cards");
      has(await b.text("#none-us"), "places with no single ticket"); eq((await b.texts(".nochips .chip")).length, 0); await b.click("#none-us"); assert.ok((await b.texts(".nochips .chip")).length > 20); await look("Places with nothing found, opened"); await b.click("#none-us"); eq((await b.texts(".nochips .chip")).length, 0);
      /* with more than eight priced places in an area, the rest wait behind “Show all”. Prices are lent in the open app, so nothing is searched */
      await b.run(async () => { const { S } = await import("./store.js"), { D } = await import("./lib.js"); window.lent = []; for (const g of Object.values(S.deals)) for (const a of D.AIRPORTS.filter((x) => x.area === "us" && x.deal)) if (g.cities.includes(a.city) && !g.list[a.city] && g.list["New York"]) { g.list[a.city] = g.list["New York"]; window.lent.push([g, a.city]); } });
      try { await b.click("#dmine"); await b.click("#dmine"); eq(await b.run(() => document.getElementById("mr-us").parentElement.querySelectorAll(".tile").length), 8); await b.click("#mr-us"); assert.ok((await b.texts(".tile")).length > 24); }
      finally { await b.run(() => { for (const [g, c] of window.lent) delete g.list[c]; }); }
      await b.click("#dmine"); assert.ok(await tile("London")); assert.ok(!(await b.texts(".tile")).some((t) => t.includes("No single ticket"))); await b.click("#dmine");
      await b.choose("#fcabin", "business"); has(await b.text(), "No prices saved for this yet");
      /* the choice is remembered, and the box says what the list shows */
      await sleep(600); await b.reload(); await see("h1", "Cheap flights"); eq(await b.run(() => document.getElementById("fcabin").value), "business"); has(await b.text(), "No prices saved for this yet"); await b.choose("#fcabin", "economy"); await see(".tile strong");
      await b.choose("#dwhen", "180"); await b.choose("#dwhen", "90"); await b.choose("#fn", 2); has(await b.text(), "No prices saved for this yet"); await b.choose("#fn", 1);
    });
    await step("places sort within their area on a computer and a phone, and the choice is remembered", async () => {
      const names = async () => (await b.texts(".tile")).map((t) => t.split(" ")[0]), asked = seats.log.length;
      await b.choose("#darea", "eu"); eq(await names(), ["London", "Paris", "Frankfurt"]);
      await b.choose("#psort", "name"); eq(await names(), ["Frankfurt", "London", "Paris"]);
      await b.choose("#psort", "tax"); eq(await names(), ["Frankfurt", "Paris", "London"]);
      await sleep(600); await b.reload(); await see(".tile strong"); eq((await data()).set.psort, "tax"); await b.choose("#darea", "eu"); eq(await names(), ["Frankfurt", "Paris", "London"]);
      await b.view("phone"); await b.settle(); await b.click("#dfilt"); await b.choose(".pop #psort", "name"); await b.click(".pop [data-do=fdone]");
      eq(await b.texts(".prow .place"), ["Frankfurt", "London", "Paris"]); await b.view("computer"); await b.settle();
      await b.choose("#psort", "pts"); eq(await names(), ["London", "Paris", "Frankfurt"]); await b.choose("#darea", "all"); eq(seats.log.length, asked, "sorting used a search");
    });
    await step("“Hide older than” leaves out old prices, and Update prices asks again", async () => {
      assert.ok(!(await b.has(".stale .seg")), "the warning box holds a filter");
      await b.choose("#dhide", "30"); has(await b.text(".stale"), "1 price hidden"); has(await tile("London"), "12,000"); await look("Cheap flights, old prices hidden"); await b.click("#showold"); hasNot(await b.text(".stale"), "hidden"); eq(await b.run(() => document.getElementById("dhide").value), "0");
      await b.click("#upd"); await see(".tile strong"); has(await tile("London"), "12,000");
    });
    await step("the map shows the prices, and pressing one opens that place", async () => {
      await b.click("#dview-map"); await see(".map .tag", "London"); await look("Cheap flights map");
      await b.click(".map .tag", "London"); await see(".calcard"); has(await b.text("h1"), "Los Angeles LAX to London");
    });
    await step("a closed tab can be brought back with Undo, without searching again", async () => {
      await see(".calcard"); await see("ul.fl .fr"); const before = await tabNames(), where = await b.run(() => location.hash), asked = seats.log.length;
      await b.click(".tab[data-on] [data-do=shut]"); eq((await tabNames()).length, before.length - 1); await toast("Closed London"); await look("Tab closed, with Undo");
      await b.click("#toast [data-do=undo]"); await see(".calcard"); await see("ul.fl .fr");
      eq([await tabNames(), await b.run(() => location.hash), seats.log.length], [before, where, asked]);
      eq(await b.run(() => document.getElementById("toast").classList.contains("show")), false, "the message stays after Undo");
    });
    await step("a tab can be closed", async () => { const n = (await b.texts(".tab")).length; await b.click("[data-do=shut]"); eq((await b.texts(".tab")).length, n - 1); });
    await step("the Flights button goes back to the search you were on, and pressed again to cheap flights", async () => {
      await search("lhr"); await see("ul.fl .fr"); const where = await b.run(() => location.hash);
      await b.click("#nav a", "My points"); await see("h1", "My points"); await b.click("#nav a", "Flights"); await see("ul.fl .fr"); eq(await b.run(() => location.hash), where);
      await b.click("#nav a", "Flights"); await see("h1", "Cheap flights");
      await b.click("#nav a", "Tracked"); await b.click("#nav a", "Flights"); await see("h1", "Cheap flights");
    });
    await step("a ninth search closes the oldest one without picked flights, and says so with Undo", async () => {
      const had = (await data()).tabs, q = (to) => ({ from: ["LAX"], to: [to], d1: day(7), d2: day(40), cabin: "economy", n: 1 });
      const pick = { date: day(10), o: "LAX", d: "LHR", cab: "economy", k: "kept", dep: null, arr: null, stop: 0, via: [], air: "", nums: "", opts: [{ pid: "virgin", miles: 12000, taxes: 159, cur: "USD" }] };
      const eight = ["LHR", "CDG", "FRA", "JFK", "YYZ", "DOH", "ADD", "JNB"].map((to, i) => ({ id: "full" + i, f: {}, q: q(to) }));
      Object.assign(eight[0], { q: { ...q("LHR"), trip: "round", r1: day(14), r2: day(30) }, picks: { out: pick, leg: "back" } });
      try {
        await saved({ tabs: eight }); const before = await tabNames(); eq(before.length, 8);
        await search("lun"); await toast("to make room"); const now = await tabNames();
        eq([now.length, now[0], now.includes(before[1])], [8, before[0], false]); await look("Oldest search closed");
        await b.click("#toast [data-do=undo]"); await sleep(300); eq((await tabNames()).slice(0, 8), before);
        eq((await data()).tabs[0].picks.out.k, "kept");
      } finally { await saved({ tabs: had }); }
    });
    await step("“Your top 5” asks where you like to go, and picking places uses no searches", async () => {
      await b.goto(app.url + "/#"); await b.click("#dview-list"); await see("#favs", "Pick places for your top 5"); const asked = seats.log.length;
      await b.click("#favs");
      for (const typed of ["london", "paris", "frankfurt", "new york", "toronto", "tokyo"]) { await b.type("#pk", typed, { leave: false }); await b.click("#pklist li:first-child [data-do=pkadd]"); }
      await look("Picking places for your top 5"); await b.click("[data-do=pkdone]");
      await see(".top5", "New York"); eq(await ranked(), ["New York", "Toronto", "London", "Paris", "Frankfurt"]);
      has((await b.texts(".ranks .rank"))[0], "7,500", "+ $6 taxes", "Nonstop", "Chase points"); has(await b.text(".top5"), "Not looked up yet: Tokyo", "From your 6 places"); hasNot(await b.text(".top5"), "looking costs nothing"); await b.click("#tip-top5"); has(await b.text(".pop"), "looking costs nothing"); await b.key("Escape");
      eq(seats.log.length, asked, "picking places used a search"); eq((await data()).favs.length, 6); await look("Your top 5");
      /* on small phones, a date or a price never breaks across two lines */
      for (const width of [320, 375, 570]) {
        await b.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: true }); await sleep(250);
        eq(await b.run(() => [...document.querySelectorAll(".ranks .rank small, .ranks .rank b")].filter((e) => e.getBoundingClientRect().height > 1.6 * parseFloat(getComputedStyle(e).fontSize)).map((e) => e.textContent)), [], "broken across two lines at " + width + " wide");
      }
      await b.view("computer");
    });
    await step("“Update just my places” asks only about them, and a sixth place never makes the list", async () => {
      const like = seats.rows.find((r) => r.ID.startsWith("uajfk"));
      seats.rows.push({ ...like, ID: "dlnrtAAAAAAAAAAA", Source: "delta", Date: day(15), YMileageCost: "50000", YDirectMileageCost: 50000, Route: { OriginAirport: "LAX", DestinationAirport: "NRT", Distance: 5450 }, trips: [] });
      const asked = seats.log.length; has(await b.text("#favup"), "up to 3 searches"); await b.click("#favup"); await see(".top5", "Your places updated just now", 20000);
      const q = searches(asked); assert.ok(q.length >= 1 && q.length <= 3, q.length + " searches"); const to = q[0].query.destination_airport.split(",");
      assert.ok(to.includes("NRT") && to.includes("LHR") && !to.includes("BOS"), "asked about " + to.join());
      eq(await ranked(), ["New York", "Toronto", "London", "Paris", "Frankfurt"]); hasNot(await b.text(".top5"), "Not looked up");
    });
    await step("“Update prices” includes a favourite outside the usual places", async () => {
      const asked = seats.log.length; await b.click("#upd"); await b.until("the update", () => !document.querySelector("#upd")?.disabled && !document.querySelector(".prog"), [], 30000); await b.settle();
      assert.ok(searches(asked).some((x) => x.query.destination_airport.split(",").includes("NRT")), "Tokyo wasn’t asked about");
    });
    await step("places your points cover come first", async () => {
      const had = await data();
      try {
        await saved({ points: {}, miles: { aeroplan: 36000 } }); await see(".top5", "Toronto");
        /* London is shown the way its tile shows it: the 40,000 you are nearly able to pay, not the 12,000 you have nothing for */
        eq(await ranked(), ["Toronto", "Frankfurt", "New York", "Paris", "London"]); has((await b.texts(".ranks .rank"))[2], "points short");
        has((await b.texts(".ranks .rank"))[4], "40,000", "4,000 points short"); has((await b.texts(".tile")).find((x) => x.startsWith("London")), "40,000");
      } finally { await saved({ points: had.points, miles: had.miles }); }
    });
    await step("a place whose taxes aren’t confirmed goes below the others in Your top 5", async () => {
      const was = ["New York", "Toronto", "London", "Paris", "Frankfurt"]; eq(await ranked(), was);
      /* the taxes are blanked in the open app, so nothing is searched, and put back before leaving */
      await b.run(async () => { const { S } = await import("./store.js"); window.taken = []; for (const g of [...Object.values(S.deals), ...Object.values(S.favDeals)]) for (const o of g.list["New York"] || []) { window.taken.push([o, o.taxes]); o.taxes = null; } });
      const draw = async () => { await b.click("#dmine"); await b.click("#dmine"); };
      try {
        await draw(); await see(".tile", "taxes not confirmed");
        /* your points cover all six places you picked, so New York, the fewest points, is now the one left off */
        eq(await ranked(), ["Toronto", "London", "Paris", "Frankfurt", "Tokyo"]);
      } finally { await b.run(() => { for (const [o, taxes] of window.taken) o.taxes = taxes; }); await draw(); }
      eq(await ranked(), was);
    });
    await step("a place can be taken off your list, and one in the list opens its search", async () => {
      await b.click("#favs"); await b.click("[data-do=pkadd][aria-label='Remove Tokyo']"); await b.click("[data-do=pkdone]"); await see(".top5", "From your 5 places"); eq((await data()).favs.length, 5);
      await b.click(".ranks .rank", "London"); await see(".calcard"); has(await b.text("h1"), "to London"); await b.click(".tab[data-on] [data-do=shut]");
    });
    await step("a heart on a place takes it off your places and puts it back, liked places come first, and no search is used", async () => {
      const names = async () => (await b.texts(".tile")).map((t) => t.split(" ")[0]), asked = seats.log.length;
      const pressed = () => b.run(() => document.getElementById("like-London").getAttribute("aria-pressed"));
      await b.goto(app.url + "/#"); await see(".tile strong"); await b.choose("#darea", "eu");
      eq([await names(), await pressed(), await b.run(() => [...document.querySelectorAll(".tile")].every((t) => t.querySelector(".flag")))], [["London", "Paris", "Frankfurt"], "true", true]);
      await b.click("#like-London"); eq([await names(), await pressed()], [["Paris", "Frankfurt", "London"], "false"]); eq((await data()).favs.includes("London"), false); hasNot(await ranked(), "London");
      await b.click("#like-London"); eq([await names(), await pressed()], [["London", "Paris", "Frankfurt"], "true"]); eq((await data()).favs.length, 5);
      await b.choose("#darea", "all"); eq(seats.log.length, asked, "a heart used a search"); await look("Places with hearts");
    });
    await step("a price bar appears only once a route has enough history, and says where today’s price sits", async () => {
      assert.ok(!(await b.has(".bar3")), "a price bar was drawn with nothing to go on");
      const t = Math.floor(Date.now() / 1000), rows = Array.from({ length: 40 }, (_, i) => ["LAX", "CDG", "economy", day(31 + i), 20000 + i * 1000, null, "united", t - (i % 5) * 86400 - 60]);
      eq(await b.run(async (r) => (await (await fetch("/api/prices", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows: r }) })).json()), rows), { kept: 40, skipped: 0 });
      await b.reload(); await see(".tile .bar3", "for this route");
      eq(await b.run(() => [...document.querySelectorAll(".tile .bar3")].map((e) => e.closest(".tile").querySelector("b").textContent + ": " + e.textContent)), ["Paris: Cheap for this route"]);
      /* your top 5 shows it too: on a phone those places are not repeated further down */
      eq(await b.run(() => [...document.querySelectorAll(".ranks .rank .bar3")].map((e) => e.closest(".rank").querySelector(".place").textContent)), ["Paris"]);
      await look("Cheap flights with a price bar");
      await b.view("phone"); await b.settle(); eq(await b.run(() => document.querySelectorAll(".ranks .rank .bar3").length), 1, "no price bar on a phone"); await b.view("computer"); await b.settle();
    });
  });

  /* the phone pages are kept short (the owner, Dec 5: "why does it seem like the page is too long? are we using best practices here",
     then "Yes, build them" to the drawings). The computer keeps its own layout, checked by the parts around this one */
  const phone = async () => { await b.view("phone", "light"); await sleep(300); await b.settle(); };
  const computer = async () => { await b.view("computer", "light"); await sleep(300); await b.settle(); };
  const PHONE_ONLY = [["phone", "light"], ["phone", "dark"]];
  const lookPhone = async (title) => { await look(title, PHONE_ONLY); await phone(); };
  const topOf = (sel) => b.run((s) => Math.round(document.querySelector(s).getBoundingClientRect().top + scrollY), sel);
  /* where the first screen ends: the top of the menu along the bottom */
  const fold = () => b.run(() => Math.round(document.getElementById("nav").getBoundingClientRect().top));
  await part("Short on a phone", async () => {
    await step("a price is on the first screen: the search box is one line and the warning sits above the prices", async () => {
      await phone(); await see(".ranks .rank");
      assert.ok(!(await b.has("#fto")), "the search box is open"); has(await b.text("#mini"), "Where to?", "Economy, 1 traveler");
      const first = await b.run(() => Math.round(document.querySelector(".ranks .rank").getBoundingClientRect().top + 30 + scrollY));
      assert.ok(first < (await fold()), "no price on the first screen: it starts at " + first);
      assert.ok((await topOf(".stale")) < (await topOf(".top5")), "the warning comes after the prices");
      eq(await b.run(() => getComputedStyle(document.getElementById("calls")).display !== "none"), true, "the box of searches left is hidden though its number is known");
      has(await b.text("#view .head"), "Leaving in the next 3 months"); has(await b.text("#upd"), "Update"); eq(await b.run(() => document.getElementById("upd").getAttribute("aria-label")), "Update prices"); assert.ok(await b.has("#favup"));
      /* the narrowest phones too: nothing pushes the page sideways */
      await b.send("Emulation.setDeviceMetricsOverride", { width: 320, height: 700, deviceScaleFactor: 1, mobile: true }); await sleep(250); await b.settle();
      eq(await b.run(() => [document.documentElement.scrollWidth, Math.ceil(document.getElementById("favup").getBoundingClientRect().right) <= 320]), [320, true], "the page scrolls sideways on a small phone"); await phone();
      await look("Cheap flights on a phone"); await phone();
    });
    await step("the one line search opens, and travelers picked there change it and the prices", async () => {
      await b.click("#mini"); assert.ok(await b.has("#fto")); await b.choose("#fn", 2); has(await b.text("#mini"), "2 travelers"); has(await b.text(), "No prices saved for this yet");
      await b.choose("#fn", 1); await see(".ranks .rank"); await b.click("#mini"); assert.ok(!(await b.has("#fto")));
    });
    await step("places are short rows, three to an area, and your top 5 aren’t listed twice", async () => {
      assert.ok(!(await b.has(".tile")), "big cards on a phone");
      const rows = await b.texts(".ranks .rank"), top = await ranked(); eq(rows.length, 5);
      const ny = rows.find((r) => r.includes("New York")); has(ny, "LAX to JFK", "Chase"); hasNot(ny, "Chase points"); hasNot(ny, "taxes");
      eq((await b.texts(".grp .prow b.place")).filter((c) => top.includes(c)), [], "listed twice"); has(await b.text(), "In your top 5 above: London, Paris, Frankfurt");
      /* every US place is lent New York's list, in the open app only, so an area has more than three */
      await b.run(async () => { const { S } = await import("./store.js"), D = window.PointsHoggerData; window.lent = []; for (const g of Object.values(S.deals)) for (const c of new Set(D.AIRPORTS.filter((a) => a.area === "us" && a.deal).map((a) => a.city))) if (c !== "Los Angeles" && !g.list[c]?.length) { window.lent.push([g, c, g.list[c]]); g.list[c] = g.list["New York"]; } });
      try {
        await b.click("#dmine"); await b.click("#dmine");
        const us = () => b.run(() => document.getElementById("mr-us").parentElement.querySelectorAll(".prow").length);
        eq(await us(), 3); const all = +(await b.text("#mr-us")).match(/\d+/)[0]; assert.ok(all > 20);
        /* a place row keeps its own side room and has no line of its own: it once wore the hotel pay row’s style, which shares its name */
        eq(await b.run(() => { const c = getComputedStyle(document.querySelector(".plist .prow")); return [c.borderTopWidth, c.paddingLeft]; }), ["0px", "10px"], "a place row is laid out like a hotel pay row");
        await b.click("#mr-us"); eq(await b.run(() => document.querySelector("section.grp .prow").closest("section").querySelectorAll(".prow").length), all, "Show all leaves some out");
        await lookPhone("Cheap flights on a phone, an area shown in full");
      } finally { await b.run(() => { for (const [g, c, was] of window.lent) { if (was) g.list[c] = was; else delete g.list[c]; } }); await b.click("#dmine"); await b.click("#dmine"); }
      /* an area picked by itself lists everything in it, top 5 or not */
      await b.click("#ar-eu"); eq((await b.texts(".grp .prow b.place")).slice(0, 3), ["London", "Paris", "Frankfurt"]); await b.click("#ar-all");
      await b.click("#dview-map"); await see(".map .tag"); await b.click("#dview-list"); await see(".ranks .rank");
    });
    await step("“Leaving” and “Checked” sit behind one Filters button", async () => {
      assert.ok(!(await b.has("#dwhen")) && !(await b.has("#dhide")), "still on the page");
      await b.click("#dfilt"); assert.ok(await b.has(".pop #dwhen")); assert.ok(await b.has(".pop #dhide")); has(await b.text(".pop"), "cards and miles can pay for");
      assert.ok(await b.run(() => document.getElementById("dwhen").getBoundingClientRect().top - document.querySelector(".pop h3").getBoundingClientRect().bottom >= 8), "the heading is stuck to the first list");
      await lookPhone("Cheap flights filters");
      if (!(await b.has(".pop #dwhen"))) await b.click("#dfilt");
      await b.choose("#dwhen", "180"); has(await b.text("#view .head"), "next 6 months"); has(await b.text("#dfilt"), "Filters (1)");
      await b.choose("#dwhen", "90"); await b.click(".pop [data-do=fdone]"); assert.ok(!(await b.has(".pop"))); eq(await b.text("#dfilt"), "Filters");
      /* on a computer the two lists are on the page, so a box left open would double them */
      await b.click("#dfilt"); await computer(); assert.ok(!(await b.has(".pop")), "the box stays open on a computer"); assert.ok(await b.has("#dwhen"));
      eq(await b.run(() => getComputedStyle(document.querySelector(".rank .pay")).fontSize), "14px", "the phone’s short rows changed the computer’s top 5"); await phone();
    });
    await step("on a search the first flight is on the first screen, and the cabins fit one row", async () => {
      await b.click(".ranks .rank", "London"); await see("ul.fl .fr");
      assert.ok(!(await b.has(".calcard")), "the calendar sits above the flights");
      const first = await topOf("ul.fl .fr"); assert.ok(first < (await fold()), "no flight on the first screen: it starts at " + first);
      eq(new Set(await b.run(() => [...document.querySelectorAll("[data-do=mcabin]")].map((e) => Math.round(e.getBoundingClientRect().top)))).size, 1, "the cabins take two rows");
      has(await b.text("#mcabin-premium"), "Premium"); hasNot(await b.text("#mcabin-premium"), "economy");
      eq((await b.texts(".best button[data-do=day]")).length, 3); assert.ok(await b.has("#tip-days"));
      /* “Track price” stays on one line, and with only one or two days the strip still fills the width (a day is taken off for a moment to see) */
      eq(await b.run(() => { const x = document.querySelector(".best.three"), day = x.firstElementChild; day.remove(); const gap = Math.round(x.getBoundingClientRect().right - document.getElementById("alld").getBoundingClientRect().right); x.prepend(day); return [document.querySelector(".head.trip .btn").getBoundingClientRect().height <= 48, gap]; }), [true, 0], "“Track price” on one line, and no gap beside “All dates”");
      await look("One search on a phone"); await phone();
    });
    await step("“All dates” opens the calendar, and a day picked there shows its flights", async () => {
      await b.click("#alld"); await see(".pop .calcard"); assert.ok(!(await b.has(".pop .best")), "the cheapest days are shown twice");
      await lookPhone("All dates"); if (!(await b.has(".pop .calcard"))) await b.click("#alld");
      const month = () => b.text(".pop .calhead h2"), before = await month();
      const step2 = await b.run(() => (document.querySelector(".pop #mn").disabled ? ["#mp", "#mn"] : ["#mn", "#mp"]));
      await b.click(".pop " + step2[0]); assert.notEqual(await month(), before); await b.click(".pop " + step2[1]); eq(await month(), before);
      const k = await b.run(() => [...document.querySelectorAll(".pop .days button[data-do=day]")].at(-1).dataset.k);
      await b.click(".pop #d-" + k); assert.ok(!(await b.has(".pop")), "the calendar stays open"); await see("ul.fl .fr");
      has(await b.text(".dayhead h2"), new Date(k + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }));
      await b.click("#alld"); await computer(); assert.ok(!(await b.has(".pop")), "the box stays open on a computer"); assert.ok(await b.has(".split .calcard"));
      await b.click(".tab[data-on] [data-do=shut]");
    });
    await step("on a phone the transfer table waits behind a button", async () => {
      await b.goto(app.url + "/#points"); await phone(); await see("#where", "Where your points can go"); assert.ok(!(await b.has("table")));
      eq(await b.run(() => { const e = document.querySelector("#pt-amex").closest(".bank"); return Math.abs(e.querySelector(".chip").getBoundingClientRect().top - e.querySelector("select").getBoundingClientRect().top) < 12; }), true, "a card and “Add a card” take two rows");
      await lookPhone("My points on a phone");
      await b.click("#where"); assert.ok(await b.has("table")); await lookPhone("My points, table opened");
      if (!(await b.has("table"))) await b.click("#where");
      await b.click("#where"); assert.ok(!(await b.has("table"))); await computer(); assert.ok(await b.has("table")); assert.ok(!(await b.has("#where")));
    });
  });

  await part("One trip", async () => {
    await step("flights find a place by nickname, extra words or a slip, as hotels do", async () => {
      await b.click("#ftrip-one"); await b.click("#fto");
      for (const [typed, shown] of [["washington dc", "Washington"], ["nyc", "New York"], ["la", "Los Angeles"], ["vegas", "Las Vegas"]]) { await b.type("#pk", typed, { leave: false }); has(await b.text("#pk0"), shown); }
      await b.type("#pk", "washingtn", { leave: false }); has(await b.text("#pklist"), "No match for “washingtn”", "Did you mean"); has(await b.text("#pk0"), "Washington", "Did you mean?");
      await b.key("Enter"); assert.ok(await b.has("#pk"), "Enter picked a guess nobody asked for"); await look("Cheap flights, did you mean");
      await b.type("#pk", "washington dc", { leave: false }); await b.key("Enter"); has(await b.text("#fto"), "Washington");
    });
    await step("searching from the bar: places, dates, swap", async () => {
      await b.click("#ftrip-one"); await b.click("#fto"); await b.type("#pk", "cdg", { leave: false }); await b.click("[data-do=pkone][data-t=CDG]"); has(await b.text("#fto"), "Paris");
      await pickPlace("#fto", "lhr"); has(await b.text("#fto"), "London Heathrow");
      await b.click("#swap"); has(await b.text("#ffrom"), "London Heathrow"); await b.click("#swap");
      await b.click("#ffrom"); await b.key("Escape");
      await b.click("#fdates"); await b.click("#pre-60"); await pickDay(day(7)); await look("Date picker"); await pickDay(day(60)); await b.click("[data-do=cdone]");
      has(await b.text("#fdates"), range(day(7), day(60)));
      await b.choose("#fcabin", "economy"); await b.choose("#fn", 1);
      const started = Date.now(); await b.click(".bar .go"); await see("ul.fl .fr");
      return `results in ${((Date.now() - started) / 1000).toFixed(1)} s`;
    });
    await step("cheapest price per cabin, best days and calendar match the flights", async () => {
      has(await b.text("h1"), "Los Angeles LAX to London Heathrow");
      const under = await b.text("#view .head p"); has(under, "per person"); hasNot(under, "departing"); hasNot(under, "traveler");
      await b.view("phone"); await sleep(250); eq(await b.run(() => document.querySelector("#view h1").getBoundingClientRect().width <= 1), true, "on a phone the route is shown twice"); await b.view("computer"); await sleep(250); eq(await b.run(() => document.querySelector("#view h1").getBoundingClientRect().width > 100), true);
      eq((await b.texts("[data-do=mcabin]")).map((t) => t.toLowerCase()), ["economy from 12k", "premium economy none", "business from 47.5k", "first none"]);
      eq(await b.texts(".best button"), [[10, "12,000"], [15, "22,500"], [12, "30,000"], [25, "40,000"]].map(([n, m]) => `${medDate(day(n))} ${m}`));
      /* day 20 is cheaper in points, but its taxes aren't confirmed */
      hasNot(await b.text(".calcard"), "unconfirmed taxes"); await b.click("#tip-days"); has(await b.text(".pop"), "unconfirmed taxes go last"); await b.key("Escape");
      for (const [n, price] of [[10, "12k"], [12, "30k"], [15, "22.5k"], [20, "35k"], [22, "50k"], [25, "40k"], [11, "no seats"]]) eq(await calDay(n), price, "calendar, day " + n);
      await b.click("#b-" + day(10));
    });
    await step("cheaper card-holder prices change what is on screen once switched on, and switch back off", async () => {
      const on = (k) => b.run((id) => document.getElementById(id).getAttribute("aria-checked"), "perk-" + k), best = async () => { await b.click("#nav a", "Flights"); await see(".best button"); return b.texts(".best button"); };
      await b.click("#nav a", "My points"); await see("h1", "My points");
      eq(await on("UACARD"), "false", "nothing starts switched on"); has(await b.text(".perks"), "United MileagePlus card", "Delta SkyMiles Amex card", "Basic economy fares", "not confirmed");
      await b.click("#perk-UACARD"); eq(await on("UACARD"), "true"); await look("Cheaper prices you may have");
      has(await best(), `${medDate(day(12))} 27,000`); hasNot(await b.text("#view"), "28,500");
      await b.click("#nav a", "My points"); await b.click("#perk-UAELITE"); eq(await on("UAELITE"), "true");
      has(await best(), `${medDate(day(12))} 25,500`);
      await b.click("#nav a", "My points"); await b.click("#perk-UACARD"); await b.click("#perk-UAELITE");
      eq([await on("UACARD"), await on("UAELITE")], ["false", "false"]); has(await best(), `${medDate(day(12))} 30,000`);
    });
    await step("flight times, length, stops, miles and taxes are shown right", async () => {
      await see(".dayhead", "2 flights, one way"); const [vs, fb, more] = await flights();
      assert.ok(!more, "an impossible 92 mile price or an unknown program got in");
      has(vs, "10:05 PM – 4:30 PM", "+1", "LAX to LHR", "Virgin Atlantic", "10h 25m", "Nonstop", "12,000", "+ $159");
      has(fb, "3:30 PM – 1:05 PM", "+1", "13h 30m", "1 stop, CDG", "20,000", "+ $99", "Air France");
      /* the route line names each stop, and the ring shows the slice of your points the flight takes */
      eq(await b.run(() => [...document.querySelectorAll("ul.fl .fr .route")].map((r) => [...r.querySelectorAll(".at b")].map((e) => e.textContent).join(" "))), ["LAX LHR", "LAX CDG LHR"]);
      has(vs, "Your Chase points", "Sapphire Preferred", "88,000 left after"); eq(await b.run(() => document.querySelector("ul.fl .fr .rg .ring.b-chase").style.getPropertyValue("--p")), "12");
      await plainLabel(); has(await b.text("footer"), "only gathers information", "Nothing here is confirmed", "check the actual booking for full details", "aren’t liable"); await look("One trip");
    });
    await step("how to pay: which bank, how many, taxes and what’s left", async () => {
      await b.click("ul.fl .fr", "12,000");
      has(await b.text(".det .do"), "Send 12,000 Chase points to Virgin Atlantic and pay $159.", "Check the seat first: points you send can’t come back.");
      /* an opened flight shows what to send and what to press. The rest waits behind four rows */
      eq(await b.texts(".det summary"), ["Payment details", "Other ways to pay (4)", "Flight details", "Compare with cash"]); eq(await b.run(() => document.querySelectorAll(".det details[open]").length), 0);
      for (const hidden of ["You’ll have", "AwardWallet", "Transfer rates", "Departs", "Seats left", "Cash price per person"]) hasNot(await b.text(".det"), hidden);
      assert.ok((await b.run(() => document.querySelector(".det").getBoundingClientRect().height)) < 560, "an opened flight is still a wall of words"); await look("Flight, folded");
      await b.click("#m-pay"); has(await b.text(".det"), "You’ll have 88,000 Chase points left."); await unfold();
      hasNot(await b.text(".det"), "extra, until"); hasNot(await b.text(".det"), "lower cabin");
      has(await b.text(".det"), "Nothing here is confirmed. Check the actual booking for full details.");
      has(await b.text(".det"), "Chase to Virgin Atlantic has been arriving at once (AwardWallet’s average, Dec 2026, not confirmed).");
      has(await b.text(".det"), `Transfer rates to airlines checked ${daysBack(5)}. Limited-time transfer bonuses checked ${daysBack(5)}. How long transfers take checked ${daysBack(5)}.`); hasNot(await b.text(".det"), "May be out of date");
      eq((await b.texts(".ways li")).length, 3); await b.click("#aw"); const ways = await b.texts(".ways li"); eq(ways.length, 4);
      for (const left of ["38,000 Amex points left", "48,000 Capital One points left", "28,000 Citi points left", "8,000 Bilt points left"]) assert.ok(ways.some((w) => w.includes(left)), left);
      await look("Flight opened");
    });
    await step("a typed cash price changes the verdict and the worth per point", async () => {
      await b.type("#cash", "900"); has(await b.text(".det"), "Worth 6.2¢ a point");
      await b.type("#cash", "$200"); has(await b.text(".det .do"), "Pay $200 cash for this one."); hasNot(await b.text(".det .do"), "come back"); await b.type("#cash", ""); has(await b.text(".det .do"), "Send 12,000 Chase points");
    });
    await step("a typed cash price is still there after reloading, and after “Search wider”", async () => {
      const kept = () => b.run(() => document.getElementById("cash")?.value);
      const open = async () => { await see(".calcard"); await b.click("#b-" + day(10)); await see("ul.fl .fr", "12,000"); if (!(await b.has("#cash"))) await b.click("ul.fl .fr", "12,000"); await see(".det .do"); await unfold(); };
      await b.type("#cash", "$200"); await see(".det .do", "Pay $200 cash"); await sleep(900); await b.reload(); await showAgain(); await open(); eq(await kept(), "200"); has(await b.text(".det .do"), "Pay $200 cash for this one.");
      await b.click("#f-all"); await b.click("[data-do=fwide][data-k=all]"); await open(); eq(await kept(), "200");
      await b.click("#f-clear"); await open(); eq(await kept(), "200");
      await b.type("#cash", ""); await see(".det .do", "Send 12,000"); await sleep(900); await b.reload(); await showAgain(); await open(); eq(await kept(), "");
    });
    await step("a help tip opens and closes", async () => { await b.click("#tip-pay"); has(await b.text(".pop"), "How to pay", "from all your Chase cards together"); await b.key("Escape"); assert.ok(!(await b.has(".pop"))); });
    await step("booking links: only safe https addresses", async () => {
      await b.click(".det .book [data-do=book]"); await see(".det .book a");
      const hrefs = await b.run(() => [...document.querySelectorAll(".det .book a")].map((a) => [a.href, a.rel, a.target]));
      has(await b.text(".det .book"), "Check the date, flight, price"); eq(hrefs.length, 1); assert.match(hrefs[0][0], /^https:\/\/www\.example\.com\/book\/vsout/); has(hrefs[0][1], "noopener"); eq(hrefs[0][2], "_blank");
    });
    await step("booking links arrive: Qatar’s home page becomes its award page, and Qantas gets the right day", async () => {
      seats.links = [{ label: "Book via Qatar Airways Privilege Club", link: "https://www.qatarairways.com/en/homepage.html", primary: true }, { label: "Book via Qantas Frequent Flyer", link: "https://www.qantas.com/?departureAirportCode=LAX&departureDate=" + day(20) + "&usePoints=true" }];
      await b.send("Emulation.setTimezoneOverride", { timezoneId: "America/Los_Angeles" });
      await b.click("#b-" + day(15)); await b.click("#dnx"); has((await flights())[0], "taxes not confirmed"); await b.click("ul.fl .fr", "35,000"); has(await b.text(".det .do"), "Taxes aren’t confirmed here"); await b.click(".det .book [data-do=book]"); await see(".det .book a");
      const [qr, qf] = await b.run(() => [...document.querySelectorAll(".det .book a")].map((a) => a.href));
      seats.links = null; await b.send("Emulation.setTimezoneOverride", { timezoneId: "" });
      has(qr, "https://booking.qatarairways.com/", "fromStation=LAX", "toStation=LHR", "departing=" + day(20), "bookingClass=E", "adults=1");
      has(qf, "departureDate=" + day(21));
      await b.click("#b-" + day(10)); await b.click("ul.fl .fr", "Virgin"); await see("#chk");
    });
    await step("“Check it’s still there” says the truth: still there, not confirmed, dearer, gone", async () => {
      const again = async () => { await b.click("ul.fl .fr", "Virgin"); await b.click("ul.fl .fr", "Virgin"); };
      await b.click("#chk"); await see(".chk", "Still there, for 12,000 points per person."); has(await b.text(".chk"), "Not confirmed until you see it on the actual booking.");
      seats.seat = "failed"; await again(); await b.click("#chk"); await see(".chk", "Not confirmed. The airline didn’t answer.");
      seats.seat = "succeeded"; seats.price = { vsout: 14000 }; await b.click("#chk", "Check again"); await see(".chk", "Still there, but now 14,000 points per person."); has(await b.text(".chk"), "Not confirmed until you see it on the actual booking.");
      seats.price = {}; seats.gone = "vsout"; await again(); await b.click("#chk"); await see(".chk", "This seat is gone.");
      seats.gone = "";
    });
    await step("a connection shows each leg and the layover", async () => {
      await b.click("ul.fl .fr", "Air France"); await unfold(); await b.click(".det button", "Show legs and layovers"); await see(".hopl");
      has(await b.text(".hopl"), "2h 15m layover at Paris Charles de Gaulle (CDG)", "AF65", "AF1680");
      has(await b.text("ul.fl > li.on .route"), "CDG", "2h 15m wait");
      /* a short wait, a very long one and a change of airports are marked, in words as well as colour; a short balance shows how close it is */
      const marked = await b.run(async () => {
        const { route, ring } = await import("./shapes.js"), box = document.createElement("div"), x = { o: "LAX", d: "YUL", stop: 1, via: ["EWR"] };
        const mid = (wait, landed) => { box.innerHTML = route(x, [{ o: "LAX", d: "EWR" }, { o: "EWR", d: "YUL", wait, landed }], "1 stop"); const m = box.querySelector(".at.mid"); return m.className + ": " + m.querySelector("small").textContent; };
        const waits = [mid(45), mid(100), mid(400), mid(null, "JFK")];
        box.innerHTML = ring({ n: 1, best: { ok: false, reach: true, points: 58000, short: 16000, of: "cap1", sends: [] } });
        const short = box.textContent + " " + box.querySelector(".ring.short").style.getPropertyValue("--p");
        /* two cards from one bank are one balance, and the row says which cards */
        const { S } = await import("./store.js"), had = S.cards; S.cards = ["csp", "cfu"];
        box.innerHTML = ring({ n: 1, best: { ok: true, sends: [{ bank: "chase", pts: 1000, left: 99000 }] } }); S.cards = had;
        return [...waits, short, box.textContent];
      });
      eq(marked, ["at mid warn: 0h 45m, tight", "at mid: 1h 40m wait", "at mid warn: 6h 40m wait", "at mid warn: change airports", "16,000 Capital One points short 78", "Your Chase pointsSapphire Preferred and Freedom Unlimited, combined99,000 left after"]);
    });
    await step("sorting puts the right flight first", async () => {
      await b.choose("#sort", "early"); has((await flights())[0], "3:30 PM"); await b.choose("#sort", "pts"); has((await flights())[0], "12,000");
      await b.choose("#sort", "fast"); has((await flights())[0], "10h 25m"); await b.choose("#sort", "pts"); await b.choose("#sort", "arrive"); has((await flights())[0], "3:30 PM"); await b.choose("#sort", "best");
    });
    await step("moving between days, and paying with miles you hold plus points", async () => {
      await b.click("#dnx"); eq(await b.text(".dayhead h2"), longDate(day(12))); await b.click("#dp"); eq(await b.text(".dayhead h2"), longDate(day(10)));
      await b.click("#b-" + day(12)); await b.click("ul.fl .fr", "30,000");
      has(await b.text(".det .do"), "Use your 5,000 United miles, then send 25,000 Chase points to United and pay $6."); await unfold(); has(await b.text(".det"), "75,000 Chase points left");
      await b.click("#mn"); await b.click("#mp");
    });
    await step("two travelers: one-seat flights drop out and totals double", async () => {
      await b.choose("#fn", 2); await b.click(".bar .go"); await see("ul.fl .fr");
      eq(await calDay(12), "no seats"); await b.click("#b-" + day(10)); await b.click("ul.fl .fr", "12,000");
      has(await b.text(".det .do"), "Send 24,000 Chase points to Virgin Atlantic and pay $318 for 2 travelers.");
      await b.choose("#fn", 1); await b.click(".bar .go"); await see("ul.fl .fr");
    });
    await step("another cabin", async () => { await b.click("#mcabin-business"); await see("ul.fl .fr", "47,500"); has((await flights())[0], "+ $560"); await b.click("#mcabin-economy"); await see("ul.fl .fr", "12,000"); });
    await step("filter buttons: nonstop and fits my points", async () => {
      await b.click("#b-" + day(10)); await b.click("#f-non"); eq((await flights()).length, 1); has((await flights())[0], "Nonstop"); await b.click("#f-non");
      await b.click("#f-mine"); eq(await calDay(22), "no seats"); await b.click("#f-mine"); eq(await calDay(22), "50k");
    });
    await step("all filters: time of day, points, taxes, length, program, stops", async () => {
      await b.click("#b-" + day(10)); await b.click("#f-all"); await look("All filters");
      await b.click("#fdep-morning"); await b.click(".pop [data-do=fdone]"); has(await b.text("#list"), "No flights match");
      await b.click("#f-all"); await b.click("#fdep-evening"); await b.click(".pop [data-do=fdone]"); eq((await flights()).length, 1);
      await b.click("#f-all"); await b.click("#fdep-"); await b.click("#farr-morning"); await b.click(".pop [data-do=fdone]"); has(await b.text("#list"), "No flights match");
      has(await b.text(".calcard"), "Day prices don’t know departure or arrival time"); has(await b.text("#f-all"), "(1)");
      await b.click("#f-all"); await b.click("#farr-afternoon"); await b.click(".pop [data-do=fdone]"); eq((await flights()).length, 2);
      await b.click("#f-all"); await b.click("#farr-"); await b.type("#fp", "25k"); await b.click(".pop [data-do=fdone]"); eq(await calDay(12), "no seats"); eq(await calDay(10), "12k");
      await b.click("#f-clear"); await b.click("#f-all"); await b.choose("#ft", 50); await b.click(".pop [data-do=fdone]"); eq(await calDay(10), "no seats");
      await b.click("#f-clear"); await b.click("#b-" + day(10)); await b.click("#f-all"); await b.choose("#fm", 12); await b.click(".pop [data-do=fdone]"); eq((await flights()).length, 1);
      await b.click("#f-clear"); await b.click("#f-all"); await b.click("#x-progs-united"); await b.click(".pop [data-do=fdone]"); eq(await calDay(10), "no seats"); eq(await calDay(12), "30k");
      await b.click("#f-clear"); await b.click("#f-all"); await b.click("#fstops-1"); await b.click("#fstops-"); await b.click(".pop [data-do=fclear]", "Clear all");
    });
    await step("layover airport and plane filters, and a link to the seat on seats.aero", async () => {
      await b.click("#b-" + day(10)); eq((await flights()).length, 2);
      await b.click("#f-all"); has(await b.text(".pop"), "Layover in", "Plane", "hides nonstop"); await look("All filters, layover and plane");
      eq(await b.texts("[data-k=via]"), ["CDG"]); eq(await b.texts("[data-k=craft]"), ["Airbus A350"]);
      await b.click("#x-via-CDG"); await b.click(".pop [data-do=fdone]"); eq((await flights()).length, 1); has(await b.text("#list"), "Air France", "1 stop, CDG"); has(await b.text("#f-all"), "(1)");
      await b.click("#f-all"); await b.click("#x-via-CDG"); await b.click("#x-craft-Airbus-A350"); await b.click(".pop [data-do=fdone]"); eq((await flights()).length, 2);
      await b.click("#f-clear"); eq((await flights()).length, 2); hasNot(await b.text("#f-all"), "(1)");
      await b.click("ul.fl .fr"); const href = await b.run(() => document.querySelector(".det a[href*='seats.aero/i/']")?.href);
      assert.match(href || "", /^https:\/\/seats\.aero\/i\/[A-Za-z0-9]+$/, "the seats.aero link is missing or odd"); await b.click("ul.fl .fr");
    });
    await step("“Search wider” asks seats.aero again with that choice", async () => {
      await b.click("#f-all"); await b.click("[data-do=fwide][data-k=all]"); await see(".calcard"); eq(seats.log.findLast((x) => x.path === "/search" && !x.query.include_trips).query.include_filtered, "true");
      await b.click("#f-clear"); await see("ul.fl .fr");
    });
    await step("“Hide older than” removes old days from the calendar", async () => {
      assert.ok(!(await b.has(".stale .seg")), "the warning box holds a filter");
      await b.click("#f-all"); await b.click("#hideold-30"); await b.run(() => { document.querySelector(".pop.filters").scrollTop = 1e4; }); await look("All filters, hide older than"); await b.click(".pop [data-do=fdone]"); has(await b.text(".stale"), "1 price hidden"); eq(await calDay(15), "no seats"); await look("One search, old prices hidden"); await b.click("#showold"); eq(await calDay(15), "22.5k"); hasNot(await b.text(".stale"), "hidden");
    });
    await step("cut-off results: search with filters, and load higher prices", async () => {
      seats.cut = true; await b.click("#fdates"); await pickDay(day(7)); await pickDay(day(59)); await b.click("[data-do=cdone]"); await b.click(".bar .go"); await see("#lm");
      await b.click("#f-non"); await b.click("#askf"); eq(seats.log.findLast((x) => x.path === "/search" && !x.query.include_trips).query.only_direct_flights, "true");
      await b.click("#f-non"); await b.click("#lm"); assert.ok(seats.log.some((x) => x.query.skip), "the next page wasn’t asked for");
    });
    await step("a day with many flights shows ten, then the rest", async () => {
      await search("jfk"); await see("ul.fl"); await b.click("#b-" + day(13)); await see(".dayhead", "14 flights"); eq((await flights()).length, 10); await b.click("#mf"); eq((await flights()).length, 14);
    });
    await step("on a phone, the search bar folds away and opens again", async () => {
      await b.view("phone"); await b.settle(); assert.ok(!(await b.has("#fto"))); await b.click("#mini"); assert.ok(await b.has("#fto"));
      /* typed and not searched: once folded, the line still says what the results below are for */
      await b.choose("#fcabin", "business"); await b.click("#mini"); const line = await b.text("#mini"); has(line, "economy"); hasNot(line, "business");
      await b.click(".best button"); await b.click("ul.fl .fr"); await b.view("computer");
    });
  });

  await part("Saved answers and price history", async () => {
    const prices = (to, cab = "economy") => b.run(async (u) => (await fetch(u)).json(), `/api/prices?from=LAX&to=${to}&cab=${cab}`);
    const recorded = (to, n, cab) => b.until(`${n} prices for ${to} ${cab || ""}`, async (u, k) => (await (await fetch(u)).json()).n === k, [`/api/prices?from=LAX&to=${to}&cab=${cab || "economy"}`, n]);
    await step("a search sends each day’s lowest price to the price history, without spending a search; too little history says so", async () => {
      await search("fra", { days: [7, 30] }); await see("ul.fl .fr"); const asked = searches(0).length;
      await recorded("FRA", 1); await sleep(500); eq(searches(0).length, asked, "price history spent a search"); eq((await prices("FRA")).p, [[35000, 1]]); eq((await prices("FRA", "business")).n, 0);
      await see("#hist", "Not enough price history yet"); has(await b.text("#hist"), "1 price seen on 1 day", "needs 30 prices seen on 5 different days");
    });
    await step("a saved answer says how old it is, adds nothing to the history, and “Search again” spends a search and replaces it", async () => {
      const before = searches(0).length;
      await b.reload(); await showAgain(); await see(".aged", "From a search just now"); eq(searches(0).length, before, "the saved answer cost a search");
      await sleep(1500); eq(await b.run(() => performance.getEntriesByType("resource").filter((e) => /\/api\/prices$/.test(e.name)).length), 0, "a reused answer was sent to the price history");
      has(await b.text("#anew"), "Search again (up to 2 searches)"); await look("Saved answer and price history");
      const asked = seats.log.length; await b.click("#anew"); await see("ul.fl .fr"); assert.ok(!(await b.has(".aged")), "a new answer said it was old");
      eq(searches(asked).filter((x) => !x.query.include_trips).map((x) => x.query.destination_airport + " " + x.query.start_date), ["FRA " + day(7)], "Search again didn’t ask seats.aero for the day prices once");
      await b.reload(); await showAgain(); await see(".aged", "From a search just now");
    });
    await step("with enough history, the day’s lowest price is judged against what was seen: the usual price is the middle one", async () => {
      /* 40 sightings of other days, all dearer than 35,000, seen over 5 different days */
      const t = Math.floor(Date.now() / 1000), rows = Array.from({ length: 40 }, (_, i) => ["LAX", "FRA", "economy", day(31 + i), 40000 + i * 1000, null, "united", t - (i % 5) * 86400 - 60]);
      eq(await b.run(async (r) => (await (await fetch("/api/prices", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows: r }) })).json()), rows), { kept: 40, skipped: 0 });
      await b.reload(); await showAgain(); await see("#hist", "Excellent");
      const since = shortDate(new Date((t - 4 * 86400 - 60) * 1000).toISOString().slice(0, 10));
      has(await b.text("#hist"), "This day’s lowest, 35,000, is lower than 9 in 10 prices seen for", "in economy since " + since, "Usual 59,000.");
    });
    await step("a cut-off answer only adds the days it can vouch for", async () => {
      /* one row cheap in economy and dear in business, one cheap only in economy: past the cut, the business price can't be the day's lowest */
      const at = new Date(Date.now() - 36e5).toISOString(), r = (id, n, y, j) => ({ ID: (id + "AAAAAAAAAAAAAAAA").slice(0, 16), Source: "united", Date: day(n), TaxesCurrency: "USD", UpdatedAt: at, Route: { OriginAirport: "LAX", DestinationAirport: "NRT", Distance: 5450 },
        YAvailable: true, YMileageCost: String(y), YTotalTaxes: 560, YRemainingSeats: 4, YAirlines: "UA", ...(j && { JAvailable: true, JMileageCost: String(j), JTotalTaxes: 560, JRemainingSeats: 2, JAirlines: "UA" }), trips: [] });
      seats.rows.push(r("nrta", 30, 20000, 90000), r("nrtb", 31, 30000), { ...r("nrtc", 30, 25000), Source: "aeroplan", YAirlines: "NH, UA" });
      /* what the page itself sends for the history */
      await b.run(() => { const f = window.fetch; window.__sent = []; window.__wrapped = 1; window.fetch = (u, o) => { if (o?.method === "POST" && String(u).endsWith("api/prices")) window.__sent.push(...JSON.parse(o.body).rows); return f(u, o); }; });
      /* other parts searched Narita too, so count from what is there already */
      const y = (await prices("NRT")).n, j = (await prices("NRT", "business")).n;
      seats.cut = true; await search("nrt", { days: [25, 35] }); await see("#lm"); await recorded("NRT", y + 2);
      eq((await prices("NRT", "business")).n, j, "a price past the cut-off was counted as the day’s lowest");
      const sent = await b.run(() => window.__sent.filter((x) => x[1] === "NRT").map((x) => [x[2], x[6], x[4], x[8], x[9]].join(" ")).sort());
      eq(sent, ["business united 90000 UA 0", "economy aeroplan 25000 NH, UA 1", "economy united 20000 UA 1", "economy united 30000 UA 1"], "the page must send every program’s price and airlines, marking those past the cut-off");
      seats.cut = false; await search("nrt", { days: [26, 35] }); await see("ul.fl .fr"); await recorded("NRT", j + 1, "business");
      seats.rows.splice(-3);
    });
    await step("a search of many places also keeps the other cabins it was sent, marked as not for the verdict", async () => {
      await b.run(() => { window.__sent = []; if (window.__wrapped) return; window.__wrapped = 1; const f = window.fetch; window.fetch = (u, o) => { if (o?.method === "POST" && String(u).endsWith("api/prices")) window.__sent.push(...JSON.parse(o.body).rows); return f(u, o); }; });
      /* the only business seat in the pretend data is 10 days out */
      await search("europe", { days: [9, 43] }); await see(".brow[data-do=place]");
      await b.until("prices sent to the history", () => window.__sent.length > 0);
      const marks = await b.run(() => [...new Set(window.__sent.map((x) => (x[2] === "economy" ? "economy " : "other ") + x[9]))].sort());
      eq(marks, ["economy 1", "other 0"], "other cabins must be sent too, marked 0, and the cabin searched marked 1");
    });
    await step("the admin’s People page has a small card on saved searches and price history, with no route or who searched", async () => {
      await b.goto(app.url + "/#people"); await see("#hlth", "saved answer");
      const t = await b.text("#hlth"); has(t, "Saved searches and price history", "now, the oldest from", "Today and yesterday:", "skipped as impossible", "not saved"); for (const x of ["Frankfurt", "LAX", "tester"]) hasNot(t, x);
      await look("Data health card");
    });
  });

  await part("Comparing places", async () => {
    await step("an area lists each city, cheapest first", async () => {
      await search("europe"); await see(".brow[data-do=place]");
      const rows = await b.texts(".brow[data-do=place]"); eq(rows.map((r) => r.split(" ")[0]), ["London", "Paris", "Frankfurt"]);
      eq(await b.run(() => document.querySelectorAll(".brow[data-do=place] b .flag").length), 3);
      has(rows[0], "12,000", "+ $159"); has(rows[1], "18,000", "+ $99"); has(rows[2], "35,000", "+ $6"); has(await b.text(), "Nothing found for"); await look("Comparing places");
    });
    await step("the compared places can be sorted, and the map has nothing to sort", async () => {
      const names = async () => (await b.texts(".brow[data-do=place]")).map((r) => r.split(" ")[0]);
      await b.choose("#psort", "name"); eq(await names(), ["Frankfurt", "London", "Paris"]);
      await b.choose("#psort", "tax"); eq(await names(), ["Frankfurt", "Paris", "London"]);
      await b.click("#mview-map"); await see(".map .tag"); assert.ok(!(await b.has("#psort"))); await b.click("#mview-list"); await b.choose("#psort", "pts");
    });
    await step("filters and the map work while comparing", async () => {
      await b.click("#f-all"); has(await b.text(".pop"), "appear once you open a place"); await b.key("Escape");
      await b.click("#mview-map"); await see(".map .tag", "London 12k"); await look("Comparing map"); await b.click("#mview-list");
    });
    await step("opening a city and going back", async () => { await b.click(".brow[data-do=place]", "Paris"); await see("ul.fl .fr", "18,000"); await b.click("#back"); await see(".brow[data-do=place]", "London"); });
    await step("the browser’s Back button returns from an opened place to the comparison, and Forward opens it again", async () => {
      const press = async (way) => { await b.run((w) => history[w](), way); await sleep(150); await b.settle(); };
      const compared = async () => { await see(".brow[data-do=place]", "London"); assert.ok(!(await b.has("ul.fl"))); hasNot(await b.text("h1"), "Paris"); };
      const inParis = async () => { await see("ul.fl .fr", "18,000"); has(await b.text("h1"), "to Paris"); assert.ok(!(await b.has(".brow"))); };
      await b.click(".brow[data-do=place]", "Paris"); await inParis();
      const asked = seats.log.length; await press("back"); await compared(); eq(seats.log.length, asked, "going back used a search");
      await press("forward"); await inParis();
      /* “All places” and Back are the same step, so Forward still works after either */
      await b.click("#back"); await compared(); await press("forward"); await inParis();
      await b.reload(); await see("#showf"); has(await b.text("h1"), "to Paris"); await showAgain(); await inParis(); await press("back"); await compared();
      /* from another page, one Back returns to the place and the next to the comparison */
      await b.click(".brow[data-do=place]", "Paris"); await inParis(); await b.click("#nav a[href='#tracked']"); await see("h1", "Tracked prices");
      await press("back"); await inParis(); await press("back"); await compared();
      /* a new search starts at the comparison, even where an older one had a place open */
      await b.click(".brow[data-do=place]", "Paris"); await inParis();
      await b.click("#fdates"); await pickDay(day(7)); await pickDay(day(58)); await b.click("[data-do=cdone]"); await b.click(".bar .go"); await compared(); await b.reload(); await see("h2", "Flights aren’t loaded"); has(await b.text(), "1 to 4 searches"); await showAgain(); await compared();
    });
    await step("picking two places with the plus buttons", async () => {
      await b.goto(app.url + "/#"); await b.click("#fto"); await b.type("#pk", "london", { leave: false }); await b.click("[data-do=pkadd][data-t='c:London']");
      await b.type("#pk", "paris", { leave: false }); await b.click("[data-do=pkadd][data-t=CDG], [data-do=pkadd][data-t='c:Paris']"); await b.click("[data-do=pkdone]"); has(await b.text("#fto"), "London", "Paris");
    });
  });

  await part("Round trip", async () => {
    await step("pick the outbound, then returns start after you land", async () => {
      await search("lhr", { kind: "round", back: [11, 30] }); await see("ul.fl .fr"); await b.click("#b-" + day(10)); await b.click("ul.fl .fr", "12,000");
      /* the only flight home on the day you land (9,000) leaves before you get there, so that price must never show, not even for a moment */
      await b.run(() => { window.early = []; const view = document.getElementById("view"); new MutationObserver(() => { const t = view.innerText; if (/(^|[^\d,])9,000|from 9k/i.test(t)) window.early.push(t.slice(0, 300)); }).observe(view, { childList: true, subtree: true }); });
      await b.click("#choose");
      await see(".calcard"); await see("ul.fl .fr", "15,000"); eq(await b.run(() => document.querySelector(".day[aria-pressed=true]")?.id), "d-" + day(17)); await look("Round trip, return");
      has((await b.texts("[data-do=mcabin]"))[0], "from 15k");
      eq(await b.texts(".best button"), [[17, "15,000"], [19, "24,000"]].map(([n, m]) => `${medDate(day(n))} ${m}`)); has((await flights())[0], "LHR to LAX");
      eq(await b.run(() => document.getElementById("dp").disabled), true, "there is no earlier day to step back to");
      eq(await calDay(11), "no seats"); eq(await b.run(() => window.early.slice(0, 1)), []);
      if (!(await b.has("#d-" + day(17)))) await b.click("#mn");
      await b.click("#d-" + day(17)); await see("ul.fl .fr", "15,000"); has((await flights())[0], "11:00 AM – 2:20 PM", "11h 20m", "+ $200");
    });
    await step("both picked: the total, and points never counted twice", async () => {
      await b.click("ul.fl .fr", "15,000"); has(await b.text(".det .do"), "Send 15,000 Chase points to Virgin Atlantic and pay $200."); await unfold(); has(await b.text(".det"), "73,000 Chase points left"); await b.click("#choose");
      await see(".picked"); has(await b.text(".picked"), "Both flights: 27,000 points + $359 taxes", "Your points cover both flights.", "88,000 Chase points left", "73,000 Chase points left", "not live", "check both actual bookings before sending points"); await look("Round trip, both picked");
      eq(await b.run(() => document.querySelectorAll(".picked .paid .ring.b-chase").length), 2);
    });
    await step("the picks are still there after closing and reopening", async () => { await b.reload(); await see(".picked", "27,000 points"); await see("h2", "Flights aren’t loaded"); await look("Round trip, reopened"); await showAgain(); await see(".calcard"); });
    await step("a cash price typed on a picked flight counts in the round trip’s total", async () => {
      const type = async (price) => { await b.click("#leg-out"); await see("ul.fl .fr", "12,000"); if (!(await b.has("#cash"))) await b.click("ul.fl .fr", "12,000"); await unfold(); await b.type("#cash", price); };
      await type("100"); await see(".picked", "Pay $100 cash for this one"); await sleep(900); await b.reload(); await see(".picked", "Pay $100 cash for this one");
      await showAgain(); await type(""); await see(".picked", "27,000 points"); await b.click("#leg-back");
    });
    await step("a pick can be removed and the other leg opened", async () => {
      await b.click("#rm-back"); await see(".picked li.wait"); await b.click("#leg-out"); await see("ul.fl .fr"); await b.click("#leg-back"); await see(".calcard"); await b.click("#d-" + day(17)); await see("ul.fl .fr", "15,000");
    });
    await step("a flight home that leaves after you land puts its own price on that day, not an earlier flight’s", async () => {
      const aa = seats.rows.find((r) => r.ID.startsWith("aaback")), had = aa.trips, dep = day(11) + "T20:00:00Z", arr = day(11) + "T23:30:00Z";
      aa.trips = [...had, { ...had[0], MileageCost: 13000, FlightNumbers: "AA139", DepartsAt: dep, ArrivesAt: arr, AvailabilitySegments: [{ ...had[0].AvailabilitySegments[0], FlightNumber: "AA139", DepartsAt: dep, ArrivesAt: arr }] }];
      try {
        /* other return days, so neither the app nor the server answers from an earlier search */
        await search("lhr", { kind: "round", back: [9, 28] }); await see("ul.fl .fr"); await b.click("#b-" + day(10)); await b.click("ul.fl .fr", "12,000"); await b.click("#choose");
        await see(".calcard"); has((await b.texts("[data-do=mcabin]"))[0], "from 13k");
        eq(await calDay(11), "13k"); await b.click("#d-" + day(11)); await see("ul.fl .fr", "13,000");
        const l = await flights(); eq(l.length, 1); has(l[0], "8:00 PM", "13,000", "+ $6"); await look("Round trip, landing day");
        /* when a filter hides that flight, the words must blame the filter, not the landing time */
        await b.click("#f-all"); await b.click("#fdep-morning"); await b.click(".pop [data-do=fdone]");
        has(await b.text("#list"), "Clear a filter or pick another day"); hasNot(await b.text("#list"), "leaves after you land"); await b.click("#f-clear"); await see("ul.fl .fr", "13,000");
      } finally { aa.trips = had; }
    });
    await step("each flight of a round trip has its own departure and arrival times", async () => {
      await search("lhr", { kind: "round", back: [10, 29] }); await see("ul.fl .fr"); await b.click("#b-" + day(10));
      await b.click("#f-all"); has(await b.text(".pop"), "Outbound departure time", "Outbound arrival time"); await b.click("#fdep-evening"); await b.click(".pop [data-do=fdone]"); eq((await flights()).length, 1);
      await b.click("ul.fl .fr", "12,000"); await b.click("#choose"); await see(".calcard"); await b.click("#d-" + day(17)); await see("ul.fl .fr", "15,000");
      /* the evening choice was for the way there: the 11 AM flight home is still listed */
      eq(await b.run(() => document.getElementById("f-all").innerText.includes("(")), false);
      await b.click("#f-all"); has(await b.text(".pop"), "Return departure time", "Return arrival time"); await look("All filters, return"); await b.click("#farr-morning"); await b.click(".pop [data-do=fdone]"); has(await b.text("#list"), "No flights match");
      await b.click("#f-all"); await b.click("#farr-afternoon"); await b.click("#fdep-morning"); await b.click(".pop [data-do=fdone]"); eq((await flights()).length, 1);
      await b.click("#leg-out"); await see("ul.fl .fr"); eq((await flights()).length, 1); await b.click("#f-all"); eq(await b.run(() => document.querySelector("#fdep-evening").getAttribute("aria-pressed")), "true"); await b.click(".pop [data-do=fclear]", "Clear all");
    });
    await step("a flight home soon after you land is flagged, on its row and in the total", async () => {
      const aa = seats.rows.find((r) => r.ID.startsWith("aaback")), had = aa.trips, dep = day(11) + "T18:30:00Z", arr = day(11) + "T22:00:00Z";
      aa.trips = [...had, { ...had[0], MileageCost: 13000, FlightNumbers: "AA139", DepartsAt: dep, ArrivesAt: arr, AvailabilitySegments: [{ ...had[0].AvailabilitySegments[0], FlightNumber: "AA139", DepartsAt: dep, ArrivesAt: arr }] }];
      try {
        await search("lhr", { kind: "round", back: [8, 27] }); await see("ul.fl .fr"); await b.click("#b-" + day(10)); await b.click("ul.fl .fr", "12,000"); await b.click("#choose");
        await see(".calcard"); await b.click("#d-" + day(11)); await see("ul.fl .fr", "13,000"); has((await flights())[0], "Only 2h 00m after you land");
        await b.click("ul.fl .fr", "13,000"); await b.click("#choose"); await see(".picked", "Your return leaves only 2h 00m after you land"); await look("Round trip, tight return");
        await b.click("#leg-out"); await see("ul.fl .fr", "Your return leaves 2h 00m after this lands");
        await b.click("#leg-back"); await see(".calcard"); await b.click("#d-" + day(17)); await see("ul.fl .fr", "15,000"); hasNot((await flights())[0], "after you land");
        await b.click("ul.fl .fr", "15,000"); await b.click("#choose"); await see(".picked", "Both flights"); hasNot(await b.text(".picked"), "leaves only");
      } finally { aa.trips = had; }
    });
    await step("comparing places on the way home leaves out the day you land", async () => {
      /* leaving from two cities, so the way home compares them, and nothing there has flight times to check */
      await saved({ tabs: [{ id: "twohomes", f: {}, q: { from: ["LAX", "JFK"], to: ["LHR"], d1: day(7), d2: day(40), cabin: "economy", n: 1, trip: "round", r1: day(11), r2: day(18) } }] });
      await b.goto(app.url + "/#s-twohomes"); await showAgain(); await see("ul.fl .fr"); await b.click("#b-" + day(10)); await b.click("ul.fl .fr", "12,000"); await b.click("#choose");
      await see(".brow[data-do=place]", "15,000");
      eq(await b.run(() => document.querySelector(".brow[data-do=place] .strip i").className), "", "the day you land has no bar");
    });
    await step("a length of stay narrows the return days to those it allows, and costs no searches", async () => {
      await search("lhr", { kind: "round", back: [12, 31] }); await see("ul.fl .fr"); await b.click("#b-" + day(10)); await b.click("ul.fl .fr", "12,000"); await b.click("#choose");
      await see(".calcard"); eq(await b.texts(".best button"), [[17, "15,000"], [19, "24,000"]].map(([n, m]) => `${medDate(day(n))} ${m}`));
      /* both return days' flight times are loaded first, so anything asked after this would be the stay's doing */
      await b.click("#b-" + day(19)); await see("ul.fl .fr", "24,000"); await b.click("#b-" + day(17)); await see("ul.fl .fr", "15,000"); const asked = seats.log.length;
      await b.choose("#stay", "3-5"); has(await b.text("#view"), "Nothing fits your length of stay"); has(await b.text(".stayl"), "Return days " + range(day(14), day(16)), "3 to 5 nights after you land");
      await b.choose("#stay", "5-10"); await see(".best button"); eq((await b.texts(".best button")).length, 2);
      await b.choose("#stay", "own"); await b.type("#staymin", "8"); await b.type("#staymax", "8"); await see(".best button");
      eq(await b.texts(".best button"), [`${medDate(day(19))} 24,000`]); has(await b.text(".stayl"), "Return days " + medDate(day(19))); eq(await calDay(17), "no seats");
      eq((await data()).tabs.find((t) => t.q.r1 === day(12)).stay, { k: "own", min: 8, max: 8 }); await look("Round trip, length of stay");
      await b.type("#staymin", "12"); eq(await b.run(() => [document.getElementById("staymin").value, document.getElementById("staymax").value]), ["12", "12"], "the most nights can't be fewer than the fewest");
      await b.choose("#stay", ""); await see(".best button"); eq((await b.texts(".best button")).length, 2); eq(seats.log.length, asked, "the stay cost a search");
    });
  });

  await part("Lower cabin", async () => {
    await step("a flight partly in a lower cabin says how much, on its row and when opened", async () => {
      const vs = seats.rows.find((r) => r.ID.startsWith("vsout")), had = vs.trips;
      /* seats.aero gives the share of the distance flown below the cabin, and leaves it out when there is none */
      vs.trips = had.map((t) => (t.Cabin === "business" ? { ...t, MixedCabinPct: 25 } : t));
      try {
        /* days no other step uses, so nothing is answered from an earlier search */
        await search("lhr", { days: [6, 55] }); await see("ul.fl .fr"); hasNot((await flights()).join(" "), "lower cabin");
        await b.click("#mcabin-business"); await see("ul.fl .fr", "47,500"); has((await flights())[0], "25% in a lower cabin"); await look("Partly lower cabin");
        await b.click("ul.fl .fr", "47,500"); await unfold(); has(await b.text(".det dl"), "In a lower cabin 25% of the way"); hasNot(await b.text(".det dl"), "In this cabin");
        await b.click("#mcabin-economy"); await see("ul.fl .fr", "12,000");
      } finally { vs.trips = had; }
    });
  });

  await part("Transfer bonus", async () => {
    const until = "2099-12-31", extra = [{ bank: "chase", pid: "virgin", extra: 0.4, until }], counts = "Counts Chase’s 40% extra, until " + shortDate(until) + ". Check your bank still shows it before sending.";
    await b.run((x) => sessionStorage.setItem("testBonus", x), JSON.stringify(extra)); await b.reload();
    await step("how to pay counts a current bonus and says until when", async () => {
      await search("lhr"); await see("ul.fl .fr"); await b.click("#b-" + day(10)); await b.click("ul.fl .fr", "12,000");
      has(await b.text(".det .do"), "Send 9,000 Chase points to Virgin Atlantic and pay $159.", "points you send can’t come back"); await unfold(); has(await b.text(".det"), "You’ll have 91,000 Chase points left.", counts);
      await look("Flight opened, with a transfer bonus");
      assert.ok((await b.texts(".ways li")).every((t) => !t.includes("40%")), "the bonus is shown beside a bank that doesn’t have it");
    });
    await step("a round trip counts it on both flights", async () => {
      await search("lhr", { kind: "round", back: [11, 30] }); await see("ul.fl .fr"); await b.click("#b-" + day(10)); await b.click("ul.fl .fr", "12,000"); await b.click("#choose");
      await see(".calcard"); await see("ul.fl .fr", "15,000"); await b.click("ul.fl .fr", "15,000"); has(await b.text(".det .do"), "Send 11,000 Chase points"); await unfold(); has(await b.text(".det"), "80,000 Chase points left", counts); await b.click("#choose");
      await see(".picked"); has(await b.text(".picked"), "Send 9,000 Chase points", "Send 11,000 Chase points", counts, "they can’t come back"); await look("Round trip, with a transfer bonus");
      await b.click("#rm-back"); await b.click("#rm-out");
    });
    await step("being short counts it too", async () => {
      const had = await data();
      await saved({ points: { chase: 5000 }, miles: {} });
      try {
        await search("lhr"); await see("ul.fl .fr"); await b.click("#mcabin-business"); await see("ul.fl .fr", "47,500"); await b.click("ul.fl .fr", "47,500");
        has(await b.text(".det .do.no"), "29,000 Chase points short", counts); hasNot(await b.text(".det .do"), "come back");
        await b.click("#mcabin-economy"); await see("ul.fl .fr", "12,000");
      } finally { await saved({ points: had.points, miles: had.miles }); }
    });
    await step("a bonus with a catch shows the catch beside it", async () => {
      const catchText = "Only for made-up card holders, and at least 50,000 points a transfer.";
      await b.run((x) => sessionStorage.setItem("testBonus", x), JSON.stringify([{ ...extra[0], note: catchText }])); await b.reload();
      await search("lhr"); await see("ul.fl .fr"); await b.click("#b-" + day(10)); await b.click("ul.fl .fr", "12,000");
      await unfold(); has(await b.text(".det"), "Counts Chase’s 40% extra, until " + shortDate(until) + ". " + catchText + " Check your bank still shows it before sending.");
      await b.run((x) => sessionStorage.setItem("testBonus", x), JSON.stringify(extra)); await b.reload();
    });
    await step("My points names the bonus and says How to pay counts it", async () => {
      await b.goto(app.url + "/#points"); has(await b.text(), "Chase to Virgin Atlantic: 40% extra, until " + shortDate(until), "How to pay counts", "Not confirmed: check that your bank shows the same");
    });
    await b.run(() => sessionStorage.removeItem("testBonus"));
  });

  await part("Nothing found", async () => {
    await step("no single ticket offers two tickets, cheapest first", async () => {
      await search("lun"); await see("h2", "No single ticket found"); await b.click("#hops"); await see(".tile.hop");
      const t = await b.texts(".tile.hop"); has(t[0], "Through Doha", "70,000", "if the days line up"); has(t[1], "Through Addis Ababa", "75,000", "if the days line up"); has(t[2], "Through Johannesburg", "See prices"); hasNot(t[2], "line up");
      has(await b.text(), "On two tickets you may have to collect your bags and check them in again."); await look("Two tickets");
    });
    await step("pressing one ticket opens its own search", async () => { await b.click(".tile.hop [data-do=leg]"); await see("h1", "to Doha"); });
    await step("From and To in the same city is refused before a search is used", async () => {
      const from = seats.log.length;
      await b.goto(app.url + "/#"); await b.click("#ftrip-one"); await pickPlace("#fto", "los angeles"); await b.click(".bar .go");
      await see("#err", "From and To are the same place."); await sleep(800); eq(searches(from).length, 0);
    });
    await step("a flight with no times shows its airlines’ names in full", async () => {
      const when = day(30), extra = { ID: "notimesAAAAAAAAA", Source: "american", Date: when, TaxesCurrency: "USD", UpdatedAt: new Date().toISOString(), Route: { OriginAirport: "LAX", DestinationAirport: "NRT", Distance: 5450 }, YAvailable: true, YMileageCost: "35000", YTotalTaxes: 560, YRemainingSeats: 4, YAirlines: "AA, BA", trips: [] };
      seats.rows.push(extra);
      try {
        await search("nrt", { days: [28, 34] }); await see("ul.fl .fr", "times not confirmed"); has((await flights())[0], "American Airlines + British Airways");
        await look("Flight with no times");
        for (const size of ["computer", "phone"]) {
          await b.view(size); await b.settle();
          eq(await b.run(() => [...document.querySelectorAll("ul.fl .fr b")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText)), [], "words cut off, " + size);
        }
        await b.view("computer", "light");
      } finally { seats.rows.splice(seats.rows.indexOf(extra), 1); }
    });
    await step("a seat whose taxes aren’t confirmed comes after one whose taxes are listed, in the list and in the day’s price", async () => {
      const seat = (ID, Source, miles, cents, air) => ({ ID, Source, Date: day(38), TaxesCurrency: "USD", UpdatedAt: new Date().toISOString(), Route: { OriginAirport: "LAX", DestinationAirport: "NRT", Distance: 5450 }, YAvailable: true, YMileageCost: String(miles), YTotalTaxes: cents, YRemainingSeats: 4, YAirlines: air, trips: [] });
      const extra = [seat("notaxAAAAAAAAAAA", "virginatlantic", 30000, 0, "VS"), seat("taxedAAAAAAAAAAA", "flyingblue", 40000, 5000, "AF")];
      seats.rows.push(...extra);
      try {
        await search("nrt", { days: [36, 42] }); await see("ul.fl .fr", "taxes not confirmed");
        let l = await flights(); has(l[0], "40,000", "+ $50"); has(l[1], "30,000", "taxes not confirmed");
        eq(await calDay(38), "40k"); has(await b.text(".best"), "40,000");
        await look("Unconfirmed taxes in Best for me");
        await b.choose("#sort", "pts"); l = await flights(); has(l[0], "30,000"); await b.choose("#sort", "best");
      } finally { for (const x of extra) seats.rows.splice(seats.rows.indexOf(x), 1); }
    });
  });

  await part("Tracked prices", async () => {
    await step("before anything is tracked, the bell says drops are only found by checking", async () => { await b.click("#bell"); has(await b.text(".pop"), "press “Check prices”"); await b.key("Escape"); });
    await step("tracking a price", async () => {
      await search("lhr", { days: [8, 58] }); await see("ul.fl .fr"); await b.click("#trk"); await toast("Tracking");
      await b.goto(app.url + "/#tracked"); has(await b.text(".track"), "12,000 points per person", "London Heathrow");
      eq(await b.run(() => !!document.querySelector(".card.track h2 .flag")), true, "a tracked price has no flag");
      has(await b.text(".head"), "only when you press", "Check prices"); hasNot(await b.text(), "tells you when it drops"); await b.click("#tip-tracked"); has(await b.text(".pop"), "doesn’t check by itself"); await b.key("Escape"); await plainLabel();
    });
    await step("alerts made on seats.aero are listed only when asked for, cost one search and can't inject anything", async () => {
      await b.goto(app.url + "/#tracked"); await see("#sa-load"); has(await b.text(".sa"), "Alerts are made on its site", "Show my alerts (1 search)"); hasNot(await b.text(".sa"), "Summer");
      const before = seats.log.filter((x) => x.path === "/alerts").length; eq(before, 0, "alerts were asked for without a press");
      await b.click("#sa-load"); await see(".salist li"); eq(seats.log.filter((x) => x.path === "/alerts").length, 1);
      has(await b.text(".salist"), "Los Angeles", "London Heathrow", "Business", "Virgin Atlantic", "up to 80,000 points", "nonstop", "<b>Summer</b> trip", "Any day", "paused", "Premium");
      eq(await b.run(() => document.querySelectorAll(".salist b b, .salist li b").length), 2, "a name from seats.aero was run as page code"); await look("seats.aero alerts");
      const link = await b.run(() => document.getElementById("sa-make")); assert.ok(link, "no link to make alerts");
      eq(await b.run(() => [document.getElementById("sa-make").href, document.getElementById("sa-make").rel]), ["https://seats.aero/alerts", "noopener noreferrer"]);
      has(await b.text("#sa-load"), "Update (up to 1 search)"); await b.click("#sa-load"); await see(".salist li"); eq(seats.log.filter((x) => x.path === "/alerts").length, 1, "asking again within half an hour should cost nothing");
    });
    await step("a price drop is noticed and listed under the bell", async () => {
      seats.price = { vsout: 11000 }; await b.click("#ca"); await toast("Prices are up to date"); has(await b.text(".track"), "11,000");
      has(await b.run(() => document.getElementById("bell").getAttribute("aria-label")), "1 new"); await b.click("#bell"); has(await b.text(".pop"), "dropped to 11,000", "Was 12,000 points"); await look("Price drops"); await b.key("Escape");
    });
    await step("price history draws a chart", async () => {
      const tracks = (await data()).tracks; tracks[0].hist = { [day(-9)]: 15000, [day(-5)]: 13000, [day(-2)]: 12000, ...tracks[0].hist };
      await saved({ tracks }); await see(".track"); assert.ok(await b.has(".chart svg")); has(await b.text(".track"), "below usual"); await look("Tracked prices");
    });
    await step("tracked prices and saved flights sort, and fold into a list", async () => {
      const t = (await data()).tracks[0], other = { ...t, id: "tb", low: 99000, q: { ...t.q, d1: day(3), to: ["c:Paris"] } };
      const flight = (id, miles, d) => ({ id, k: id, o: "LAX", d: "JFK", date: day(d), cab: "economy", n: 1, pid: "united", miles, taxes: 5.6, at: Date.now() });
      await saved({ tracks: [t, other], saved: [flight("s1", 20000, 10), flight("s2", 10000, 30)] }); await see(".track");
      const order = () => b.run(() => [[...document.querySelectorAll(".track h2")].map((h) => (h.textContent.includes("Paris") ? "Paris" : "London")), [...document.querySelectorAll(".svf [data-do=unsavef]")].map((x) => x.dataset.id)]);
      eq(await order(), [["London", "Paris"], ["s1", "s2"]]);
      await b.choose("#tsort", "pts"); eq(await order(), [["London", "Paris"], ["s2", "s1"]]);
      await b.choose("#tsort", "date"); eq(await order(), [["Paris", "London"], ["s1", "s2"]]); await look("Tracked, sorted");
      await b.click("#tview-list"); eq(await b.run(() => [document.querySelectorAll(".slim summary").length, document.querySelectorAll(".slim details[open]").length]), [4, 0]);
      has(await b.text("#tr-" + t.id), "11,000 pts", "London"); has(await b.text("#sv-s1"), "20,000 pts", "Not live"); await look("Tracked, list");
      await b.click("#tr-" + t.id); has(await b.text(".slim details[open]"), "below usual", "See flights"); await look("Tracked, list, one opened");
      await sleep(600); await b.reload(); await see(".slim summary"); eq([(await data()).set.tsort, (await data()).set.tview], ["date", "list"]);
      await b.click("#tview-cards"); await b.choose("#tsort", "new"); assert.ok(!(await b.has(".slim"))); await saved({ tracks: [t], saved: [] }); await see(".track");
    });
    await step("opening and removing a tracked price", async () => {
      await b.click("[data-do=opentrack]"); await see("h1", "London"); await b.goto(app.url + "/#tracked"); await b.click("[data-do=untrack]"); await see("h2", "Nothing tracked yet");
    });
    await step("a removed tracked price can be brought back with Undo, history and price drops included", async () => {
      await b.click("#toast [data-do=undo]"); await see(".track"); has(await b.text(".track"), "11,000", "below usual"); assert.ok(await b.has(".chart svg"));
      const d = await data(); eq([d.tracks.length, Object.keys(d.tracks[0].hist).length, d.alerts.length], [1, 4, 1]); await look("Tracked price brought back");
      await b.click("[data-do=untrack]"); await see("h2", "Nothing tracked yet"); eq([(await data()).tracks, (await data()).alerts], [[], []]);
    });
  });

  await part("Errors and old searches", async () => {
    await step("seats.aero failing is explained, and Try again works", async () => {
      seats.fail = 500; await search("lhr", { days: [9, 57] }); await see("h2", "Search didn’t work"); has(await b.text(), "seats.aero returned error 500"); await look("Search error");
      seats.fail = 0; await b.click("#again"); await see("ul.fl .fr");
    }, { allow: (p) => p.status === 502 });
    await step("after reopening the app, a saved search uses nothing until “Show flights” is pressed", async () => {
      const asked = () => b.run(() => performance.getEntriesByType("resource").filter((e) => e.name.includes("/api/search")).length);
      const waits = async () => { await see("h2", "Flights aren’t loaded"); await sleep(800); eq([await asked(), await b.has("ul.fl"), await b.run(() => document.getElementById("trk").disabled)], [0, false, true]); };
      await search("lhr", { days: [9, 57] }); await see("ul.fl .fr"); const tab = await b.run(() => "#tab-" + location.hash.slice(3));
      await b.reload(); await waits(); has(await b.text(), "Nothing is searched until you press", "up to 2 searches"); await look("Saved search, reopened");
      /* pressing its tab after opening the app elsewhere waits too */
      await b.goto(app.url + "/#"); await b.reload(); await b.click(tab); await waits();
      await showAgain(); await see("ul.fl .fr"); assert.ok((await asked()) > 0);
      /* once asked for, going away and back doesn't ask again */
      await b.click("#nav a", "My points"); await see("h1", "My points"); await b.click("#nav a", "Flights"); await see("ul.fl .fr");
    });
    await step("a search whose dates have passed asks for new ones", async () => {
      await saved({ tabs: [{ id: "oldsearch", f: {}, q: { from: ["LAX"], to: ["LHR"], d1: day(-30), d2: day(-2), cabin: "economy", n: 1 } }] });
      await b.goto(app.url + "/#s-oldsearch"); await see("h2", "These dates have passed"); await look("Dates passed"); await b.click("#redate"); assert.ok(await b.has(".pop #cal")); await b.key("Escape");
    });
    await step("signed out while using the app: a search or a save goes to the sign-in page, which says so", async () => {
      await b.goto(app.url + "/#hotels"); await see("h1", "Hotels"); await b.send("Network.clearBrowserCookies");
      await stayAt("Paris"); await b.click("#hgo"); await see("h1", "Sign in"); eq(await b.text("#lerr"), "You were signed out. Sign in again.");
      await signInAs("tester", pw); await b.goto(app.url + "/#points"); await see("h1", "My points"); await b.send("Network.clearBrowserCookies");
      await b.type("#pt-bilt", "21,000"); await see("h1", "Sign in"); eq(await b.text("#lerr"), "You were signed out. Sign in again. Your last change wasn’t saved.");
      await b.reload(); await see("h1", "Sign in"); eq(await b.run(() => document.getElementById("lerr").hidden), true, "the message stays after it was read");
      /* the server can't be reached when the sign-in page opens: plain words and a button to try again */
      await b.send("Network.setBlockedURLs", { urls: ["*/api/me"] }); await b.reload(); await see("h1", "Can’t open the app"); await look("Can’t open the app", PHONE_ONLY);
      await b.send("Network.setBlockedURLs", { urls: NO_TILES }); await b.click("#lgo", "Try again"); await see("h1", "Sign in");
      await signInAs("tester", pw);
    }, { allow: (p) => p.status === 401 });
  });

  await part("Airports", async () => {
    const row = (id, source, from, to, when, miles, taxes, air) => ({ ID: (id + "AAAAAAAAAAAAAAAA").slice(0, 16), Source: source, Date: day(when), TaxesCurrency: "USD", UpdatedAt: new Date().toISOString(), Route: { OriginAirport: from, DestinationAirport: to, Distance: 5456 }, YAvailable: true, YMileageCost: String(miles), YTotalTaxes: taxes, YRemainingSeats: 4, YAirlines: air, trips: [] });
    /* one program from two airports on one day, the dearer one listed first, and a cheaper way to Paris from Burbank */
    const extra = [row("burdear", "virginatlantic", "BUR", "LHR", 24, 20000, 5000, "VS"), row("laxcheap", "virginatlantic", "LAX", "LHR", 24, 9000, 15900, "VS"), row("burpar", "flyingblue", "BUR", "CDG", 14, 15000, 9860, "AF")];
    const had = await data();
    seats.rows.unshift(extra[0]); seats.rows.push(extra[1], extra[2]);
    try {
      await step("one airport and its whole city read differently", async () => {
        await pickPlace("#ffrom", "lax"); has(await b.text("#ffrom"), "Los Angeles LAX"); hasNot(await b.text("#ffrom"), "airports");
        await pickPlace("#ffrom", "los angeles"); has(await b.text("#ffrom"), "From, all 5 airports", "Los Angeles"); hasNot(await b.text("#ffrom"), "LAX");
        await look("Whole city picked");
      });
      await step("cheap flights and Your top 5 say which airports each price uses", async () => {
        await saved({ home: ["c:Los Angeles"], favs: ["c:London", "c:Paris"], tabs: [], tracks: [], alerts: [] });
        await b.click("#getd"); await see(".tile strong");
        const tiles = await b.texts(".tile"), tile = (city) => tiles.find((t) => t.startsWith(city));
        has(tile("Paris"), "15,000", "BUR to CDG"); has(tile("London"), "9,000", "LAX to LHR"); has(tile("New York"), "LAX to JFK");
        const rows = await b.texts(".ranks .rank"); has(rows.find((t) => t.includes("London")), "LAX to LHR"); has(rows.find((t) => t.includes("Paris")), "BUR to CDG");
        await look("Airports on cheap flights");
      });
      await step("a search lists its airports, and cheapest days and tracked prices say which", async () => {
        await b.click(".tile", "London"); await see("ul.fl .fr"); has(await b.text(".head"), "Airports: LAX, BUR, SNA, ONT, LGB to LHR, LGW, STN, LCY");
        has((await b.texts(".best button"))[0], "9,000", "LAX to LHR"); await look("Search over several airports");
        await b.click("#trk"); await toast("Tracking"); await b.goto(app.url + "/#tracked"); has(await b.text(".track"), "9,000 points per person", "LAX to LHR"); await look("Tracked price with airports");
      });
      await step("comparing places shows the airports and taxes of the very price listed", async () => {
        await search("europe"); await see(".brow[data-do=place]");
        const rows = await b.texts(".brow[data-do=place]"), line = (city) => rows.find((t) => t.startsWith(city));
        has(line("London"), "LAX to LHR", "9,000", "+ $159"); hasNot(line("London"), "BUR"); has(line("Paris"), "BUR to CDG", "15,000");
        has(await b.text(".head"), "Leaving from LAX, BUR, SNA, ONT, LGB"); await look("Comparing from a whole city");
      });
    } finally {
      for (const r of extra) { const i = seats.rows.indexOf(r); if (i >= 0) seats.rows.splice(i, 1); }
      if (!broken) await saved({ home: had.home, favs: had.favs, tabs: had.tabs, tracks: had.tracks, alerts: had.alerts });
    }
  });

  await part("Hotels", async () => {
    const asked = () => seats.log.filter((x) => x.path === "/rooms/search").length, rows = () => b.run(() => document.querySelectorAll("ul.hotels li").length);
    const nightly = () => seats.log.filter((x) => x.path === "/rooms/availability").length, roomly = () => seats.log.filter((x) => x.path.startsWith("/rooms/availability/")).length;
    const names = () => b.run(() => [...document.querySelectorAll("ul.hotels h3")].map((e) => e.textContent.split(" ")[0]));
    const li = async (name) => (await b.texts("ul.hotels li")).find((t) => t.includes(name));
    const pins = () => b.until("the pins on the map", () => document.querySelectorAll("#hmap .pin").length).then(() => b.run(() => [...document.querySelectorAll("#hmap .pin")].map((e) => e.id.slice(4) + " " + e.textContent).sort()));
    /* a fresh page, then the same search: opened hotels and typed words don't carry over */
    const open = async () => { await b.goto(app.url + "/#hotels"); await b.reload(); await see("h1", "Hotels"); await stayAt("San Francisco"); await b.click("#hgo"); await see("ul.hotels li"); };
    const mine = { points: { chase: 100000, amex: 50000, cap1: 60000, citi: 40000, bilt: 20000 }, cards: ["csp", "ago", "ovx", "tse"] };
    const wide = async (title) => { for (const size of ["phone", "computer"]) { await b.view(size); await b.settle(); eq(await b.run(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "sideways scroll on " + size + ": " + title); } };

    await step("hotels are only searched when asked for, and are listed beside a map with points on the pins", async () => {
      await b.goto(app.url + "/#hotels"); await see("h1", "Hotels"); eq(asked(), 0, "a hotel search ran without a press"); hasNot(await b.text("#view"), "Grand Hyatt");
      await b.click("#hgo"); has(await b.text("#view"), "Type a city or area first"); eq(asked(), 0);
      const left = async () => +(await b.text("#calls b")).replace(/,/g, ""); has(await b.text("#calls"), "hotel searches left"); const was = await left();
      await stayAt("San Francisco"); await b.click("#hgo"); await see("ul.hotels li"); eq(asked(), 1); eq(await rows(), 7);
      await b.until("the hotel count to go down", (n) => +document.querySelector("#calls b").textContent.replace(/,/g, "") === n, [was - 1]);
      await b.click("#calls"); has(await b.text(".pop"), "Hotel searches left today"); await look("Hotel searches left"); await b.key("Escape");
      const q = seats.log.findLast((x) => x.path === "/rooms/search").query; eq([q.location, q.nights, q.take], ["San Francisco", "3", "200"]);
      /* exact dates unless asked otherwise: check in on that day only, 3 nights */
      eq([q.start_date, q.end_date], [day(30), day(30)], "the search isn't for the exact check-in day"); eq(await b.run(() => [document.getElementById("hdate").value, document.getElementById("hout").value, document.getElementById("hwin").value]), [day(30), day(33), "0"]);
      has(await li("Grand Hyatt"), "Excellent", "Upscale", "Hyatt", "20,000", "total points for 3 nights", "6,666 a night", "cash ~$570", "Bilt: send 20,000", "Checked 1 hour ago");
      has(await li("Mystery Lodge"), "<b>x</b>", "No cash price"); has(await li("Super 8"), "Budget", "Good"); has(await li("Hilton San Francisco"), "Poor"); has(await b.text("#view"), "7 stays", "Not live", "Not confirmed");
      eq((await names())[0], "Super", "stays start with the fewest points");
      eq(await b.run(() => document.querySelectorAll(".hotel h3 b").length), 0, "a hotel name was run as page code");
      eq(await pins(), ["h1 20k", "h2 90k", "h3 135k", "h4 60k", "h5 15k", "h6 75k"], "the pins don't say each stay's points");
      has(await b.text(".hmapcol"), "OpenStreetMap", "1 stay here had no position", "Hyatt", "Wyndham");
      eq(await b.run(() => document.querySelector(".hlist").getBoundingClientRect().right <= document.querySelector(".hmapslot").getBoundingClientRect().left), true, "the map isn't beside the list");
      eq(await b.run(() => [...document.querySelectorAll("#hmap img.leaflet-tile")].every((e) => e.src.startsWith("https://tile.openstreetmap.org/") && e.referrerPolicy === "strict-origin-when-cross-origin")), true);
      eq(await b.run(() => [...document.querySelectorAll("ul.hotels img.shot")].every((e) => e.src.startsWith("https://") && e.referrerPolicy === "no-referrer")), true, "a hotel picture sends where it was seen from");
      await look("Hotels");
      await b.click("#pin-h2"); eq(await b.run(() => [document.querySelector("li.hotel.sel h3").textContent.split(" ")[0], document.getElementById("pin-h2").classList.contains("on")]), ["Park", true], "pressing a pin didn't mark its stay");
      eq(asked(), 1);
    });
    await step("the “Where” box offers places and takes any words, and recent searches are one press away", async () => {
      const where = () => b.text("#hloc"), calls = asked();
      assert.ok(!(await b.has("#htry-0")) && !(await b.has("#hagain-0")), "suggestions sit between the search and its stays");
      await b.reload(); await see("h1", "Hotels"); eq(await where(), "City or area"); has(await b.text("#hagain-0"), "San Francisco"); await look("Hotels, before a search");
      await b.click("#htry-0"); const offered = await b.text("#htry-0"); eq(await where(), offered);
      await b.click("#hagain-0"); eq(await where(), "San Francisco");
      await b.click("#hloc"); has(await b.text("#pklist"), "Searched before");
      await b.type("#pk", "san", { leave: false }); has(await b.text("#pklist"), "San Diego", "San Francisco", "Search it as typed");
      await b.type("#pk", "Amalfi coast", { leave: false }); await look("Hotels, places offered"); await b.key("Enter"); eq(await where(), "Amalfi coast");
      eq(asked(), calls, "picking a place searched by itself"); await stayAt("San Francisco"); await b.click("#hgo"); await see("ul.hotels li"); eq(asked(), calls);
    });
    await step("“where you want to be” gives each stay its distance, closest first, and costs no search", async () => {
      const calls = asked(), geo = () => seats.log.filter((x) => x.path === "/geo/search");
      assert.ok(!(await b.has("#hsort-near")) && !(await b.has("#hrad")) && !(await b.has(".dist")), "distances showed with no spot");
      await b.type("#hnear", "Ferry Building"); await see(".dist", "from your spot");
      eq(geo().at(-1).query.q, "Ferry Building, San Francisco"); eq(asked(), calls, "looking up a spot cost a search");
      eq(await names(), ["Super", "Grand", "Hilton", "Courtyard", "Park", "Hampton", "Mystery"], "not closest first");
      has(await li("Grand Hyatt"), "0.9 mi from your spot"); has(await li("Mystery Lodge"), "Distance not known");
      eq(await b.run(() => document.getElementById("hsort-near").getAttribute("aria-pressed")), "true"); await b.until("your spot on the map", () => !!document.querySelector("#hmap .spot"));
      await b.choose("#hrad", "1"); eq(await rows(), 2); has(await b.text("#view"), "2 of 7 stays within 1 mile"); await b.until("the distance circle", () => !!document.querySelector("#hmap .ring-mi"));
      await look("Hotels, near a spot");
      await b.choose("#hrad", "3"); eq(await rows(), 5); await b.choose("#hrad", "0"); eq(await rows(), 7);
      await b.click("#hsort-pts"); eq((await names()).slice(0, 3), ["Super", "Grand", "Mystery"]); await b.click("#hsort-near"); eq((await names())[1], "Grand");
      await b.click("#hnospot"); assert.ok(!(await b.has(".dist")) && !(await b.has("#hrad")) && !(await b.has("#hsort-near")), "the spot stayed"); eq((await names()).slice(0, 3), ["Super", "Grand", "Mystery"]);
      await b.type("#hnear", "nowhere at all"); await see("#hspoterr", "Couldn’t find “nowhere at all”"); assert.ok(!(await b.has(".dist")));
      /* typed before searching: the search measures from it. Or press the map */
      await b.reload(); await see("h1", "Hotels"); await stayAt("San Francisco"); await b.type("#hnear", "Ferry Building"); await b.click("#hgo"); await see(".dist", "from your spot"); eq((await names())[0], "Super");
      await b.click("#hnospot"); await b.click("#hdrop"); has(await b.text("#hdrop"), "Press the map");
      const at = await b.run(() => { const e = document.getElementById("hmap"); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.08 }; });
      for (const type of ["mousePressed", "mouseReleased"]) await b.send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
      await see(".dist", "from your spot"); await b.until("your spot on the map", () => !!document.querySelector("#hmap .spot")); has(await b.text("#hdrop"), "Put my spot on the map");
      eq(await b.run(() => document.getElementById("hnear").value), ""); eq(asked(), calls, "choosing a spot searched"); await b.click("#hnospot");
    });
    /* the owner typed "washington dc" and got Arlington first, with no word on what was searched (Dec 8) */
    await step("“Where” understands nicknames, extra words and slips, says what it searched, and measures from the centre", async () => {
      const calls = asked(), geo = () => seats.log.filter((x) => x.path === "/geo/search").map((x) => x.query.q), where = () => b.text("#hloc");
      await b.reload(); await see("h1", "Hotels");
      for (const [typed, shown] of [["nyc", "New York"], ["la", "Los Angeles"], ["vegas", "Las Vegas"]]) { await b.click("#hloc"); await b.type("#pk", typed, { leave: false }); has(await b.text("#pk0"), shown); await b.key("Enter"); eq(await where(), shown); }
      await b.click("#hloc"); await b.type("#pk", "washington dc", { leave: false }); has(await b.text("#pk0"), "Washington"); has(await b.text("#pklist"), "Search it as typed"); await look("Hotels, washington dc understood");
      await b.key("Enter"); eq(await where(), "Washington");
      await b.click("#hloc"); await b.type("#pk", "washingtn", { leave: false }); has(await b.text("#pklist"), "No match for “washingtn”", "Did you mean"); has(await b.text("#pk0"), "Washington", "Did you mean?");
      await b.key("Enter"); assert.ok(await b.has("#pk"), "Enter picked a guess nobody asked for"); eq(await where(), "Washington"); await look("Hotels, did you mean");
      await b.click("#pk0 [data-do=pkone]"); eq(await where(), "Washington");
      await b.click("#hloc"); await b.type("#pk", "xqzvk", { leave: false }); has(await b.text("#pklist"), "Search it as typed"); hasNot(await b.text("#pklist"), "Did you mean"); await b.key("Enter"); eq(await where(), "xqzvk");
      await b.click("#hloc"); await b.type("#pk", "washington dc", { leave: false }); await b.key("Enter");
      await b.click("#hgo"); await see(".dist", "from the centre");
      eq(seats.log.findLast((x) => x.path === "/rooms/search").query.location, "Washington, DC", "hotels weren't asked for the DC words"); eq(asked(), calls + 1); has(geo().join("|"), "Washington, DC");
      has(await b.text("#view"), "7 stays around Washington, District of Columbia"); eq(await b.run(() => document.getElementById("hsort-near").getAttribute("aria-pressed")), "true", "not closest first");
      eq(await names(), ["Super", "Grand", "Hilton", "Courtyard", "Park", "Hampton", "Mystery"]); has(await li("Grand Hyatt"), "0.9 mi from the centre");
      eq(await b.run(() => document.getElementById("hrad").getAttribute("aria-label")), "How far from the centre");
      await b.until("the centre on the map", () => !!document.querySelector("#hmap .spot.mid")); assert.ok(!(await b.has("#hmap .spot:not(.mid)")), "the centre looked like your spot");
      await look("Hotels, around the centre");
      await b.type("#hnear", "Ferry Building"); await see(".dist", "from your spot"); await b.until("your spot on the map", () => !!document.querySelector("#hmap .spot:not(.mid)"));
      eq(geo().at(-1), "Ferry Building, Washington, DC"); assert.ok(!(await b.has("#hmap .spot.mid")), "both marks showed");
      await b.click("#hnospot"); await see(".dist", "from the centre"); eq(asked(), calls + 1, "a spot or a centre cost a search");
    });
    await step("a place that looks up far from its own stays gets no centre, so nothing is measured from the wrong place", async () => {
      await b.reload(); await see("h1", "Hotels"); await stayAt("Faraway coast"); await b.click("#hgo"); await see("ul.hotels li");
      assert.ok(!(await b.has(".dist")) && !(await b.has("#hsort-near")) && !(await b.has("#hmap .spot")), "a centre far from every stay was used"); hasNot(await b.text("#view"), "around"); eq((await names())[0], "Super");
    });
    await step("a place rooms.aero can't find, or has too many hotels, is said in words, with the nearest spellings to press", async () => {
      await b.reload(); await see("h1", "Hotels"); await b.click("#hloc"); await b.type("#pk", "Pariss", { leave: false }); await b.click("[data-do=pkone][data-t=Pariss]"); await b.click("#hgo");
      await see("#view .bad", "couldn’t find that place"); has(await b.text("#view"), "Did you mean", "Paris"); await look("Hotels, place not found"); const calls = asked();
      await b.click("#hmean-0"); eq(await b.text("#hloc"), "Paris"); hasNot(await b.text("#view"), "couldn’t find that place"); eq(asked(), calls, "choosing a spelling searched");
      await stayAt("Everywhere"); await b.click("#hgo"); await see("#view .bad", "too many hotels"); hasNot(await b.text("#view"), "Did you mean");
      await stayAt("Nowhereland"); await b.click("#hgo"); await see("#view .bad", "couldn’t find that place"); assert.ok(!(await b.has("#hmean-0")), "a guess for a word nothing is near");
      /* a place as big as a state is cut short by rooms.aero: the list says so, and a normal search doesn't */
      await stayAt("California"); await b.click("#hgo"); await see("ul.hotels li"); has(await b.text("#hcut"), "more hotels than one search can list", "smaller area");
      await stayAt("Oakland"); await b.click("#hgo"); await see("ul.hotels li"); assert.ok(!(await b.has("#hcut")), "a normal search said it was cut short");
    }, { allow: (p) => p.status === 400 && /\/api\/hotels$/.test(p.text) });
    await step("stays can be sorted, filtered, and shown as cards or a list, without searching again", async () => {
      await saved(mine); await open(); const calls = asked();
      const was = await names();
      await b.click("#hsort-value"); const best = await names(); eq(best[0], "Grand", "best value first"); eq(best.at(-1), "Mystery", "a stay with no cash price goes last");
      await b.click("#hsort-cash"); eq((await names()).at(-1), "Mystery"); await b.click("#hsort-date"); eq(await rows(), 7); await b.click("#hsort-pts"); eq(await names(), was);
      await b.choose("#hprog", "hyatt"); eq(await rows(), 2); has(await b.text("#view"), "2 of 7 stays"); await b.choose("#hprog", "");
      await b.choose("#hpts", "mine"); eq(await rows(), 5, "only stays your points can pay"); hasNot(await b.text("ul.hotels"), "Park Hyatt");
      await b.choose("#hpts", "30000"); eq(await rows(), 2); await b.choose("#hpts", "60000"); eq(await rows(), 4); await b.choose("#hpts", ""); eq(await rows(), 7);
      await b.click("#hview-list"); eq(await rows(), 7); assert.ok(await b.has("ul.hotels.slim"), "no list view");
      eq(await b.run(() => [...document.querySelectorAll("ul.hotels li")].every((e) => e.getBoundingClientRect().height < 100)), true, "a list row is as tall as a card");
      await look("Hotels as a list");
      await open(); assert.ok(await b.has("ul.hotels.slim"), "the list view was forgotten"); await b.click("#hview-cards"); assert.ok(!(await b.has("ul.hotels.slim")));
      eq(asked(), calls, "sorting, filtering or changing the view searched");
    });
    await step("“Upscale and up” hides the rest, asking again is free, and a phone shows the list or the map", async () => {
      const calls = asked();
      await b.click("#hup"); eq(await rows(), 3); hasNot(await b.text("ul.hotels"), "Hampton"); eq(await b.run(() => document.getElementById("hup").getAttribute("aria-pressed")), "true");
      await b.click("#hup"); eq(await rows(), 7); await b.click("#hgo"); await see("ul.hotels li"); eq(asked(), calls, "the same hotel search cost another call");
      await b.view("phone"); await b.until("the phone's List and Map buttons", () => !!document.getElementById("hside-map")); assert.ok(!(await b.has("#hmap")), "the map is squeezed in beside the list");
      await b.click("#hside-map"); eq((await pins()).length, 6); eq(await rows(), 0);
      await b.click("#pin-h2"); eq(await rows(), 1); has(await li("Park Hyatt"), "90,000");
      eq(await b.run(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "sideways scroll on a phone's map");
      for (const f of await b.run(lookAtScreen, true)) note(f, "phone", "light", "Hotels, phone map");
      await b.click("#hside-list"); eq(await rows(), 7); await b.view("computer"); await b.until("the list beside the map", () => !!document.querySelector(".hsplit"));
      await wide("the list"); eq(asked(), calls);
    });
    await step("an opened hotel says what to send and what is left, with the same care as an opened flight, and searches nothing by itself", async () => {
      await open(); const before = seats.log.length;
      await b.click("#hs-h1"); await see("#hname", "Grand Hyatt San Francisco");
      const t = await b.text(".hopen"); has(t, "345 Stockton St", "World of Hyatt", "Upscale (our guess)", "20,000 total points", "3 nights from " + shortDate(day(30)), "6,666 a night", "cash about $570", "Send 20,000 Bilt points to Hyatt.", "0 left after", "can’t come back", "Rate not confirmed", "Not live", "Checked 1 hour ago", "check the hotel’s site");
      assert.ok(await b.has(".hopen .do .ring"), "no points ring");
      eq(await b.run(() => ["rv-0", "hgh"].map((id) => { const a = document.getElementById(id); return [a.href.split("?")[0], decodeURIComponent(a.href).includes("Grand Hyatt San Francisco"), a.rel]; })), [["https://www.google.com/maps/search/", true, "noopener noreferrer"], ["https://www.google.com/travel/search", true, "noopener noreferrer"]]);
      await b.click("#about-open"); has(await b.text(".pop"), "Upscale is our guess from the brand", "Category 6", "compares 2.9¢ a point with all stays in this search"); await b.key("Escape");
      await b.click("#h-pay"); has(await b.text(".hpay"), "Bilt", "1,000 hotel points per 1,000 sent", "Send 20,000", "You have 20,000", "Chase Sapphire Preferred", "750 hotel points per 1,000 sent", "Send 27,000", "You have 100,000", "Not confirmed");
      await b.click("#rates-pay-0"); has(await b.text(".pop"), "Sapphire Reserve sends 1 to 1", "Can’t pay this stay: Amex, Capital One and Citi", "blogs, not the banks", `Transfer rates to hotels checked ${daysBack(5)}`); await b.key("Escape");
      await b.click("#h-cash"); has(await b.text(".hpay"), "Cash price about $570 for 3 nights", "2.9¢ a point, against your 1.5¢", "Points are the better deal here");
      has(await b.text("#hcal"), "Show check-in days (1 search)"); has(await b.text("#hbook"), "Where to book (1 search)");
      await b.click("#h-rooms"); has(await b.text(".hpay"), "This search listed no suite on points", "Show room names");
      eq(seats.log.length, before, "opening a hotel searched something");
    });
    await step("check-in days are green, grey or amber, add up to a stay, and give the booking link", async () => {
      const calls = [asked(), nightly()];
      await b.click("#hcal"); await see(".hcal .days"); eq(nightly(), calls[1] + 1);
      const q = seats.log.findLast((x) => x.path === "/rooms/availability").query; eq([q.hotel_id, q.nights, q.start_date, q.end_date], ["h1", "3", day(23), day(50)], "the calendar must ask for the length of stay that was searched");
      const colour = { 5000: "a", 6500: "b", 9000: "c" }, window_ = Array.from({ length: 28 }, (_, i) => day(23 + i));
      eq(await b.run(() => [...document.querySelectorAll(".hcal .day[id]")].map((e) => e.id.slice(2) + " " + [...e.classList].at(-1))), window_.filter((d) => nightCost(d)).map((d) => d + " " + colour[nightCost(d)]), "the colours don't follow the prices");
      eq(await b.run(() => document.querySelectorAll(".hcal .day:disabled").length), window_.filter((d) => !nightCost(d)).length);
      has(await b.text(".hcal"), "Green cheap, grey usual, amber high", "for this hotel", new Date(day(23) + "T12:00:00").toLocaleDateString("en-US", { month: "long", year: "numeric" }));
      assert.ok(await b.has(".hcal .bar3") || !nightCost(day(30)), "no price bar");
      const sum = (from) => nightCost(day(from)) ? `${(nightCost(day(from)) * 3).toLocaleString("en-US")} points for 3 nights` : "No 3-night stay is listed";
      has(await b.text("#hsum"), sum(30));
      /* the list of nights has no booking link, as the real one: it comes with one night's answer, for one search, and a link that isn't https gets none (the pretend server sends http for days ending in 1) */
      has(await b.text("#hbook"), "Get the booking link (1 search)");
      const days = window_.filter((d) => nightCost(d) && d !== day(30)), good = days.find((d) => !d.endsWith("1")), bad = days.find((d) => d.endsWith("1")), rooms0 = roomly();
      await b.click("#n-" + bad); has(await b.text("#hbook"), "Get the booking link (1 search)"); eq(roomly(), rooms0, "pressing a day searched");
      await b.click("#hbook"); await see("#hbooksaid", "No booking link came for this day"); eq(roomly(), rooms0 + 1); assert.ok(!(await b.has("a#hbook")), "a booking link that isn't https was offered");
      await b.click("#n-" + good); await b.click("#hbook"); await see("a#hbook"); eq(roomly(), rooms0 + 2);
      /* the price panel follows the day picked (the owner, Dec 8: pressing 8k left 45,000 up top while the line below said 24,000): points for all the nights, the nights' average, and no deal badge, which was for the searched day */
      const nightly3 = nightCost(good);
      has(await b.text(".hpay .big"), (nightly3 * 3).toLocaleString("en-US") + " total points"); has(await b.text(".hpay"), "3 nights from " + shortDate(good), nightly3.toLocaleString("en-US") + " a night");
      assert.ok(!(await b.has(".hpay .lvl")), "the deal level of the searched day was shown for another day");
      eq(await b.run(() => { const a = document.getElementById("hbook"); return [a.href, a.rel]; }), ["https://www.example.com/hotel/h1?in=" + good, "noopener noreferrer"]);
      has(await b.text("#hbooksaid"), "Opens Book on the pretend site", "Check the dates"); has(await b.text("#hsum"), sum(Math.round((Date.parse(good) - Date.parse(day(0))) / 864e5)));
      eq([asked(), nightly()], [calls[0], calls[1] + 1], "a calendar or link press searched hotels again");
      await look("Hotel, opened");
      await b.click("#huse"); await see("#hname", "Grand Hyatt"); await see(".hpay", "3 nights from " + shortDate(good)); eq(asked(), calls[0] + 1); eq(seats.log.findLast((x) => x.path === "/rooms/search").query.start_date, good);
    });
    await step("room types are named only when asked for, and the hotel can be saved, tracked and hearted", async () => {
      const before = roomly();
      /* the booking-link press already fetched the room names, from the same answer: no second search */
      await b.click("#h-rooms"); await see(".roomz li"); eq(roomly(), before, "the room names searched again");
      const l = await b.texts(".roomz li"); eq(l.length, 3); has(l[0], "1 King Bed", "Standard", "6,500", "a night"); has(l[1], "<b>Odd</b> Room", "Accessible"); has(l[2], "Junior Suite", "Suite"); has(await b.text(".hpay"), "Not confirmed");
      eq(await b.run(() => document.querySelectorAll(".roomz b b").length), 0, "a room name was run as page code"); eq(await b.run(() => document.querySelectorAll(".hthumbs img").length), 1, "only https room pictures");
      await wide("an opened hotel"); await look("Hotel, rooms");
      await b.click("#hsave"); has(await b.text("#hsave"), "Saved"); await b.click("#htrack"); has(await b.text("#htrack"), "Tracking"); await b.click("#hlike");
      const d = await data(); eq(d.stays.map((x) => [x.id, x.saved, x.track, x.pts, x.nights]), [["h1", true, true, 20000, 3]]); eq(d.set.hlikes, ["h1"]);
      await b.click("#hback"); await see("ul.hotels li"); has(await li("Grand Hyatt"), "♥"); eq((await names()).slice(0, 2), ["Grand", "Super"], "a stay you like isn't listed first");
      await b.click("#hs-h5"); await see("#hname", "Super 8"); await b.run(() => history.back()); await see("ul.hotels li"); assert.ok(!(await b.has("#hname")), "the browser's Back didn't close the hotel");
    });
    await step("a saved stay is on Tracked, its price checked only when pressed, and can be removed and put back", async () => {
      const key = "h1_" + (await data()).stays[0].date + "_3", from = (await data()).stays[0].date, calls = nightly();
      await b.goto(app.url + "/#tracked"); await see(".saved", "Hotel stays"); has(await b.text("#view"), "Grand Hyatt San Francisco", "Tracked", "Not live", "20,000 points"); eq(nightly(), calls, "a price was checked without a press");
      await b.click("#hc-" + key); await see(".hnow");
      const total = nightCost(from) * 3;
      has(await b.text(".hnow"), total ? `${total.toLocaleString("en-US")} points` : "No award price listed for this stay", "checked");
      if (total) has(await b.text(".hnow"), total === 20000 ? "the same" : total < 20000 ? "less" : "more");
      await look("Tracked hotel stay");
      await b.click("#hr-" + key); await toast("Removed the hotel stay"); has(await b.text("#view"), "None yet"); await b.click("#toast button"); await see(".saved", "Grand Hyatt");
      await b.click("#ho-" + key); await see("#view", "7 stays"); eq(seats.log.findLast((x) => x.path === "/rooms/search").query.start_date, from);
      await saved({ stays: [] });
    });
    await step("each stay says how to pay with your banks, and an opened one says why not", async () => {
      await saved(mine); await open();
      for (const [name, says] of [["Grand Hyatt", "Bilt: send 20,000"], ["Hampton Inn", "Amex: send 30,000"], ["Hilton San Francisco", "18,000 Amex points short"], ["Super 8", "Chase: send 15,000"], ["Courtyard", "Chase: send 75,000"], ["Mystery Lodge", "Chase: send 40,000"]]) has(await li(name), says);
      has(await li("Park Hyatt"), "points short");
      await b.click("#hs-h3"); has(await b.text(".hpay"), "You’re 18,000 Amex points short."); await b.click("#h-pay"); has(await b.text(".hpay"), "Send 68,000", "18,000 short", "Send 135,000", "115,000 short", "2,000 hotel points per 1,000 sent");
      /* old rates say so without unfolding anything */
      await b.run(() => sessionStorage.setItem("testFactsAge", "45")); await open(); await b.click("#hs-h1");
      has(await b.text(".hpay"), "May be out of date: transfer rates to hotels (45 days old). Check with your bank before sending points.", "Other ways to pay (rates may be old)"); await b.run(() => sessionStorage.removeItem("testFactsAge"));
      /* nothing saved yet: every route, and nothing about what you have */
      await saved({ points: {}, cards: [] }); await open(); await b.click("#hs-h1"); has(await b.text(".hpay"), "Add your cards on My points"); await b.click("#h-pay");
      const none = await b.text(".hpay"); has(none, "Chase", "Bilt", "Send 20,000"); hasNot(none, "You have"); hasNot(none, "points short");
      /* points but no card that can send them */
      await saved({ points: { chase: 50000 }, cards: ["cfu"] }); await open(); await b.click("#hs-h5"); has(await b.text(".hpay"), "Add your cards on My points"); await b.click("#h-pay"); has(await b.text(".hpay"), "Needs a Sapphire or Ink Business Preferred card");
      /* the points of a bank that has no route to this hotel program */
      await saved({ points: { amex: 50000 }, cards: ["ago"] }); await open(); await b.click("#hs-h1"); has(await b.text(".hpay"), "none of your banks can send there"); await b.click("#h-pay"); has(await b.text(".hpay"), "Can’t pay this stay: Amex");
      await saved(mine);
    });
    await step("a hotel transfer bonus is counted in a stay's how to pay, with its last day", async () => {
      const until = "2099-12-31";
      await saved({ points: { chase: 100000, amex: 60000 }, cards: ["csp", "ago"] });
      await b.run((x) => sessionStorage.setItem("testHotelBonus", x), JSON.stringify([{ bank: "amex", prog: "marriott", extra: 0.35, until }]));
      await open(); has(await li("Courtyard"), "Amex: send 56,000"); await b.click("#hs-h6"); await b.click("#h-pay");
      has(await b.text(".hpay"), "1,350 hotel points per 1,000 sent", "counts 35% extra, until " + shortDate(until), "Send 56,000", "You have 60,000", "Chase", "1,000 hotel points per 1,000 sent", "Send 75,000");
      await b.click("#hback"); await b.click("#hs-h1"); await b.click("#h-pay"); hasNot(await b.text(".hpay"), "35% extra");
      await b.run(() => sessionStorage.removeItem("testHotelBonus")); await b.reload(); await saved(mine);
    });
    await step("check-in and check-out set the exact stay, a later check-in is optional, and “Show more” adds the next stays", async () => {
      const extra = Array.from({ length: 33 }, (_, i) => { const x = structuredClone(seats.hotels[0]); Object.assign(x.hotel, { id: "x" + i, name: "Extra Stay " + i }); Object.assign(x, { lowest_award_standard: 30000 + i * 100, lowest_cash_standard: 90000, cpp: 1.5 }); return x; });
      seats.hotels.push(...extra);
      const date = (id, v) => b.run((i, x) => { const e = document.getElementById(i); e.value = x; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, id, v);
      const val = (id) => b.run((i) => document.getElementById(i).value, id), last = () => seats.log.findLast((x) => x.path === "/rooms/search").query;
      try {
        await b.goto(app.url + "/#hotels"); await b.reload(); await see("h1", "Hotels"); await stayAt("Oakland");
        await date("hdate", day(50)); eq(await val("hout"), day(53), "check out didn't move with check in");
        const calls = asked();
        await date("hout", day(56)); await b.click("#hgo"); has(await b.text("#view"), "up to 5 nights"); await date("hout", day(50)); await b.click("#hgo"); has(await b.text("#view"), "Check out must be after check in"); eq(asked(), calls, "impossible dates were searched");
        await date("hout", day(52)); await b.click("#hgo"); await see("ul.hotels li"); eq([last().location, last().nights, last().start_date, last().end_date], ["Oakland", "2", day(50), day(50)]);
        await date("hdate", day(60)); eq(await val("hout"), day(62), "the number of nights wasn't kept");
        await b.choose("#hwin", "14"); await b.click("#hgo"); await see("ul.hotels li"); eq([last().start_date, last().end_date, last().nights], [day(60), day(74), "2"], "a later check in wasn't asked for");
        eq(await rows(), 30); has(await b.text("#hmore"), "Show 10 more"); await b.click("#hmore"); eq(await rows(), 40); assert.ok(!(await b.has("#hmore")), "Show more is still there with nothing left");
      } finally { seats.hotels.splice(7, extra.length); }
    });
    await step("Trip ideas pair a saved flight price with a stay, only when asked, and show one total beside the city's photo", async () => {
      await b.goto(app.url + "/#"); await see("h1", "Cheap flights"); if (await b.has("#getd")) { await b.click("#getd"); await see(".tile strong"); }
      const before = asked(); await b.click("#nav a", "Hotels"); await b.reload(); await see(".idea"); eq(asked(), before, "a stay was searched without a press");
      has(await b.text(".ideas"), "Trip ideas");
      eq(await b.run(() => !!(document.querySelector(".hform").compareDocumentPosition(document.querySelector(".ideas")) & Node.DOCUMENT_POSITION_FOLLOWING)), true, "trip ideas come before the hotel search");
      await b.until("the city photo", () => !!document.querySelector(".idea .cpic img"));
      for (const size of ["phone", "computer"]) { await b.view(size); await b.settle(); await photoMeets(".idea .cpic", ".idea"); }
      const city = await b.run(() => document.querySelector(".idea .cpic").dataset.city), [img, by, license] = CITY_PHOTOS[city];
      eq(await b.run(() => { const i = document.querySelector(".idea .cpic img"); return [i.getAttribute("src"), i.referrerPolicy, i.title]; }), [img, "no-referrer", `Photo: ${by}, ${license}, Wikimedia Commons`]);
      await b.click("#credits"); await see("#credlist", `${city}: ${by}, ${license}`); eq(await b.run(() => document.querySelector("#credlist a").rel), "noopener noreferrer");
      await b.click("#about-ideas"); has(await b.text(".pop"), "twice the one-way price", "deal level is for the stay"); await b.key("Escape"); eq(await b.run(() => document.querySelectorAll(".idea .total").length), 0);
      await b.click("#idea-0"); await see(".idea .total"); eq(asked(), before + 1);
      const t = await b.text(".idea"); has(t, "Grand Hyatt San Francisco", "Excellent", "points in total", "hotel points", "round trip");
      eq(await b.run(() => document.getElementById("irv-0").href.startsWith("https://www.google.com/maps/search/")), true); await look("Trip ideas");
    });
    await step("a trip idea says how to pay for its stay, and a typed flight cash price gives the whole trip a deal level", async () => {
      await b.click("#ipay-0"); has(await b.text(".idea"), "How to pay: Bilt, send 20,000", "1,000 hotel points per 1,000 sent", "Not confirmed");
      has(await b.text(".idea"), "Type what the flights cost in cash"); assert.ok(!(await b.has(".idea .worth")), "a whole-trip level showed before a price was typed");
      await b.type("#icash-0", "$800"); await see(".idea .worth", "Whole trip");
      const t = await b.text(".idea"), m = t.match(/([\d,]+) [^\d]+? miles \(flights\) \+ ([\d,]+) hotel points(?:, taxes not confirmed| \+ about \$([\d,]+) taxes)/), n = (x) => +(x || "0").replace(/,/g, "");
      assert.ok(m, "couldn't read the idea's numbers: " + t);
      /* worked out a second way: $800 a person for the flights + $570 for the stay, less the taxes shown, over every point */
      const cpp = Math.max(0, ((800 + 570 - n(m[3])) / (n(m[1]) + n(m[2]))) * 100), edges = [0.65, 0.9, 1.2, 1.5].filter((e) => cpp / 1.5 >= e).length;
      has(await b.text(".idea .worth"), `Whole trip: ${cpp.toFixed(1)}¢ a point, against your 1.5¢`, ["Poor", "Fair", "Good", "Great", "Excellent"][edges]);
      eq(Object.values((await data()).set.icash), [800]); await look("Trip idea, whole trip");
      await b.type("#icash-0", ""); has(await b.text(".idea"), "Type what the flights cost in cash"); eq((await data()).set.icash, {});
    });
  });
  await part("Anywhere", async () => {
    const asked = () => seats.log.filter((x) => x.path === "/destinations").length;
    await step("Anywhere lists every nonstop place from home on a press, costs one search and opens a place", async () => {
      await b.goto(app.url + "/#"); await see("h1", "Cheap flights"); has(await b.text(".head.cheap"), "Nonstop anywhere");
      await b.click("#anyw"); await see("h1", "Anywhere from"); const before = asked(); eq(await b.run(() => document.querySelectorAll(".anyl li").length), 0, "places were asked for without a press");
      /* before a search: the cabins as one control, and one box that says what the one button does */
      has(await b.text(".empty"), "Nothing looked up yet", "Show places (1 search)"); eq(await b.run(() => [!!document.querySelector(".seg #an-economy"), !!document.querySelector(".empty #ango")]), [true, true]);
      /* one search, or none when an earlier part (comparing places) already asked for the same list within half an hour */
      const warm = seats.log.some((x) => x.path === "/destinations" && x.query.origin_airport === "LAX");
      await b.click("#ango"); await see(".anyl li"); eq(asked(), before + (warm ? 0 : 1), warm ? "a list asked for minutes ago cost another search" : "the press didn't cost one search");
      const t = await b.texts(".anyl li"); eq(t.length, 2); has(t[0], "40,000"); has(t[1], "55,000"); has(await b.text("#view"), "cheapest first", "Nothing here is confirmed");
      eq(await b.run(() => document.querySelectorAll(".anyl li .flag").length), 2);
      eq(await b.run(() => [!!document.querySelector(".tools #ango"), !!document.querySelector("#view .empty")]), [true, false], "after a search the button sits beside the cabins");
      await look("Anywhere"); await b.click("#an-business"); has(await b.text("#view"), "No nonstop places found"); await b.click("#an-economy"); await see(".anyl li");
      await b.click("#ango"); await see(".anyl li"); eq(asked(), before + (warm ? 0 : 1), "asking again within half an hour cost another search");
      await b.click("#any-0"); await see("h1", "Los Angeles", "Doha");
      await b.view("phone"); await b.settle(); await b.goto(app.url + "/#anywhere"); await see("h1", "Anywhere from"); eq(await b.run(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "sideways scroll on a phone"); await look("Anywhere, phone"); await b.view("computer");
    });
    await step("a long list shows 40 places and “Show more” adds the rest, and an area button keeps only its places", async () => {
      REACH["from=SFO"] = [...Array.from({ length: 45 }, (_, i) => ({ airport: "Z" + String.fromCharCode(65 + (i >> 4)) + String.fromCharCode(65 + (i & 15)), economy: 60000 + i * 100 })), { airport: "DOH", economy: 41000 }, { airport: "ADD", economy: 52000 }];
      try {
        await saved({ home: ["SFO"] }); await b.goto(app.url + "/#anywhere"); await see("h1", "Anywhere from"); await b.click("#ango"); await see(".anyl li");
        const rows = () => b.run(() => document.querySelectorAll(".anyl li").length);
        eq(await rows(), 40); has(await b.text("#anmore"), "Show 7 more"); await b.click("#anmore"); eq(await rows(), 47); assert.ok(!(await b.has("#anmore")), "Show more is still there with nothing left");
        const [me, af] = await b.run(async () => { const { D } = await import("./lib.js"); return [D.BY.DOH.area, D.BY.ADD.area]; });
        assert.notEqual(me, af, "the test places should be in two areas");
        await b.click("#ar-" + me); eq(await rows(), 1); has(await b.text(".anyl"), "Doha"); await b.click("#ar-" + af); eq(await rows(), 1); has(await b.text(".anyl"), "Addis"); await b.click("#ar-any"); eq(await rows(), 40);
        await look("Anywhere, long list");
        const first = async () => (await b.run(() => [...document.querySelectorAll(".anyl li b:first-child")].filter((x) => !x.closest(".pts")).map((x) => x.textContent)));
        has((await first())[0], "Doha"); await b.choose("#asort", "name"); const byName = await first(); eq(byName, [...byName].sort((x, y) => x.localeCompare(y)), "not in name order"); has(await b.text("#view"), "by name"); await look("Anywhere, by name");
        await b.choose("#asort", "pts"); has((await first())[0], "Doha"); has(await b.text("#view"), "cheapest first");
      } finally { delete REACH["from=SFO"]; await saved({ home: ["LAX"] }); }
    });
  });
  await part("Saved flights", async () => {
    /* records whether the burst of colour showed up at all: the press waits for movement to end, so it is gone by the time the press returns */
    const watch = () => b.run(() => { window.partied = false; new MutationObserver((l) => { if (l.some((x) => [...x.addedNodes].some((e) => e.classList?.contains("party")))) window.partied = true; }).observe(document.body, { childList: true }); });
    const open10 = async () => { await see(".best button"); await b.click("#b-" + day(10)); await see("ul.fl .fr", "12,000"); if (!(await b.has("#savef")) && !(await b.has(".det"))) await b.click("ul.fl .fr", "12,000"); await see(".det"); };
    await step("a flight row says when only 1 or 2 seats are left, and nothing when more or unknown", async () => {
      await search("lhr", { days: [7, 40] }); await see("ul.fl .fr");
      hasNot((await flights()).join(" "), "seat left"); hasNot((await flights()).join(" "), "seats left");
      await b.click("#b-" + day(12)); await see("ul.fl .fr", "30,000"); has((await flights())[0], "1 seat left");
      eq(await calDay(20), "35k"); await b.click("#d-" + day(20)); await see("ul.fl .fr", "35,000"); has((await flights())[0], "2 seats left"); await look("A flight with 2 seats left");
    });
    await step("an opened flight links to Google Flights to look up its cash price, in a new tab", async () => {
      await open10();
      const want = "https://www.google.com/travel/flights?q=" + encodeURIComponent(`Flights from LAX to LHR on ${day(10)} one way economy 1 adult`);
      eq(await b.run(() => { const a = document.getElementById("gf"); return [a.href, a.target, a.rel, a.textContent]; }), [want, "_blank", "noopener noreferrer", "Look up cash price"]);
      await unfold(); has(await b.text(".det"), "Look up cash price on Google Flights. Opens another website in a new tab.");
    });
    await step("saving a flight keeps it on the Tracked page as seen, with a burst of colour that goes by itself", async () => {
      await saved({ saved: [] }); await showAgain(); await open10(); await watch(); const asked = seats.log.length;
      await b.click("#savef"); await toast("Flight saved"); eq(await b.run(() => window.partied), true, "no burst of colour"); eq(await b.has(".party"), false, "the burst of colour stayed on screen");
      has(await b.text(".det"), "Saved. See saved flights"); eq(seats.log.length, asked, "saving used a search");
      const d = (await data()).saved; eq([d.length, d[0].o, d[0].d, d[0].date, d[0].pid, d[0].miles, d[0].taxes, d[0].n], [1, "LAX", "LHR", day(10), "virgin", 12000, 159, 1]);
      await b.goto(app.url + "/#tracked"); await see(".svf"); const t = await b.text(".svf");
      has(t, "Los Angeles (LAX) to London Heathrow (LHR)", medDate(day(10)), "10:05 PM to 4:30 PM", "Virgin Atlantic", "12,000 Virgin Atlantic miles per person", "+ $159", "Not live", "As seen when you saved it", "Not confirmed");
      await look("Saved flights");
      const id = d[0].id; await b.click("#svr-" + id); await toast("Removed the saved flight"); has(await b.text(".saved"), "None yet");
      await b.click("#toast [data-do=undo]"); await see(".svf"); eq((await data()).saved.length, 1);
      await b.click("#svo-" + id); await see("h1", "London"); await see("ul.fl .fr", "12,000"); eq(await b.run(() => document.querySelector(".best button[aria-pressed=true]")?.id), "b-" + day(10));
    });
    await step("at most 30 flights are kept, newest first", async () => {
      const many = Array.from({ length: 30 }, (_, i) => ({ id: "x" + i, k: "k" + i, o: "LAX", d: "JFK", date: day(40), cab: "economy", n: 1, pid: "united", miles: 7500 + i, taxes: 5.6, at: Date.now() - i * 6e4 }));
      await saved({ saved: many }); await showAgain(); await open10(); await b.click("#savef"); await toast("Flight saved");
      const d = (await data()).saved; eq([d.length, d[0].miles, d.some((x) => x.id === "x29")], [30, 12000, false]);
      await saved({ saved: [] });
    });
    await step("with reduced motion there is no burst of colour and movement is cut short; with motion allowed, pages ease in", async () => {
      await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
      await b.reload(); await showAgain(); await open10(); await watch();
      await b.click("#savef"); await toast("Flight saved"); eq(await b.run(() => window.partied), false, "a burst of colour with reduced motion");
      /* go to another page and look at once, before the movement could have ended */
      const turn = (to) => b.run(async (h) => { await new Promise((ok) => { addEventListener("hashchange", () => setTimeout(ok, 0), { once: true }); location.hash = h; }); const v = document.getElementById("view"); return [v.classList.contains("turn"), parseFloat(getComputedStyle(v).animationDuration), document.getAnimations().some((a) => a.animationName === "turn" && a.playState === "running")]; }, to);
      const calm = await turn("#tracked"); eq([calm[0], calm[1] < 0.01], [true, true], "the page still moves with reduced motion");
      await b.view(); await b.goto(app.url + "/#points"); await see("h1", "My points");
      const moving = await turn("#tracked"); eq([moving[0], moving[1] >= 0.2, moving[2]], [true, true, true], "pages don’t ease in with motion allowed");
      await saved({ saved: [] });
    });
  });
  await part("Two wallets", async () => {
    await step("for 2 travelers, an opened flight says whose points to send: yours, theirs, or one seat each", async () => {
      const keep = await data(), w2 = (on, chase) => ({ on, name: "Sam", cards: ["cip"], points: { chase }, miles: {} });
      try {
        await saved({ points: { chase: 12000 }, cards: ["csp"], miles: {}, w2: w2(true, 12000) });
        await search("lhr", { n: 2, days: [8, 30] }); await see("ul.fl .fr"); await b.click("#b-" + day(10)); await b.click("ul.fl .fr", "12,000");
        has(await b.text(".det .duo"), "With Sam’s points too: one seat each, booked separately.", "You: Send 12,000 Chase points to Virgin Atlantic and pay $159.", "Sam: Send 12,000 Chase points to Virgin Atlantic and pay $159.", "can’t come back");
        has(await b.text(".det .do"), "short"); await look("Two wallets, one seat each");
        const again = async (mine, theirs) => { await saved({ points: { chase: mine }, w2: w2(true, theirs) }); await showAgain(); await see(".best button"); await b.click("#b-" + day(10)); await see("ul.fl .fr", "12,000"); if (!(await b.has(".det"))) await b.click("ul.fl .fr", "12,000"); return b.text(".det"); };
        has(await again(30000, 12000), "With Sam’s points too: you pay both seats.", "You: Send 24,000 Chase points to Virgin Atlantic and pay $318 for 2 travelers.");
        has(await again(0, 30000), "With Sam’s points too: Sam pays both seats.", "Sam: Send 24,000 Chase points to Virgin Atlantic and pay $318 for 2 travelers.");
        has(await again(5000, 5000), "With Sam’s points too: still not enough for 2 seats.");
        await saved({ points: { chase: 30000 }, w2: w2(false, 12000) }); await showAgain(); await see(".best button"); await b.click("#b-" + day(10)); await see("ul.fl .fr", "12,000"); if (!(await b.has(".det"))) await b.click("ul.fl .fr", "12,000");
        eq(await b.has(".det .duo"), false, "the second wallet shows while switched off");
      } finally { await saved({ points: keep.points, cards: keep.cards, miles: keep.miles, w2: { ...keep.w2, on: false } }); }
    });
  });
  await part("Card deals", async () => {
    await step("Card deals lists sign-up and transfer bonuses from their sources, soonest ending first, marks your cards, and links nowhere", async () => {
      const deals = [
        { c: "csp", o: "75,000 points", s: "$5,000 in the first 3 months", fee: "$95", src: "Chase", on: day(-2), end: day(20) },
        { c: "apl", o: "As high as 175,000 points", s: "$12,000 in the first 6 months", fee: "$895", src: "The Points Guy and AwardWallet", on: day(-2), n: "The offer varies by person." },
        { c: "cip", o: "100,000 points", s: "$8,000 in the first 3 months", fee: "$95", src: "Chase", on: day(-2), end: day(5), one: 1 },
        { c: "ovx", o: "An old offer", s: "$1 in a day", fee: "$395", src: "Somewhere", on: day(-30), end: day(-3) },
        { c: "agr", shut: 1, src: "Frequent Miler", on: day(-2) },
        { bank: "amex", to: "Marriott Bonvoy", x: 0.35, from: day(-10), end: day(10), src: "Frequent Miler", on: day(-2) },
        { bank: "chase", to: "United MileagePlus", pid: "united", x: 0.25, from: day(15), end: day(40), src: "The Points Guy", on: day(-2) },
        { bank: "cap1", to: "Ended Club", x: 0.2, from: day(-30), end: day(-1), src: "Frequent Miler", on: day(-2) }];
      await saved({ cards: ["ago", "csp", "ovx", "tse"] });
      await b.run((l, x) => { sessionStorage.setItem("testDeals", JSON.stringify(l)); sessionStorage.setItem("testBonus", JSON.stringify(x)); }, deals, [{ bank: "amex", pid: "avios", extra: 0.3, until: day(12) }]);
      await b.goto(app.url + "/#points"); await b.reload(); await see("h1", "My points"); const asked = seats.log.length;
      await b.click("#tocards"); await see("h1", "Card deals"); eq(await b.run(() => location.hash), "#cards");
      /* each deal has its bank’s colour, and one ending within two weeks says so in amber */
      eq(await b.run(() => [...document.querySelectorAll("li.deal h3")].every((h) => h.querySelector(".bdot"))), true);
      eq(await b.run((l) => l.map((w) => !![...document.querySelectorAll("li.deal")].find((x) => x.textContent.includes(w)).querySelector(".till")), ["100,000 points", "75,000 points", "Marriott Bonvoy", "United MileagePlus"]), [true, false, true, false]);
      eq(await b.texts("#view h2.sub"), ["Transfer bonuses now", "Upcoming", "Sign-up bonuses"]);
      eq(await b.texts(".deal h3"), ["Amex to Marriott Bonvoy", "Amex to British Airways", "Chase to United MileagePlus", "Chase Ink Business Preferred", "Chase Sapphire Preferred", "Amex Platinum"], "soonest ending first, ended ones gone");
      const li = async (h) => (await b.texts(".deal")).find((t) => t.startsWith(h));
      has(await li("Amex to Marriott"), "35% extra", "Ends " + shortDate(day(10)), "How to pay doesn’t count this one.", `Seen on Frequent Miler on ${shortDate(day(-2))}. Not confirmed: the bank’s own page is the only truth.`);
      has(await li("Amex to British"), "30% extra", "How to pay counts it.", "Seen on " + (await b.run(() => PointsHoggerData.FACTS.bonus.src)) + " on " + daysBack(5));
      has(await li("Chase to United"), "Starts " + shortDate(day(15)), "25% extra");
      has(await li("Chase Ink"), "100,000 points", "Needs: $8,000 in the first 3 months.", "Annual fee $95. Ends " + shortDate(day(5)), "Only one site had it.", "Its points can go to airlines"); hasNot(await li("Chase Ink"), "You have this card");
      has(await li("Chase Sapphire Preferred"), "You have this card"); has(await li("Amex Platinum"), "The offer varies by person.");
      has(await b.text("#view"), "Not open to new applicants, as sources say: Amex Green (Frequent Miler", "Card and transfer deals checked " + daysBack(5), "not advice"); hasNot(await b.text("#view"), "old offer"); hasNot(await b.text("#view"), "Ended Club");
      const words = (await b.text("#view")).replace(/Not confirmed/g, ""); assert.ok(!/confirmed|guarantee|you should/i.test(words), "outside facts called confirmed, or advice given");
      eq(await b.run(() => [...document.querySelectorAll("#view a")].map((a) => a.getAttribute("href"))), ["#points"], "the page links somewhere");
      await b.click("#cd-amex"); has(await b.text("#view"), "1 offer from Amex"); eq((await b.texts(".deal h3")).slice(3), ["Amex Platinum"]);
      await b.click("#cd-chase"); has(await b.text("#view"), "2 offers from Chase"); await b.click("#cd-all"); has(await b.text("#view"), "3 offers");
      const cards = async () => (await b.texts(".deal h3")).slice(3);
      await b.choose("#csort", "name"); eq(await cards(), ["Amex Platinum", "Chase Ink Business Preferred", "Chase Sapphire Preferred"]); has(await b.text("#view"), "by name");
      await b.choose("#csort", "fee"); eq(await cards(), ["Chase Ink Business Preferred", "Chase Sapphire Preferred", "Amex Platinum"]); has(await b.text("#view"), "lowest annual fee first");
      await b.choose("#csort", "soon"); has(await b.text("#view"), "ending soonest first");
      await b.click("#cview-list"); eq(await b.run(() => [document.querySelectorAll(".slim summary").length, document.querySelectorAll(".slim details[open]").length]), [6, 0]);
      has(await b.text("#dl-csp"), "Chase Sapphire Preferred", "75,000 points"); await look("Card deals, list");
      await b.click("#dl-csp"); has(await b.text(".slim details[open]"), "Needs: $5,000", "Not confirmed"); await b.click("#cview-cards"); assert.ok(!(await b.has(".slim")));
      await look("Card deals"); eq(seats.log.length, asked, "the page used a search");
      await b.view("phone"); await b.settle(); eq(await b.run(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "sideways scroll on a phone"); await b.view("computer");
    });
    await step("the real list of deals shows, with nothing undefined and no links", async () => {
      await b.run(() => { sessionStorage.removeItem("testDeals"); sessionStorage.removeItem("testBonus"); }); await b.goto(app.url + "/#cards"); await b.reload(); await see("h1", "Card deals");
      has(await b.text("#view"), "Sign-up bonuses", "Not confirmed"); hasNot(await b.text("#view"), "undefined"); hasNot(await b.text("#view"), "NaN");
      eq(await b.run(() => document.querySelectorAll('#view a[href^="http"]').length), 0); await look("Card deals, today's list", [["phone", "light"], ["phone", "dark"]]);
    });
    await step("a hotel bonus in How to pay is marked as counted on the Cards page", async () => {
      const t = async () => (await b.texts(".deal")).find((x) => x.startsWith("Amex to Marriott"));
      has(await t(), "How to pay doesn’t count this one.");
      await b.run((x) => sessionStorage.setItem("testHotelBonus", x), JSON.stringify([{ bank: "amex", prog: "marriott", extra: 0.35, until: "2099-12-31" }])); await b.reload(); await see("h1", "Card deals");
      has(await t(), "35% extra", "How to pay counts it.");
      await b.run(() => sessionStorage.removeItem("testHotelBonus"));
    });
  });
  await part("Settings", async () => {
    await step("the top bar fits small phones, tablets and half-width windows", async () => {
      const cut = [];
      for (const width of [320, 360, 570, 660, 761, 820, 860, 900, 940]) {
        await b.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width <= 760 }); await sleep(250);
        /* with the widest number of searches left */
        const spare = await b.run(() => { const n = document.querySelector("#calls b"); n.textContent = "1,000"; return document.documentElement.clientWidth - document.querySelector("#tools a.icon").getBoundingClientRect().right; });
        if (spare < 4) cut.push(`${width} wide: ${Math.round(spare)}px to spare`);
      }
      await b.view("computer", "light");
      eq(cut, [], "the Settings button is pushed to the edge of the screen or past it");
    });
    await step("colours, light and dark", async () => {
      await b.goto(app.url + "/#settings"); await look("Settings");
      await b.click("summary", "Change password"); await look("Settings, forms open"); await b.reload();
      await b.click("#sw-purple"); await b.click("#mode-dark"); eq(await b.run(() => [document.documentElement.dataset.color, document.documentElement.dataset.mode]), ["purple", "dark"]);
      await b.reload(); eq(await b.run(() => document.documentElement.dataset.color), "purple"); await b.click("#mode-auto"); await b.click("#sw-blue");
    });
    await step("the icon changes colour with the theme, in the top bar and the browser tab", async () => {
      await b.goto(app.url + "/#settings"); const worn = {};
      for (const c of ["green", "purple", "pink", "red", "orange", "yellow", "grey", "blue"]) {
        await b.click("#sw-" + c); const got = await icons(); eq(got.tab, got.bar, c + ": the browser tab doesn't match the top bar"); worn[c] = String(got.bar);
      }
      eq(new Set(Object.values(worn)).size, 8, "two colours give the same icon"); eq(worn.blue, String(BLUE));
      await b.click("#sw-pink"); await b.reload(); const got = await icons(); eq([String(got.bar), String(got.tab)], [worn.pink, worn.pink], "after reopening");
      await b.click("#sw-blue");
    });
    await step("tips, first steps and home place", async () => {
      await b.click("#tips"); assert.ok(!(await b.has(".q"))); await b.click("#tips"); assert.ok(await b.has(".q")); has(await b.text("#tips"), "Show tips and ? buttons");
      /* the welcome and every tip come back, on the home page */
      await b.click("#steps"); await see("h2", "What do you want to do?"); eq(await b.run(() => location.hash), ""); eq((await data()).set.seen, []);
      await b.click("#hidestart"); assert.ok(!(await b.has(".start"))); await see("h1", "Cheap flights");
      /* this tip needs points and prices on screen, so the step makes sure of both itself */
      await saved({ points: { chase: 100000 }, cards: ["csp"] }); await see("h1", "Cheap flights"); if (await b.has("#getd")) await b.click("#getd"); await see(".tile strong"); eq(await coaches(), ["co-mine"]);
      /* the switch hides the tips along with the ? buttons */
      await b.goto(app.url + "/#settings"); await b.click("#tips"); await b.goto(app.url + "/#"); await see("h1", "Cheap flights"); eq([await coaches(), await b.has(".q")], [[], false]);
      await b.goto(app.url + "/#settings"); await b.click("#tips"); await b.goto(app.url + "/#"); await see("h1", "Cheap flights"); eq(await coaches(), ["co-mine"]); await b.click("#co-mine button"); eq(await coaches(), []);
      await b.goto(app.url + "/#settings"); await b.click("#near"); await b.click("#fixed"); assert.ok(await b.has("#pk")); await b.key("Escape"); await pickPlace("#fixed", "lax");
      eq(await b.run(() => !!document.querySelector(".seg #near") && !!document.querySelector(".seg #fixed")), true, "the two choices aren’t one control");
    });
    await step("Settings says how old each set of facts is, and marks the old ones", async () => {
      await b.goto(app.url + "/#settings"); await see("h1", "Settings"); const on = daysBack(5), rows = () => b.texts(".facts li");
      let l = await rows(); eq(l.length, 5); has(l.join("\n"), "Transfer rates to airlines", "Limited-time transfer bonuses", "How long transfers take", "Transfer rates to hotels", "Card and transfer deals");
      assert.ok(l.every((t) => t.includes("5 days old") && t.includes(`Checked ${on}, from `) && !t.includes("May be out of date")), "each says its age: " + l.join(" | "));
      hasNot(await b.text("#view"), "Up to date"); /* a day-old check is an age, not a promise */
      has(l[0], "Counts as old after 30 days"); has(l[1], "Counts as old after 7 days"); has(l[2], "after 60 days"); has(await b.text("#view"), "Claude refreshes these");
      await b.run(() => sessionStorage.setItem("testFactsAge", "45")); await b.reload(); await see("h1", "Settings"); l = await rows();
      eq(l.map((t) => t.includes("May be out of date")), [true, true, false, true, true], "only the blocks past their days are marked: " + l.join(" | ")); has(l[4], "Counts as old after 14 days"); has(l[0], "45 days old", "Checked " + daysBack(45) + ", from "); await look("Settings, old facts");
      await b.run(() => sessionStorage.removeItem("testFactsAge")); await b.reload(); await see("h1", "Settings");
    });
    await step("what a point is worth to you changes “Worth about”, and stays between 0.5¢ and 5¢", async () => {
      const worth = async () => +(await b.text(".stats")).match(/\$([\d,]+) worth about/i)[1].replace(/,/g, "");
      await b.goto(app.url + "/#points"); await see("h1", "My points"); const at15 = await worth();
      await b.goto(app.url + "/#settings"); await see("h1", "Settings"); eq(await b.run(() => document.getElementById("cents").value), "1.5");
      await b.type("#cents", "2"); await toast("Point value saved: 2¢"); eq((await data()).set.cents, 2);
      await b.goto(app.url + "/#points"); await see("h1", "My points"); assert.ok(Math.abs((await worth()) - (at15 / 1.5) * 2) <= 1, "Worth about didn't follow the new value");
      await b.goto(app.url + "/#settings"); await see("h1", "Settings"); await b.type("#cents", "9"); await toast("Point value saved: 5¢"); eq(await b.run(() => document.getElementById("cents").value), "5");
      await b.click("#tip-worth"); has(await b.text(".pop"), "1.5¢ unless you change it in Settings"); await b.key("Escape"); await look("Settings, point value");
      await b.type("#cents", "1.5"); await toast("Point value saved: 1.5¢"); eq((await data()).set.cents, 1.5);
    });
    await step("nobody changes their own daily limit in Settings: the admin account says so, and points to People", async () => {
      await b.goto(app.url + "/#settings"); await see("h1", "Settings");
      assert.ok(!(await b.has("#maxcalls")), "Settings still lets you choose your own daily limit");
      has(await b.text(".head"), "the admin account"); has(await b.text("#view"), "Change anyone’s daily limit, yours too, on People.");
      await b.click("#calls"); has(await b.text(".pop"), "of 450", "of 1,000"); hasNot(await b.text(".pop"), "Change your limit"); await see(".pop a[href='#people']", "Change limits"); await look("Searches left"); await b.key("Escape");
      eq(await b.run(async () => (await fetch("/api/calls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ max: 900 }) })).status), 403);
    }, { allow: (p) => p.status === 403 });
  });

  /* the first account (tester) is the owner: only it can make one-time invite codes, and the server checks that again */
  await part("Invites", async () => {
    let code = '';
    const CODE = /^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){5}$/, iso = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    await step("the owner makes an invite code in Settings: shown once in a big box with Copy, and listed by name only", async () => {
      await b.goto(app.url + "/#settings"); await see("h2", "Invite someone"); await see(".inv", "None open.");
      await b.type("#invlabel", '<b>Mum</b> & "Dad"'); await b.click("#invgo"); await see("#invcode");
      code = await b.text("#invcode"); assert.match(code, CODE);
      has(await b.text(".inv"), "Shown once. Send it to them yourself. Works once, for 7 days.", '<b>Mum</b> & "Dad"', "Expires " + shortDate(iso(new Date(Date.now() + 7 * 864e5))));
      eq(await b.run(() => document.querySelectorAll(".inv b b, .inv img, .inv script").length), 0, "the name must show as plain text");
      eq(await b.run(() => document.getElementById("invlabel").value), "", "the box empties after making a code");
      await b.click("#invcopy"); await see("#invcopy", "cop");
      const listed = await b.run(async () => (await fetch("/api/invites")).text()); hasNot(listed, code); hasNot(listed, code.replace(/-/g, ""));
      await look("Settings, invite code");
      await b.view("phone", "light"); await sleep(200);
      eq(await b.run(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, "the phone scrolls sideways with a code showing");
      await b.view("computer", "light");
    });
    await step("Revoke asks once more, then the invite is gone, and the code never shows again after reopening", async () => {
      await b.type("#invlabel", "Second"); await b.click("#invgo"); await see(".invs", "Second");
      const id = await b.run(() => [...document.querySelectorAll(".invs li")].find((l) => l.innerText.includes("Second")).querySelector("button").id);
      await b.click("#" + id); await see("#" + id, "Yes, revoke"); has(await b.text(".invs"), "Second"); await look("Settings, revoke an invite", PHONE_ONLY);
      await b.click("#" + id); await toast("Invite revoked"); await sleep(300); hasNot(await b.text(".invs"), "Second"); has(await b.text(".invs"), "<b>Mum</b>");
      await b.reload(); await see(".invs", "Mum"); assert.ok(!(await b.has("#invcode")), "the code showed again after reopening"); hasNot(await b.text(".invs"), "Second");
    });
    await step("someone signs up with the code, skips the wait, sets up MFA, doesn't see the invite card, and the code then stops working", async () => {
      await b.click("#out"); await see("h1", "Sign in");
      await askToJoin("guest", pw, code.toLowerCase().replace(/-/g, " ")); await setUpMfa("guest");
      await b.goto(app.url + "/#settings"); await see("h1", "Settings"); assert.ok(!(await b.has(".inv")), "someone who isn't the owner sees the invite card");
      assert.ok(!(await b.has("#topeople")), "someone who isn't the owner sees the People card");
      eq(await b.run(async () => (await fetch("/api/invites")).status), 403);
      await b.click("#out"); await see("h1", "Sign in");
      await askToJoin("guest2", pw, code); await see("#lerr", "That invite code isn’t right."); eq(await b.run(() => document.querySelector("h1").textContent), "Ask to join", "a used code moved on");
      await b.goto(app.url); await see("h1", "Sign in"); await signInAs("tester", pw);
      await b.goto(app.url + "/#settings"); await see("h2", "Invite someone");
    }, { allow: (p) => p.status === 403 });
  });

  /* the owner decides who gets in: requests wait on People, approving shows a one-time code to pass on, and owner actions need a fresh MFA code */
  await part("People", async () => {
    const CODE = /^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){5}$/, no = (p) => p.status === 401 || p.status === 403 || p.status === 404;
    const idOf = (name) => b.run((n) => [...document.querySelectorAll(".invs li")].find((l) => l.querySelector("b")?.textContent === n)?.querySelector("button[data-id]")?.dataset.id, name);
    const unlock = async () => { if (await b.has("#pcode")) await b.type("#pcode", await mfaCode("tester")); };
    /* an Email them link, read the way a mail app reads it */
    const mailOf = (sel) => b.run((x) => { const a = document.querySelector(x); if (!a) return null; const u = new URL(a.href); return { to: u.pathname, keys: [...u.searchParams.keys()], subject: u.searchParams.get("subject"), body: u.searchParams.get("body") }; }, sel);
    /* from a stranger's own network (documentation addresses), so this computer's 3 requests a day are left for the other steps */
    const askFrom = (name, email) => fetch(app.url + "/api/signup", { method: "POST", headers: { "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.9" }, body: JSON.stringify({ invite: "", name, email, key: "b".repeat(64) }) });
    const reopen = async () => { await b.goto(app.url + "/#settings"); await see("h1", "Settings"); await b.click("#topeople"); await see("h2", "Everyone with an account"); };
    const GONE = "This email address can no longer be used for PointsHogger.";
    let code = "", id = "";
    await step("someone asks to join, and can't get in before the owner says yes", async () => {
      await signOutNow(); await askToJoin("friend", pw); await see("h1", "Request sent");
      await b.click("#alt", "Back to sign in"); await b.type("#u", "friend"); await b.type("#p", pw); await b.click("#lgo"); await see("#lerr", "Wrong username or password, or not approved yet.");
      await b.reload(); await signInAs("tester", pw);
    }, { allow: no });
    await step("the owner sees who is waiting, and approving needs a fresh code, then shows a one-time code once", async () => {
      await b.goto(app.url + "/#settings"); await see("#topeople"); has(await b.text("#view"), "waiting for you");
      await b.click("#topeople"); await see("h1", "People"); await see("h2", "Waiting"); has(await b.text("#view"), "friend@example.com", "stranger");
      eq(await b.run(async () => (await fetch("/people.js")).status), 200);
      await look("People");
      id = await idOf("friend"); assert.ok(id, "friend isn't listed");
      await b.click("#pok-" + id); await toast("Type a code");
      await unlock(); await b.click("#pok-" + id); await toast("Approved"); await see("#pcodeout");
      code = await b.text("#pcodeout"); assert.match(code, CODE); has(await b.text("#view"), "Shown once", "friend@example.com");
      await b.click("#pcopy"); await see("#pcopy", "cop"); await look("People, code shown");
      assert.ok(!(await b.has("#pcode")), "after one code, the code box goes for 10 minutes");
    }, { allow: no });
    await step("Deny removes a request; one person opens with their controls beside their own log lines; a new code replaces the old; the admin sets their daily searches", async () => {
      const other = await idOf("stranger"); await b.click("#pdeny-" + other); await toast("Request denied"); await sleep(300); eq(await idOf("stranger"), undefined);
      await b.click("#popen-" + id); await see("h1", "friend"); await see(".mine", "approved"); has(await b.text(".mine"), "new one-time code"); hasNot(await b.text(".mine"), "stranger");
      await b.click("#pnew-" + id); await toast("New code made"); const next = await b.text("#pcodeout"); assert.notEqual(next, code); code = next;
      await b.choose("#pf-" + id, 100); await toast("Searches saved"); eq(await b.run((x) => document.getElementById("pf-" + x).value, id), "100");
      await see(".mine", "searches changed"); await look("People, one person");
      await b.click("#pshut"); await see("h2", "Everyone with an account"); await see(".tried", "stranger"); has(await b.text(".tried"), "denied", "asked to join");
    });
    await step("the person signs in, types the code, sets up MFA, and gets only what the owner allows", async () => {
      await signOutNow(); await b.type("#u", "friend"); await b.type("#p", pw); await b.click("#lgo"); await see("h1", "Type your one-time code"); await look("One-time code");
      await b.type("#c", "nope"); await b.click("#lgo"); await see("#lerr", "isn’t right");
      await b.type("#c", code.toLowerCase()); await b.click("#lgo"); await setUpMfa("friend");
      await b.goto(app.url + "/#settings"); await see("h1", "Settings"); assert.ok(!(await b.has("#topeople")), "someone who isn't the owner sees the People card");
      has(await b.text("#view"), "of 100", "Only the app’s admin can change it."); hasNot(await b.text("#view"), "admin account");
      assert.ok(!(await b.has("#maxcalls")), "someone can choose their own daily limit");
      eq(await b.run(async () => [(await fetch("/people.js")).status, (await fetch("/api/people")).status]), [404, 403]);
    }, { allow: no });
    await step("someone on a small daily limit sees their own searches left, and isn't told they are running low until most are used", async () => {
      await b.goto(app.url + "/#"); await see(".start"); has(await b.text(".start"), "of your 100 ");
      eq(await b.run(() => [document.getElementById("calls").classList.contains("low"), document.querySelector("#calls b").textContent]), [false, "100"], "the searches box for a 100-a-day person");
      /* [daily limit, used] -> low or not: an owner-size limit is low under 100 as before, a small one only once most are used */
      eq(await b.run(async () => {
        const { me } = await import("./store.js"), { lowness } = await import("./pages.js"), was = me.calls, out = [];
        for (const [max, used] of [[100, 70], [100, 80], [30, 20], [30, 25], [450, 340], [450, 360], [900, 760], [900, 770]]) { me.calls = { ...was, left: 900, max, used }; out.push(lowness()); }
        me.calls = was; return out;
      }), ["", "low", "", "low", "", "low", "", "low"]);
    });
    await step("the admin can reset someone's MFA, take access away (then email them), give it back, and delete the account (asked twice)", async () => {
      await signOutNow(); await signInAs("tester", pw); await b.goto(app.url + "/#people"); await see("h2", "Everyone with an account");
      await b.click("#popen-" + id); await see("h1", "friend");
      await unlock(); await b.click("#pmfa-" + id); await toast("Authenticator reset"); await see("#pcodeout");
      assert.ok(!(await b.has("#pmail")), "Email them is offered for someone who still has access");
      await b.click("#prev-" + id); await toast("Access taken away"); await see("#pback-" + id);
      /* their own mail app, filled in: this address, a subject and a short message, nothing else */
      eq(await mailOf("#pmail"), { to: "friend@example.com", keys: ["subject", "body"], subject: "Your PointsHogger access", body: "Hi friend,\r\n\r\nYour access to PointsHogger has been taken away." });
      await see(".mine", "access taken away");
      await b.click("#pback-" + id); await toast("Access given back"); await see("#pcodeout");
      await b.click("#prev-" + id); await toast("Access taken away");
      await b.click("#pdel-" + id); await see("#pdel-" + id, "Yes, delete"); await look("People, delete", PHONE_ONLY);
      await b.click("#pdel-" + id); await toast("deleted"); await see("h2", "Everyone with an account"); await sleep(300); hasNot(await b.text(".ppl"), "friend");
      has(await b.text(".log"), "approved", "deleted");
    });
    await step("the admin's own account is marked, and sets its own daily searches on People, never in Settings", async () => {
      const mine = await b.run(() => [...document.querySelectorAll(".ppl li")].find((l) => l.innerText.includes("(you, the admin)"))?.querySelector("button[data-id]")?.dataset.id);
      assert.ok(mine, "the admin's own account isn't marked");
      await b.click("#popen-" + mine); await see("h1", "tester"); has(await b.text("#view"), "This is the admin account.");
      for (const x of ["#prev-", "#pdel-", "#pmfa-", "#pban-", "#pmail"]) assert.ok(!(await b.has(x + (x === "#pmail" ? "" : mine))), "the admin is offered " + x + " for itself");
      await unlock(); await b.choose("#pf-" + mine, 900); await toast("Searches saved"); await see(".mine", "searches changed");
      await b.goto(app.url + "/#settings"); await see("h1", "Settings"); has(await b.text("#view"), "of 900");
      await reopen(); await b.click("#popen-" + mine); await see("h1", "tester"); await unlock(); await b.choose("#pf-" + mine, 450); await toast("Searches saved");
    });
    await step("who tried to join; banning a waiting request, someone turned down and a typed address; Email them; Unban", async () => {
      eq((await askFrom("pest", "pest@example.com")).status, 200);
      await reopen(); await see("h2", "Waiting"); await see(".invs", "pest@example.com"); const pest = await idOf("pest");
      await unlock(); await b.click("#pban-" + pest); await toast("Banned"); await see(".bans", "pest@example.com"); eq(await idOf("pest"), undefined, "the banned request still waits");
      eq(await mailOf("#pmailnow"), { to: "pest@example.com", keys: ["subject", "body"], subject: "Your PointsHogger access", body: "Hi pest,\r\n\r\n" + GONE });
      /* asking again: the very same answer, and nothing waits */
      const again = await askFrom("pest2", "PEST@example.com"); eq([again.status, await again.json()], [200, { sent: true }]);
      await reopen(); hasNot(await b.text("#view"), "pest2@"); await see(".tried", "pest2"); has(await b.text(".tried"), "turned away", "banned email");
      /* someone turned down earlier, banned from the list of who tried */
      const tb = await b.run(() => [...document.querySelectorAll(".tried li")].find((l) => l.innerText.includes("stranger@example.com"))?.querySelector("button")?.id); assert.ok(tb, "no Ban beside someone denied");
      await unlock(); await b.click("#" + tb); await toast("Banned"); await see(".bans", "stranger@example.com");
      /* a typed address, any case; never your own */
      await b.type("#banmail", " Someone@Example.com "); await b.click("#bango"); await toast("Banned"); await see(".bans", "someone@example.com");
      await b.type("#banmail", "TESTER@example.com"); await b.click("#bango"); await toast("That’s your own address"); hasNot(await b.text(".bans"), "tester@");
      await b.type("#banmail", "not an address"); await b.click("#bango"); await toast("doesn’t look right");
      await look("People, banned emails");
      const row = (e) => b.run((x) => { const l = [...document.querySelectorAll(".bans li")].find((li) => li.innerText.includes(x)); return l && [l.querySelector("a")?.id, l.querySelector("button")?.id]; }, e);
      const [mail, un] = await row("someone@example.com");
      eq(await mailOf("#" + mail), { to: "someone@example.com", keys: ["subject", "body"], subject: "Your PointsHogger access", body: "Hi,\r\n\r\n" + GONE });
      await b.click("#" + un); await toast("Unbanned"); await sleep(300); hasNot(await b.text(".bans"), "someone@example.com"); has(await b.text(".bans"), "pest@example.com");
    }, { allow: (p) => no(p) || p.status === 400 });
    await step("Email them can't be made to add a header or another person, whatever is in an address or a name", async () => {
      const out = await b.run(async () => { const { mailto } = await import("./people.js"); return [
        mailto("a@b.co?cc=x@y.z", "x"), mailto("a@b.co\r\nBcc: x@y.z", "x"), mailto("a@b.co,x@y.z", "x"), mailto("a%40b.co", "x"), mailto("a@b.co&bcc=x@y.z"), mailto("<a@b.co>"), mailto("a@b.co#x"), mailto("", "x"), mailto(null), mailto({ toString: () => "a@b.co" }),
        mailto("a@b.co", "x\r\nBcc: e@vil.co&cc=e@vil.co"), mailto("a@b.co", "pat", true)]; });
      eq(out.slice(0, 10), Array(10).fill(""), "an odd address still got a link");
      for (const href of out.slice(10)) { const u = new URL(href); eq([u.protocol, u.pathname, [...u.searchParams.keys()]], ["mailto:", "a@b.co", ["subject", "body"]]); assert.ok(!/[\r\n]/.test(href) && !/[?&](cc|bcc|to)=/i.test(href), href); }
      eq(new URL(out[10]).searchParams.get("body").split("\r\n")[0], "Hi,", "an odd name went into the message");
      eq(new URL(out[11]).searchParams.get("body"), "Hi pat,\r\n\r\n" + GONE);
    });
    await step("People is never out of date: after another page, after coming back to the app, and after a press that failed", async () => {
      await b.click("#nav a", "My points"); await see("h1", "My points");
      /* someone asks to join from their own device meanwhile */
      const asked = await fetch(app.url + "/api/signup", { method: "POST", headers: { "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json" }, body: JSON.stringify({ invite: "", name: "latecomer", email: "latecomer@example.com", key: "b".repeat(64) }) });
      eq(asked.status, 200);
      /* Settings asks again how many are waiting when it is opened, and when the app is come back to */
      await b.click("#tools a[href='#settings']"); await see("h1", "Settings"); await see("#view", "1 request waiting for you.", 5000);
      const late = await b.run(async () => (await (await fetch("/api/people")).json()).waiting.find((u) => u.name === "latecomer").id);
      /* the owner's other device does things while this one waits in the background */
      const other = (path, c) => b.run(async (p, x, k) => (await fetch("/api/people/" + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: x, code: k }) })).status, path, late, c);
      eq(await other("approve", await mfaCode("tester")), 200);
      await b.run(() => document.dispatchEvent(new Event("visibilitychange"))); await see("#view", "Nobody is waiting.", 5000);
      await b.click("#topeople"); await see("h1", "People"); await see(".ppl li", "Approved, hasn’t got in yet", 5000);
      eq(await other("revoke", ""), 200);
      await b.run(() => document.dispatchEvent(new Event("visibilitychange"))); await see(".ppl li", "Access taken away", 5000);
      /* deleted there while open here: the button still here then fails, and the list is asked for again */
      await b.click("#popen-" + late); await see("#pback-" + late, "Give access back");
      eq(await other("delete", ""), 200);
      await b.click("#pback-" + late); await toast("That person is no longer here"); await see("h2", "Everyone with an account"); await sleep(500);
      eq(await idOf("latecomer"), undefined, "the list still shows someone who is gone");
    }, { allow: no });
  });

  await part("Colours", async () => {
    await step("words stay readable in every colour, light and dark", async () => {
      await search("lhr"); await see("ul.fl .fr"); await b.click("ul.fl .fr");
      for (const colour of ["green", "blue", "purple", "pink", "red", "orange", "yellow", "grey"]) for (const scheme of ["light", "dark"]) {
        await b.view("computer", scheme); await b.run((c) => { document.documentElement.dataset.color = c; }, colour); await sleep(350);
        for (const f of await b.run(lookAtScreen, false)) if (f.rule === "faint") note({ ...f, where: colour + " " + f.where }, "computer", scheme, "Colours");
      }
    });
  });

  await part("Hostile text", async () => {
    await step("code hidden inside flight data is shown as words and never runs", async () => {
      const evil = '<img src=x onerror="window.pwned=1">';
      const row = structuredClone(seats.rows.find((r) => r.ID.startsWith("acyyz")));
      Object.assign(row, { ID: "evilAAAAAAAAAAAA", Date: day(9), YAirlines: evil, YDirectAirlines: evil });
      row.trips = row.trips.map((t) => ({ ...t, Carriers: evil, FlightNumbers: evil, Aircraft: [evil], Connections: [evil], Stops: 1, DepartsAt: day(9) + "T09:00:00Z", ArrivesAt: day(9) + "T16:00:00Z", AvailabilitySegments: [{ Order: 0, FlightNumber: evil, OriginAirport: evil, DestinationAirport: evil, DepartsAt: day(9) + "T09:00:00Z", ArrivesAt: day(9) + "T16:00:00Z", AircraftName: evil, Cabin: "economy" }] }));
      seats.rows.push(row);
      try {
        await search("yyz"); await see("ul.fl"); await b.click("#b-" + day(9)); await b.click("ul.fl .fr"); await unfold(); await b.click(".det button", "Show legs and layovers"); await see(".hopl"); await sleep(300);
        eq(await b.run(() => [window.pwned ?? null, document.querySelectorAll("#view img").length]), [null, 0]); has(await b.text("#list"), "<img src=x");
      } finally { seats.rows.pop(); }
    });
  });

  await part("Password and MFA", async () => {
    const signIn = async (password) => { await b.type("#u", "tester"); await b.type("#p", password); await b.click("#lgo"); };
    await step("changing the password needs the old one and a code", async () => {
      await b.goto(app.url + "/#settings"); await b.click("summary", "Change password"); await b.type("#op", pw); await b.type("#np", pw2); await b.type("#np2", pw2); await b.type("#pc", await mfaCode("tester")); await b.click("#pwgo"); await toast("Password changed");
    });
    await step("MFA is on, and Settings has no way to turn it off", async () => {
      await b.goto(app.url + "/#settings"); await see("h2", "Authenticator app is on"); has(await b.text("#view"), "can’t be turned off");
      assert.ok(!(await b.has("#mform")), "a form to turn MFA off is still there");
    });
    await step("signing in needs a code; a recovery code works", async () => {
      await signOutNow(); await signIn(pw2); await see("h1", "Enter your code"); await look("Code entry"); await b.type("#c", testerCodes[0]); await b.click("#lgo"); await see("#nav", "Flights");
    });
    await step("a wrong password is refused", async () => {
      await signOutNow(); await signIn(pw + "x"); await see("#lerr", "Wrong username or password, or not approved yet."); await signIn(pw2);
      await see("h1", "Enter your code"); await b.type("#c", await mfaCode("tester")); await b.click("#lgo"); await see("#nav", "Flights");
    }, { allow: (p) => p.status === 401 });
  });

  /* the owner asked for a regular website tour: steps, Back, Next, Skip, and how many there are, for flights and for hotels (Dec 8) */
  await part("Quick tours", async () => {
    const tour = () => b.run(() => ({ step: document.querySelector("#tour .tourstep")?.textContent, title: document.querySelector("#tour h2")?.textContent, next: document.getElementById("tour-next")?.textContent, back: !!document.getElementById("tour-back"), mid: document.getElementById("tour")?.classList.contains("mid") }));
    const around = () => b.run(() => { const h = document.querySelector(".tourhole").getBoundingClientRect(), c = document.querySelector(".tourcard").getBoundingClientRect(); return [h.width > 0, c.right <= innerWidth && c.left >= 0 && c.bottom <= innerHeight && c.top >= 0, !(c.left < h.right && c.right > h.left && c.top < h.bottom && c.bottom > h.top)]; });
    await step("hotels: a tour is offered once, then goes step by step with Back, Next and Skip, and says how many steps there are", async () => {
      await b.goto(app.url + "/#hotels"); await b.reload(); await see("h1", "Hotels");
      assert.ok(!(await b.has("#tour-hotels.soft")), "the tour button doesn't stand out before the tour is taken");
      await b.click("#tour-hotels"); await see("#tour h2", "Where to stay");
      let s = await tour(); eq([s.step, s.next, s.back, s.mid], ["Step 1 of 5", "Next", false, false]);
      eq(await b.run(() => { const h = document.querySelector(".tourhole").getBoundingClientRect(), t = document.getElementById("hloc").getBoundingClientRect(); return h.left <= t.left && h.top <= t.top && h.right >= t.right && h.bottom >= t.bottom; }), true, "the spotlight isn't on the thing it talks about");
      eq(await around(), [true, true, true], "the tour's card covers the thing it points at, or is off screen"); await look("Tour, hotels");
      await b.click("#tour-next"); s = await tour(); eq([s.step, s.title, s.back], ["Step 2 of 5", "Check in and out", true]);
      await b.click("#tour-back"); eq((await tour()).step, "Step 1 of 5");
      for (let i = 0; i < 20; i++) await b.key("Tab"); assert.ok(await b.run(() => !!document.activeElement.closest("#tour")), "Tab left the tour");
      for (let i = 0; i < 4; i++) await b.click("#tour-next"); s = await tour(); eq([s.step, s.title, s.next, s.mid], ["Step 5 of 5", "After you search", "Done", true]); await look("Tour, last step");
      await b.click("#tour-next"); assert.ok(!(await b.has("#tour")), "Done left the tour open"); assert.ok(await b.has("#tour-hotels.soft"), "the tour button still stands out after the tour");
      eq((await data()).set.tours, { hotels: "done" });
      await b.click("#tour-hotels"); await see("#tour h2", "Where to stay"); await b.key("Escape"); assert.ok(!(await b.has("#tour")), "Escape didn't close the tour"); eq((await data()).set.tours, { hotels: "done" }, "skipping a tour already finished undid it");
    });
    await step("flights: the tour button stands out until used, can be taken again, and Skip closes it at any step", async () => {
      await b.goto(app.url + "/#"); await see("h1", "Cheap flights"); assert.ok(!(await b.has("#tour-flights.soft")), "the tour button doesn't stand out");
      /* "One way / Round trip" is a small chip above the fields: From and To lead (the owner, Dec 8) */
      eq(await b.run(() => { const k = document.getElementById("ftrip-one").closest(".seg").getBoundingClientRect(), f = document.getElementById("ffrom").getBoundingClientRect(); return [k.bottom <= f.top + 1, k.height < 40, k.left <= f.left + 1]; }), [true, true, true], "the trip type isn't a small chip above From");
      await b.click("#tour-flights"); await see("#tour h2", "Where from"); eq((await tour()).step, "Step 1 of 6");
      for (const [i, title] of ["Where to", "When", "Search", "Searches left", "Add your cards"].entries()) { await b.click("#tour-next"); const s = await tour(); eq([s.step, s.title], [`Step ${i + 2} of 6`, title]); eq((await around()).slice(0, 2), [true, true]); }
      eq((await tour()).next, "Done"); await b.click("#tour-back"); eq((await tour()).title, "Searches left"); await b.click("#tour-skip"); assert.ok(!(await b.has("#tour")), "Skip left the tour open"); assert.ok(await b.has("#tour-flights.soft")); eq((await data()).set.tours, { hotels: "done", flights: "skipped" });
      await look("Cheap flights, after the tour");
    });
    await step("a tour fits a phone: its card sits inside the screen, with fingertip-size buttons", async () => {
      await b.view("phone"); await b.settle(); await b.click("#tour-flights"); await see("#tour h2", "Where from");
      eq(await b.run(() => { const c = document.querySelector(".tourcard").getBoundingClientRect(), bs = [...document.querySelectorAll("#tour button")]; return [c.left >= 0 && c.right <= innerWidth && c.bottom <= innerHeight && c.top >= 0, bs.every((e) => e.getBoundingClientRect().height >= 44 - 1)]; }), [true, true]);
      await look("Tour on a phone"); await b.key("Escape"); await b.view("computer"); await b.settle();
    });
  });

  await part("Sample mode", async () => {
    await step("without a seats.aero key the app shows sample flights", async () => {
      sample = await startCopy(); const asked = seats.log.length;
      await b.send("Network.clearBrowserCookies"); await b.goto(sample.url); await askToJoin("sampler", pw, "local"); await setUpMfa("sampler"); await see("h1", "Get the most out of your travel card points.", 20000);
      await b.click("[data-do=sethome]"); await b.type("#pk", "lax", { leave: false }); await b.key("Enter"); await see("#tools", "Sample flights"); await b.click("#getd"); await see(".tile strong"); await look("Sample flights");
      await b.click(".tile", "London"); await see("ul.fl .fr"); await b.click("ul.fl .fr"); await look("Sample trip"); await b.reload(); await see("ul.fl .fr"); assert.ok(!(await b.has("#showf")), "sample flights cost nothing, so they shouldn’t wait"); eq(seats.log.length, asked);
    });
  });

  if (!only) await s.check("the hidden browser really closes afterwards", async () => {
    const x = await openBrowser(); await x.close(); await sleep(1500);
    const left = await fetch(`http://127.0.0.1:${x.port}/json/version`, { signal: AbortSignal.timeout(2000) }).then(() => true, () => false);
    assert.ok(!left, "it is still running after being closed");
  });

  /* ---------- what the pictures showed ---------- */
  broken = false;
  if (!only) {
    const SAY = { sideways: "no page scrolls sideways", "off-screen": "nothing hangs off the edge", "cut-off": "no words are cut off", overlap: "nothing overlaps", "no-name": "every control has a name", "small-target": "buttons are big enough for a finger on a phone", faint: "all words are easy to read", "bad-words": "no “undefined” or “NaN” on screen", "no-year": "every date has its year", "double-id": "no two things share an id", "stuck-behind-bar": "nothing is stuck behind the bottom menu" };
    const known = new Set(KNOWN.screens);
    for (const [rule, what] of Object.entries(SAY)) {
      const here = [...findings.values()].filter((f) => f.rule === rule), fresh = here.filter((f) => !known.has(f.key)), old = here.length - fresh.length;
      await s.check(`${screens.length} screens: ${what}${old ? ` (apart from ${old} known)` : ""}`, () => assert.equal(fresh.length, 0, fresh.slice(0, 6).map((f) => `${f.screen}, ${f.size}${rule === "faint" ? " " + f.scheme : ""}: ${f.where} ${f.detail}`).join("\n") + (fresh.length > 6 ? `\n…and ${fresh.length - 6} more (see the report)` : "")));
    }
    for (const k of known) if (!findings.has(k)) s.warn("A known screen problem no longer shows", `${k}: remove it from tests/known.json`);
  }
} catch (e) { await s.check("the screen tests ran to the end", () => { throw e; }); }
finally { await b?.close(); await app?.stop(); await sample?.stop(); seats?.stop(); }

writeFileSync(OUT + "/coverage.json", JSON.stringify({ complete: !only && !s.results.some((r) => r.state === "fail" && !/screens:/.test(r.title)), pressed: [...(b?.pressed ?? [])].sort(), asked: [...(b?.asked ?? [])].sort(), changed: [...(b?.changed ?? [])].sort() }, null, 1));
s.done({ screens, findings: [...findings.values()].map((f) => ({ ...f, known: KNOWN.screens.includes(f.key) })) });
