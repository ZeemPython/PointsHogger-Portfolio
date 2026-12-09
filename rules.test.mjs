// Checks dates, years, search date rules and typed numbers. Run: node rules.test.mjs
import assert from "node:assert/strict";
import { range, medDate, shortDate, longDate, monthName, addDays, gap, lastDay, REACH, SPAN, isRound, oneWay, passed, dateProblem, returnDates, sameSearch, returnFrom, canReturn, cheapWindow, cheapMonths, parseNum, livePicks } from "./site/rules.js";

// every date on screen has a year
assert.equal(medDate("2027-01-07"), "Thu, Jan 7, 2027");
assert.equal(shortDate("2026-12-30"), "Dec 30, 2026");
assert.equal(longDate("2027-01-07"), "Thursday, January 7, 2027");
assert.equal(monthName("2027-02"), "February 2027");
assert.equal(range("2027-01-05", "2027-01-13"), "Jan 5 to Jan 13, 2027");
assert.equal(range("2026-12-10", "2027-01-02"), "Dec 10, 2026 to Jan 2, 2027");
assert.equal(range("2027-01-07", "2027-01-07"), "Thu, Jan 7, 2027");
assert.equal(range("2026-12-10", "2027-12-10"), "Dec 10, 2026 to Dec 10, 2027");
assert.equal(addDays("2026-12-31", 1), "2027-01-01"); assert.equal(gap("2026-12-31", "2027-01-02"), 2);

const now = "2026-12-04";
const q = (x) => ({ from: ["LAX"], to: ["c:London"], d1: "2026-12-11", d2: "2027-02-08", cabin: "economy", n: 1, all: false, mix: false, ...x });
const round = (x) => q({ trip: "round", r1: "2026-12-18", r2: "2027-02-22", ...x });
assert.ok(!isRound(q())); assert.ok(isRound(round()));
assert.deepEqual(oneWay(round()), q());
assert.equal(lastDay(now), addDays(now, REACH)); assert.ok(REACH >= 360);

// what is wrong with the dates
assert.equal(dateProblem(q(), now), ""); assert.equal(dateProblem(round(), now), "");
assert.match(dateProblem(q({ d1: "2026-11-01", d2: "2026-12-03" }), now), /have passed/);
assert.equal(dateProblem(q({ d1: "2026-11-01", d2: "2026-12-04" }), now), "");
assert.match(dateProblem(round({ r1: "2026-12-01", r2: "2026-12-02", d2: "2026-12-30" }), now), /return dates have passed/);
assert.match(dateProblem(round({ d1: "2027-03-01", d2: "2027-03-10" }), now), /before you leave/);
assert.match(dateProblem(round({ r1: undefined }), now), /Pick your return/);
assert.ok(!passed(q(), now)); assert.ok(passed(q({ d2: "2026-12-03" }), now));
assert.ok(passed(round({ r2: "2026-12-03" }), now));

// return days follow the departure days
assert.deepEqual(returnDates("2026-12-11", "2027-02-08", undefined, undefined, now), ["2026-12-18", "2027-02-22"]);
assert.deepEqual(returnDates("2026-12-11", "2026-12-11", undefined, undefined, now), ["2026-12-18", "2026-12-25"]);
assert.deepEqual(returnDates("2026-12-11", "2027-02-08", "2027-01-01", "2027-01-20", now), ["2027-01-01", "2027-01-20"]); // still fine: kept
assert.deepEqual(returnDates("2027-05-01", "2027-05-10", "2027-01-01", "2027-01-20", now), ["2027-05-08", "2027-05-24"]); // wholly before leaving: moved
assert.deepEqual(returnDates("2027-01-10", "2027-01-15", "2027-01-01", "2027-01-20", now), ["2027-01-10", "2027-01-20"]); // never before leaving
assert.equal(returnDates("2026-11-01", "2026-12-30", "2026-11-05", "2026-12-20", now)[0], now); // passed days dropped
let [a, b] = returnDates("2027-11-30", "2027-12-04", undefined, undefined, now);
assert.ok(a <= b && b <= lastDay(now));
[a, b] = returnDates("2026-12-05", "2027-06-01", undefined, undefined, now);
assert.ok(gap(a, b) <= SPAN);

