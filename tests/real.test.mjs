// One real search on seats.aero (it uses 1 of your 1,000 a day): has their data changed shape, does the app still
// read it the same way, and a few prices for you to compare on their website. Run: node test.mjs real
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { suite, ROOT } from "./lib/check.mjs";

const need = createRequire(import.meta.url);
const D = need(ROOT + "/site/data.js");
globalThis.PointsHoggerData = D;
const F = await import("../site/flights.js"), R = await import("../site/rules.js");
const s = suite("real", "Real seats.aero data"), spot = [];
const key = process.env.SEATS_AERO_API_KEY;
const FROM = "LAX", TO = "LHR", start = R.addDays(R.today(), 14), end = R.addDays(R.today(), 74);

if (!key) s.warn("Skipped: this computer has no seats.aero key (SEATS_AERO_API_KEY)");
else {
  let answer, left;
  await s.check("seats.aero answers a normal search", async () => {
    let r;
    try {
      r = await fetch(`https://seats.aero/partnerapi/search?origin_airport=${FROM}&destination_airport=${TO}&start_date=${start}&end_date=${end}&order_by=lowest_mileage&take=1000`, { headers: { "Partner-Authorization": key, Accept: "application/json" }, signal: AbortSignal.timeout(30000) });
    } catch { throw new Error("couldn't reach seats.aero"); } /* the error itself is not shown, so nothing about the key can be */
    assert.ok(r.ok, "seats.aero answered " + r.status);
    left = r.headers.get("x-ratelimit-remaining"); assert.ok(left != null && r.headers.get("x-ratelimit-reset") != null, "the searches-left count is missing");
    answer = await r.json(); assert.ok(Array.isArray(answer.data) && typeof answer.hasMore === "boolean", "the answer has a new shape");
    return `${answer.data.length} rows, ${left} searches left today`;
  });
  if (answer?.data.length) {
    const rows = answer.data;
    await s.check("every field the app reads is still there", () => {
      for (const f of ["ID", "Source", "Date", "TaxesCurrency", "UpdatedAt", "Route"]) assert.ok(rows.every((x) => f in x), "missing " + f);
      for (const f of ["OriginAirport", "DestinationAirport", "Distance"]) assert.ok(rows.every((x) => f in x.Route), "missing Route." + f);
      for (const c of "YWJF") for (const f of ["Available", "MileageCost", "TotalTaxes", "RemainingSeats", "Airlines", "DirectMileageCost"]) assert.ok(rows.every((x) => c + f in x), "missing " + c + f);
    });
    await s.check("the app reads the same prices as a second reading of the real rows", () => {
      let want = 0;
      for (const a of rows) {
        const pid = D.SOURCE[a.Source] || a.Source; if (!D.PROG[pid]) continue;
        for (const c of "YWJF") { const m = +a[c + "MileageCost"], dm = +a[c + "DirectMileageCost"], real = (x) => x >= 1000 && x >= a.Route.Distance * 0.9 && x < 3e6; if (m && a[c + "Available"] && real(m)) want++; if (dm && dm !== m && real(dm)) want++; }
      }
      const t = performance.now(), got = F.offers(rows), ms = performance.now() - t;
      assert.equal(got.length, want); assert.ok(got.every((o) => o.o === FROM && o.d === TO && o.date >= start && o.date <= end && o.miles > 0 && o.at > 0 && (o.taxes == null || (o.taxes > 0 && o.taxes < 5000))), "a price, date or tax looks wrong");
      const cheap = new Map(); for (const o of got.filter((o) => o.cab === "economy").sort((a, b) => a.miles - b.miles)) if (!cheap.has(o.pid)) cheap.set(o.pid, o);
      for (const o of [...cheap.values()].slice(0, 6)) spot.push({ program: D.PSHORT[o.pid], route: `${o.o} to ${o.d}`, date: R.medDate(o.date), miles: o.miles.toLocaleString("en-US"), taxes: F.taxWords(o), seen: new Date(o.at).toLocaleDateString("en-US", { month: "short", day: "numeric" }) });
      return `${got.length} prices read in ${ms.toFixed(0)} ms`;
    });
    const odd = (list) => [...new Set(list)].join(", ");
    const programs = odd(rows.map((x) => x.Source).filter((x) => !D.PROG[D.SOURCE[x] || x])); if (programs) s.warn("seats.aero lists programs the app doesn't know, so their prices are left out", programs);
    const money = odd(rows.map((x) => x.TaxesCurrency).filter((x) => x && !["USD", "CAD", "AUD", "EUR", "GBP", "MXN"].includes(x))); if (money) s.warn("Taxes in money the app can't convert show as unknown", money);
    const codes = odd(rows.flatMap((x) => ["Y", "W", "J", "F"].flatMap((c) => String(x[c + "Airlines"] || "").split(",").map((a) => a.trim()))).filter((a) => a && !D.AIRNAME[a])); if (codes) s.warn("Airlines shown by code only (no name yet)", codes);
  }
}
for (const x of spot) console.log(`      ${x.program}: ${x.route}, ${x.date}, ${x.miles} points, ${x.taxes} (seats.aero saw it ${x.seen})`);
s.done({ spot });
