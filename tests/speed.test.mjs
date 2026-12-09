// How fast the heavy sums are, and how big the app is to download. Run: node tests/speed.test.mjs
// Limits are set well above today's results, so they only fail when something really got slower or bigger.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { suite, random, ROOT } from "./lib/check.mjs";

const need = createRequire(import.meta.url);
const D = need(ROOT + "/site/data.js"), P = need(ROOT + "/site/planner.js");
globalThis.PointsHoggerData = D;
const F = await import("../site/flights.js");
const s = suite("speed", "Speed and size"), rnd = random(3);

const rows = Array.from({ length: 1000 }, (_, i) => {
  const r = { ID: "r" + i, Source: rnd.pick(["united", "virginatlantic", "american", "flyingblue", "alaska", "aeroplan"]), Date: "2027-01-" + String(10 + (i % 20)), TaxesCurrency: "USD", UpdatedAt: "2026-12-01T00:00:00Z", Route: { OriginAirport: "LAX", DestinationAirport: "LHR", Distance: 5456 } };
  for (const c of "YWJF") Object.assign(r, { [c + "Available"]: true, [c + "MileageCost"]: String(rnd.int(12, 200) * 500), [c + "TotalTaxes"]: 5600, [c + "RemainingSeats"]: 4, [c + "Airlines"]: "VS", [c + "DirectMileageCost"]: rnd.int(200, 300) * 500, [c + "DirectTotalTaxes"]: 6000, [c + "DirectAirlines"]: "VS" });
  r.AvailabilityTrips = Array.from({ length: 3 }, (_, k) => ({ Cabin: "economy", MileageCost: 9000 + k, TotalTaxes: 560, FlightNumbers: "VS" + (i * 3 + k), DepartsAt: r.Date + "T10:00:00Z", ArrivesAt: r.Date + "T20:00:00Z", TotalDuration: 600, Stops: 0, Carriers: "VS" }));
  return r;
});
const time = (fn, times = 15) => { const t = []; for (let i = 0; i < times; i++) { const a = performance.now(); fn(); t.push(performance.now() - a); } return t.sort((a, b) => a - b)[times >> 1]; };
const under = (ms, limit) => { assert.ok(ms < limit, `took ${ms.toFixed(1)} ms, limit ${limit} ms`); return `${ms.toFixed(1)} ms (limit ${limit})`; };

const offers = F.offers(rows);
await s.check("reading a full 1,000-row answer", () => under(time(() => F.offers(rows)), 60));
await s.check("reading a week of flight times (3,000 flights)", () => under(time(() => F.flights(rows)), 120));
await s.check("working out how to pay for every day of a big search", () => {
  const acct = { cards: ["csr", "apl", "ovx", "tse"], points: { chase: 90000, amex: 60000, cap1: 40000, citi: 30000, bilt: 8000 }, miles: { united: 5000 } };
  const days = new Map(); for (const o of offers.filter((o) => o.cab === "economy")) (days.get(o.date) ?? days.set(o.date, []).get(o.date)).push({ ...o, cur: "USD" });
  return under(time(() => { for (const [date, opts] of days) P.plan({ date, cash: null, opts }, 2, acct); }), 150);
});
await s.check("a round trip's whole-price sum", () => {
  const f = (p) => ({ date: "2027-01-10", cash: null, opts: ["virgin", "flyingblue", "aeroplan", "united", "avios", "krisflyer"].map((pid) => ({ pid, miles: p, taxes: 100, cur: "USD" })) });
  return under(time(() => P.pair(f(60000), f(70000), 2, { cards: ["csr", "apl", "ovx", "tse"], points: { chase: 90000, amex: 90000, cap1: 90000, citi: 90000, bilt: 90000 }, miles: {} })), 60);
});
await s.check("the app stays small to download", () => {
  let raw = 0, packed = 0; const per = [];
  for (const f of readdirSync(ROOT + "/site")) { const b = readFileSync(`${ROOT}/site/${f}`); raw += b.length; packed += gzipSync(b).length; per.push([f, b.length]); }
  const big = per.filter(([f, n]) => n > (f === "world.js" ? 125000 : f === "leaflet.js" ? 148000 : 70000));
  /* No cap on the whole app any more (the owner, Dec 8, 2026: "there really doesn't need to be a limit"): it was raised over and over for real features. The sizes are still reported below. What stays is the one-file check, so a big picture or add-on can't slip in unnoticed */
  assert.equal(big.length, 0, "a single file got very big: " + big.map(([f, n]) => `${f} ${Math.round(n / 1024)} KB`).join(", "));
  return `${Math.round(raw / 1024)} KB, ${Math.round(packed / 1024)} KB compressed`;
});
s.done();