// the same search, even after some of its days have gone
assert.ok(sameSearch(q({ d1: "2026-12-01" }), q({ d1: "2026-12-04" }), now));
assert.ok(sameSearch(q(), { from: ["LAX"], to: ["c:London"], d1: "2026-12-11", d2: "2027-02-08", cabin: "economy", n: 1 }, now));
assert.ok(!sameSearch(q(), round(), now)); assert.ok(!sameSearch(q(), q({ n: 2 }), now)); assert.ok(!sameSearch(round(), round({ r2: "2027-02-23" }), now));

// the return may not leave before the outbound lands
const out = { date: "2027-01-10", dep: "2027-01-10T17:10:00Z", arr: "2027-01-11T11:35:00Z" };
assert.equal(returnFrom(out), "2027-01-11");
const back = (date, time) => ({ date, dep: time && date + "T" + time + ":00Z" });
assert.ok(!canReturn(out, back("2027-01-10", "23:00")));
assert.ok(!canReturn(out, back("2027-01-11", "09:00")));
assert.ok(canReturn(out, back("2027-01-11", "15:00")));
assert.ok(!canReturn(out, back("2027-01-11"))); // no time to check it against
assert.ok(canReturn(out, back("2027-01-12")));
assert.ok(canReturn(null, back("2027-01-01")));
const unknown = { date: "2027-01-10", arr: null };
assert.equal(returnFrom(unknown), "2027-01-11");
assert.ok(!canReturn(unknown, back("2027-01-10", "23:00"))); assert.ok(canReturn(unknown, back("2027-01-11")));

// cheap flights "when"
assert.deepEqual(cheapWindow("90", now), ["2026-12-05", "2027-03-04"]);
assert.deepEqual(cheapWindow("2026-12", now), ["2026-12-05", "2026-12-31"]);
assert.deepEqual(cheapWindow("2027-02", now), ["2027-02-01", "2027-02-28"]);
assert.equal(cheapWindow("2027-12", now)[1], lastDay(now));
assert.equal(cheapMonths(now)[0], "2026-12"); assert.equal(cheapMonths(now).at(-1), "2027-12");
assert.equal(cheapMonths("2026-12-31")[0], "2027-01"); // the last day of a month has nothing left in it
for (const t of [now, "2026-12-31", "2027-02-28", "2027-01-30"]) for (const m of cheapMonths(t)) { const [x, y] = cheapWindow(m, t); assert.ok(x > t && x <= y, t + " " + m); }

// typed numbers
for (const [s, n] of [["142,000", 142000], ["50k", 50000], ["50 K", 50000], ["1.5m", 1500000], ["$450.00", 450], ["$1,250", 1250], ["12.6", 13], ["", 0], ["abc", 0], ["999999999999", 99999999]]) assert.equal(parseNum(s), n, s);
// saved round trip picks: kept while still ahead and whole
const pk = (date, x) => ({ date, o: "LAX", d: "LHR", opts: [{ pid: "virgin", miles: 9000 }], ...x });
assert.deepEqual(livePicks({ out: pk("2027-01-10"), back: pk("2027-01-20"), leg: "back" }, now), { out: pk("2027-01-10"), back: pk("2027-01-20") });
assert.deepEqual(livePicks({ out: pk("2026-12-03"), back: pk(now) }, now), { back: pk(now) });
for (const bad of [undefined, null, {}, { out: pk("2026-12-03") }, { out: pk("2027-01-10", { opts: [] }) }, { out: { date: "2027-01-10" } }]) assert.equal(livePicks(bad, now), undefined);
// "Hide older than": days since seats.aero last looked
{
  const { tooOld, keepPrices } = await import('./site/rules.js');
  const now = Date.parse('2027-01-31T12:00:00Z'), ago = (d) => now - d * 864e5;
  assert.equal(tooOld(ago(8), 7, now), true); assert.equal(tooOld(ago(6), 7, now), false); assert.equal(tooOld(ago(13), 14, now), false); assert.equal(tooOld(ago(31), 30, now), true);
  assert.equal(tooOld(ago(400), 0, now), false); assert.equal(tooOld(0, 7, now), false);
  const o = (pid, miles, d) => ({ pid, miles, at: ago(d) });
  /* a cheap price from long ago is kept, and so is the next best one checked lately */
  assert.deepEqual(keepPrices([o('a', 3, 1), o('a', 1, 100), o('a', 2, 20), o('a', 4, 1)], now).map((x) => x.miles), [1, 2, 3]);
  assert.ok(keepPrices(Array.from({ length: 60 }, (_, i) => o('p' + (i % 20), i, i)), now).length <= 10);
}
// round trip, the day you land: day prices have no times, so it is priced only from flights seen to leave after you
{
  const { afterLanding } = await import('./site/rules.js');
  const price = (date, miles) => ({ pid: "american", cab: "economy", date, miles, stop: 0 });
  const flight = (time, miles, x) => ({ date: "2027-01-11", cab: "economy", o: "LHR", d: "LAX", air: "AA", stop: 0, dep: "2027-01-11T" + time + ":00Z", opts: [{ id: "r", pid: "american", miles }], ...x });
  const prices = [price("2027-01-11", 9000), price("2027-01-12", 15000)];
  // not looked up yet, or nothing late enough: the day has no price
  assert.deepEqual(afterLanding(prices, out, []), [prices[1]]);
  assert.deepEqual(afterLanding(prices, out, [flight("08:00", 9000), flight("11:35", 9500)]), [prices[1]]);
  // a late flight sets the price, not the earlier cheaper one. Other days' flights are left alone. A connection counts as having stops.
  const got = afterLanding(prices, out, [flight("08:00", 9000), flight("20:00", 26000, { stop: 2 }), flight("20:00", 5000, { date: "2027-01-12" })]);
  assert.deepEqual(got.map((o) => [o.date, o.miles, o.stop, o.pid, o.cab, o.o, o.d, o.air, o.id]), [["2027-01-12", 15000, 0, "american", "economy", undefined, undefined, undefined, undefined], ["2027-01-11", 26000, 1, "american", "economy", "LHR", "LAX", "AA", "r"]]);
  // no arrival time to compare with (or nothing picked): day prices stand
  assert.deepEqual(afterLanding(prices, unknown, []), prices); assert.deepEqual(afterLanding(prices, null, []), prices);
}
{
  const { topPicks } = await import('./site/rules.js');
  const x = (c, points, covered) => ({ c, points, covered });
  // what your points cover comes first, then the fewest points. Never more than five
  const got = topPicks([x("a", 7500, false), x("b", 35000, true), x("c", 8500, true), x("d", 12000, false), x("e", 18000, false), x("f", 50000, false)]);
  assert.deepEqual(got.map((o) => o.c), ["c", "b", "a", "d", "e"]);
  assert.deepEqual(topPicks([x("a", 2, false), x("b", 1, false)]).map((o) => o.c), ["b", "a"]);
  // a place whose taxes aren't confirmed comes after the ones whose taxes are listed, but still before one you can't book
  const unsure = (o) => ({ ...o, unsure: true });
  assert.deepEqual(topPicks([unsure(x("a", 1000, true)), x("b", 9000, true), x("c", 500, false)]).map((o) => o.c), ["b", "a", "c"]);
  assert.deepEqual(topPicks([unsure(x("a", 1, false)), x("b", 2, false)]).map((o) => o.c), ["b", "a"]);
}
{
  const D = (await import("node:module")).createRequire(import.meta.url)("./site/data.js");
  // one airport never reads the same as its whole city, so you can tell which you picked
  for (const [c, city] of Object.entries(D.CITY)) if (city.list.length > 1) for (const a of city.list) assert.notEqual(D.name(a.c), D.name("c:" + c), a.c);
  assert.deepEqual(["LAX", "JFK", "BUR", "c:Los Angeles", "SAN"].map((t) => D.name(t)), ["Los Angeles LAX", "New York JFK", "Los Angeles Burbank", "Los Angeles", "San Diego"]);
}
{
  const { optionOf } = await import('./site/rules.js');
  // a day can hold one program twice, from two airports or with and without stops: the one paid for is the one shown
  const opts = [{ pid: "virgin", id: "bur", miles: 20000, o: "BUR" }, { pid: "virgin", id: "lax", miles: 12000, o: "LAX" }, { pid: "virgin", id: "lax", miles: 15000, o: "LAX" }];
  const p = (miles, id) => ({ n: 2, f: { opts }, cheapest: opts[1], best: { ok: true, pid: "virgin", id, miles: miles * 2 } });
  assert.equal(optionOf(p(12000, "lax")), opts[1]); assert.equal(optionOf(p(15000, "lax")), opts[2]); assert.equal(optionOf(p(20000, "bur")), opts[0]);
  // nothing you can pay with: the cheapest
  assert.equal(optionOf({ ...p(20000, "bur"), best: { ok: false } }), opts[1]); assert.equal(optionOf({ ...p(20000, "bur"), best: null }), opts[1]);
}
{
  const { tight } = await import('./site/rules.js');
  // a flight home soon after you land: the minutes you'd have. Three hours or more is fine
  const out = { arr: "2027-01-11T16:30:00Z" }, at = (dep) => tight(out, { dep });
  assert.deepEqual(["2027-01-11T18:30:00Z", "2027-01-11T19:29:00Z", "2027-01-11T19:30:00Z", "2027-01-12T09:00:00Z", "2027-01-11T09:00:00Z"].map(at), [120, 179, null, null, null]);
  assert.equal(tight({ arr: "2027-01-11T23:30:00Z" }, { dep: "2027-01-12T00:45:00Z" }), 75, "across midnight");
  // no times to compare, or nothing picked: nothing to say
  assert.deepEqual([tight(null, { dep: out.arr }), tight(out, null), tight({ arr: null }, { dep: out.arr }), tight(out, { dep: null })], [null, null, null, null]);
}
{
  const { transferSaid } = await import('./site/rules.js');
  const D = (await import("node:module")).createRequire(import.meta.url)("./site/data.js");
  // every time kept belongs to a transfer the app offers
  for (const [bank, l] of Object.entries(D.TIMES)) for (const [pid, m] of Object.entries(l)) assert.ok(D.TRANSFERS[bank]?.[pid] && Number.isInteger(m) && m >= 0, `${bank} to ${pid}`);
  assert.match(D.TIMES_ON, /^[A-Z][a-z]{2} \d{4}$/);
  // as AwardWallet measured them on Dec 4, 2026
  assert.deepEqual([["chase", "virgin"], ["chase", "aeroplan"], ["amex", "qatar"], ["bilt", "turkish"], ["cap1", "jetblue"], ["chase", "krisflyer"], ["citi", "etihad"]].map(([b, p]) => D.TIMES[b][p]), [0, 47, 900, 8640, 120, 1440, 60]);
  assert.deepEqual([["bilt", "united"], ["cap1", "qatar"], ["chase", "qantas"], ["citi", "aa"]].map(([b, p]) => D.TIMES[b][p]), [undefined, undefined, undefined, undefined], "not measured stays unsaid");
  assert.deepEqual([0, 1, 47, 59, 60, 120, 900, 1440, 2880, 8640, undefined].map(transferSaid), ["at once", "about 1 minute", "about 47 minutes", "about 59 minutes", "about 1 hour", "about 2 hours", "about 15 hours", "about 1 day", "about 2 days", "about 6 days", null]);
}
console.log("rules: all good");
