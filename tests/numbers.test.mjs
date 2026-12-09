// Checks the app's numbers against a second, deliberately simple way of working them out,
// on thousands of made-up cases. Run: node tests/numbers.test.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { suite, random, readJson, ROOT } from "./lib/check.mjs";

const need = createRequire(import.meta.url);
const D = need(ROOT + "/site/data.js"), P = need(ROOT + "/site/planner.js");
globalThis.PointsHoggerData = D;
const F = await import("../site/flights.js"), R = await import("../site/rules.js"), G = await import("../site/flags.js");
const s = suite("numbers", "Numbers");

/* the real limited-time bonuses are kept aside. The sums below use made-up ones that never end, so they don't change with the date */
const REAL = structuredClone(D.BONUS ?? []);
const MADE_UP = [["chase", "virgin", 0.4], ["cap1", "qatar", 0.15], ["amex", "avios", 0.3], ["citi", "flyingblue", 0.25], ["chase", "united", 0.1]].map(([bank, pid, extra]) => ({ bank, pid, extra, until: "2999-12-31" }));
D.BONUS?.splice(0, D.BONUS.length, ...MADE_UP);
const REAL_HOTEL = structuredClone(D.HOTELBONUS ?? []);
D.HOTELBONUS?.splice(0, D.HOTELBONUS.length);

/* ---------- The reference sums, written without looking at the app's own ---------- */
function rateOf(acct, bank, pid) {
  const base = D.TRANSFERS[bank][pid] || 0, b = D.BANK[bank];
  const types = b.cards.filter((c) => acct.cards.includes(c.id)).map((c) => c.t);
  const lvl = b.open || types.includes("full") ? "full" : types.includes("part") ? "part" : "none";
  const plain = lvl === "full" ? base : lvl === "part" && pid !== "aa" ? base * 0.7 : 0;
  return plain * (1 + (MADE_UP.find((x) => x.bank === bank && x.pid === pid)?.extra ?? 0));
}
const arrive = (pts, rate) => Math.floor(pts * rate + 1e-9);
const stepsFor = (bank, bal) => { const b = D.BANK[bank], out = []; for (let p = Math.ceil(b.min / b.step) * b.step; p <= bal; p += b.step) out.push(p); return out; };
/* the smallest amount from one bank that delivers enough, found by trying every amount */
const smallest = (bank, bal, rate, rest) => stepsFor(bank, bal).find((p) => arrive(p, rate) >= rest);
const most = (bank, bal, rate) => { const l = stepsFor(bank, bal); return l.length ? arrive(l.at(-1), rate) : 0; };
const feeOf = (bank, pid, pts) => (bank === "amex" && pid === "delta" ? Math.min(99, pts * 0.0006) : 0);
const usd = (o) => (o.taxes != null && (!o.cur || o.cur === "USD") ? o.taxes : 0);
function usable(acct, pid) {
  return Object.keys(D.BANK).map((id) => ({ id, bal: acct.points[id] || 0, r: rateOf(acct, id, pid) })).filter((b) => b.r && b.bal);
}
function canPay(acct, pid, miles) {
  const rest = miles - (acct.miles[pid] || 0);
  return rest <= 0 || usable(acct, pid).reduce((t, b) => t + most(b.id, b.bal, b.r), 0) >= rest;
}
/* the fewest points that can do it with two banks, by trying every split */
function fewestTwo(acct, pid, rest) {
  const l = usable(acct, pid); if (l.length !== 2) return null;
  const [a, b] = l; let best = Infinity;
  for (const pa of [0, ...stepsFor(a.id, a.bal)]) {
    const left = rest - arrive(pa, a.r);
    const pb = left <= 0 ? 0 : smallest(b.id, b.bal, b.r, left);
    if (pb !== undefined) best = Math.min(best, pa + pb);
  }
  return best;
}

const PIDS = Object.keys(D.PSHORT);
function account(rnd) {
  const cards = [], points = {}, miles = {};
  for (const b of D.BANKS) { if (rnd() < 0.6 && b.cards.length) cards.push(rnd.pick(b.cards).id); if (rnd() < 0.6) points[b.id] = rnd.int(0, 160) * 1000 + (rnd() < 0.3 ? rnd.int(0, 999) : 0); }
  for (const p of rnd.some(PIDS, 0.08)) miles[p] = rnd.int(0, 60) * 500;
  return { cards, points, miles };
}
function flight(rnd) {
  const opts = Array.from({ length: rnd.int(1, 3) }, () => ({ pid: rnd.pick(PIDS.slice(0, 20)), miles: rnd.int(8, 240) * 500, taxes: rnd() < 0.15 ? null : rnd.int(0, 900), cur: "USD", seats: rnd() < 0.3 ? rnd.int(1, 4) : null }));
  return { date: "2027-02-01", cash: rnd() < 0.4 ? rnd.int(80, 6000) : null, seats: rnd() < 0.5 ? rnd.int(1, 9) : 0, opts };
}
function cases(n, seed) { const rnd = random(seed); return Array.from({ length: n }, () => ({ a: account(rnd), f: flight(rnd), n: rnd.int(1, 4) })); }
const say = (c, more = "") => `${more}\naccount ${JSON.stringify(c.a)}\nflight ${JSON.stringify(c.f)} travelers ${c.n}`;
const MANY = cases(4000, 7);
const plans = MANY.map((c) => ({ ...c, p: P.plan(c.f, c.n, c.a) }));
const seatsFit = (c, o) => { const have = o.seats || c.f.seats; return !have || have >= c.n; };

await s.check("every way to pay delivers enough miles and never spends more than you have", () => {
  let n = 0;
  for (const c of plans) for (const w of c.p.ways.filter((w) => w.ok)) {
    n++; let got = w.own;
    assert.ok(w.own <= (c.a.miles[w.pid] || 0), say(c, "used more airline miles than held"));
    for (const x of w.sends) {
      const b = D.BANK[x.bank], r = rateOf(c.a, x.bank, w.pid);
      assert.ok(r > 0, say(c, "sent from a bank that can't send to " + w.pid));
      assert.ok(x.pts >= b.min && x.pts % b.step === 0, say(c, `${x.pts} breaks ${x.bank}'s steps`));
      assert.ok(x.pts <= (c.a.points[x.bank] || 0) && x.left === c.a.points[x.bank] - x.pts && x.left >= 0, say(c, "balance maths is wrong"));
      got += arrive(x.pts, r);
    }
    assert.ok(got >= w.miles, say(c, `only ${got} of ${w.miles} miles arrive`));
    assert.equal(w.points, w.own + w.sends.reduce((t, x) => t + x.pts, 0), say(c, "points total"));
    assert.equal(w.miles % c.n, 0);
  }
  return n + " ways checked";
});

await s.check("one-bank ways send the smallest amount that works", () => {
  for (const c of plans) for (const w of c.p.ways.filter((w) => w.ok && w.sends.length === 1)) {
    const x = w.sends[0], rest = w.miles - w.own, r = rateOf(c.a, x.bank, w.pid);
    const min = smallest(x.bank, c.a.points[x.bank], r, rest);
    if (min !== undefined) assert.equal(x.pts, min, say(c, `${x.bank} sends ${x.pts}, but ${min} is enough`));
  }
});

await s.check("it says you can pay exactly when your points really can", () => {
  for (const c of plans) {
    if (c.p.verdict === "seats" || c.p.verdict === "setup") continue;
    const really = c.f.opts.filter((o) => seatsFit(c, o)).some((o) => canPay(c.a, o.pid, o.miles * c.n));
    assert.equal(!!c.p.best?.ok, really, say(c, `app says ${c.p.verdict}, the sums say ${really ? "payable" : "not payable"}`));
  }
});

await s.check("cost, fees, worth per point and the points-or-cash verdict add up", () => {
  for (const c of plans) {
    for (const w of c.p.ways) {
      const o = { taxes: w.taxes, cur: w.cur }, fees = w.sends.reduce((t, x) => t + feeOf(x.bank, w.pid, x.pts), 0);
      assert.ok(Math.abs(w.fees - fees) < 1e-9, say(c, "transfer fee"));
      assert.ok(Math.abs(w.cost - (usd(o) + fees + (w.points * 1.5) / 100)) < 1e-6, say(c, "cost at 1.5 cents a point"));
      if (w.cpp != null) assert.ok(Math.abs(w.cpp - Math.max(0, ((c.f.cash * c.n - w.taxes - fees) / w.points) * 100)) < 1e-6, say(c, "cents per point"));
    }
    const b = c.p.best;
    if (b?.ok) assert.equal(c.p.verdict, c.f.cash != null && c.f.cash * c.n < b.cost ? "cash" : "points", say(c, "verdict"));
  }
});

await s.check("the way it recommends is the cheapest with listed taxes, or the cheapest of all when none has them", () => {
  /* unconfirmed taxes are counted as nothing, so such a way looks cheaper than it is (the owner, Dec 5) */
  const listed = (w) => w.taxes != null && (!w.cur || w.cur === "USD");
  for (const c of plans) if (c.p.best?.ok) {
    const b = c.p.best, ok = c.p.ways.filter((w) => w.ok), sure = ok.filter(listed);
    assert.equal(listed(b), sure.length > 0, say(c, "recommends unconfirmed taxes although a way with listed taxes works"));
    for (const w of sure.length ? sure : ok) assert.ok(b.cost <= w.cost + 0.5, say(c, `recommends $${b.cost.toFixed(2)}, also had $${w.cost.toFixed(2)}`));
  }
});

await s.check("when two banks are needed, no fewer points would have done it", () => {
  const rnd = random(11); let n = 0, worst = null;
  for (let i = 0; i < 6000; i++) {
    const [x, y] = rnd.pick([["chase", "cap1"], ["amex", "cap1"], ["chase", "citi"], ["amex", "bilt"], ["chase", "amex"]]);
    const full = (b) => D.BANK[b].cards.find((c) => c.t === "full")?.id, part = (b) => D.BANK[b].cards.find((c) => c.t === "part")?.id;
    const both = Object.keys(D.TRANSFERS[x]).filter((p) => D.TRANSFERS[y][p]);
    /* often a program with a bonus, so splits are tried with uneven rates too */
    const boosted = both.filter((p) => MADE_UP.some((m) => m.pid === p && (m.bank === x || m.bank === y)));
    const pid = boosted.length && rnd() < 0.4 ? rnd.pick(boosted) : rnd.pick(both);
    const a = { cards: [x, y].map((b) => (rnd() < 0.5 && part(b) ? part(b) : full(b))).filter(Boolean), points: { [x]: rnd.int(5, 90) * 1000, [y]: rnd.int(5, 90) * 1000 }, miles: {} };
    const f = { date: "2027-02-01", cash: null, seats: 0, opts: [{ pid, miles: rnd.int(20, 150) * 1000, taxes: 50, cur: "USD" }] };
    const p = P.plan(f, 1, a), w = p.best;
    if (!w?.ok || w.sends.length < 2) continue;
    n++;
    const min = fewestTwo(a, pid, w.miles - w.own), extra = w.points - w.own - min;
    if (extra > 0 && (!worst || extra > worst.extra)) worst = { extra, text: `${D.PSHORT[pid]}, ${w.miles} miles: app spends ${w.sends.map((q) => q.pts + " " + q.bank).join(" + ")} (${w.points - w.own}), but ${min} points is enough\naccount ${JSON.stringify(a)}` };
  }
  assert.ok(!worst, worst?.text);
  return n + " two-bank cases";
});

await s.check("when you're short, adding exactly that many points really closes the gap", () => {
  let n = 0;
  for (const c of plans) {
    const w = c.p.best; if (c.p.verdict !== "short" || !w.reach) continue;
    n++;
    const a = structuredClone(c.a);
    if (w.of === "miles") a.miles[w.pid] = (a.miles[w.pid] || 0) + w.short; else a.points[w.of] = (a.points[w.of] || 0) + w.short;
    const o = c.f.opts.filter((o) => seatsFit(c, o) && o.pid === w.pid);
    assert.ok(o.some((x) => canPay(a, x.pid, x.miles * c.n)), say(c, `told ${w.short} short of ${w.of}, which isn't enough`));
  }
  return n + " shortfalls";
});

await s.check("a round trip's balances run in the order shown: the outbound first, never leaning on the return", () => {
  const rnd = random(41); let both = 0;
  for (let i = 0; i < 2500; i++) {
    const a = account(rnd), pids = ["virgin", "qatar", "avios", "flyingblue", "united"], f = () => ({ date: "2027-02-01", cash: null, seats: 0, opts: [{ pid: rnd.pick(pids), miles: rnd.int(16, 120) * 500, taxes: rnd.int(0, 300), cur: "USD" }] });
    const x = f(), y = f(), n = rnd.int(1, 2), pr = P.pair(x, y, n, a);
    if (pr.verdict !== "both") continue;
    both++;
    const points = { ...a.points }, miles = { ...a.miles };
    for (const [k, l] of pr.legs.entries()) {
      const w = l.way, more = `${["outbound", "return"][k]}
${JSON.stringify({ a, x, y, n, legs: pr.legs.map((q) => q.way) })}`;
      assert.ok(w.own <= (miles[w.pid] || 0), "uses airline miles it doesn't hold yet: " + more);
      let got = 0;
      for (const s of w.sends) { points[s.bank] -= s.pts; got += s.got; assert.equal(s.left, points[s.bank], "points left on screen: " + more); assert.ok(s.left >= 0, more); }
      if (!w.sends.length) assert.equal(w.ownLeft, miles[w.pid] - w.own, "miles left on screen: " + more);
      miles[w.pid] = (miles[w.pid] || 0) + got - w.miles + 0;
    }
  }
  return both + " round trips";
});

await s.check("a round trip never counts the same points twice", () => {
  const rnd = random(23); let both = 0;
  for (let i = 0; i < 1500; i++) {
    const a = account(rnd), f1 = flight(rnd), f2 = flight(rnd), n = rnd.int(1, 2), pr = P.pair(f1, f2, n, a);
    if (pr.verdict !== "both") continue;
    both++;
    const spent = {}, miles = { ...a.miles };
    for (const l of pr.legs) {
      if (!l.way) continue;
      for (const x of l.way.sends) spent[x.bank] = (spent[x.bank] || 0) + x.pts;
    }
    for (const b in spent) assert.ok(spent[b] <= (a.points[b] || 0), `spends ${spent[b]} ${b}, only ${a.points[b]} held\n${JSON.stringify({ a, f1, f2, n })}`);
    const own = pr.legs.reduce((t, l) => t + (l.way ? l.way.own : 0), 0);
    const leftover = pr.legs.reduce((t, l) => t + (l.way ? l.way.sends.reduce((q, x) => q + arrive(x.pts, rateOf(a, x.bank, l.way.pid)), 0) + l.way.own - l.way.miles : 0), 0);
    assert.ok(own <= Object.values(miles).reduce((t, x) => t + x, 0) + Math.max(0, leftover) + pr.legs.reduce((t, l) => t + (l.way?.own || 0), 0), "airline miles");
    const t = P.totals(pr.legs);
    assert.equal(t.miles, pr.legs.reduce((q, l) => q + (l.p.verdict === "cash" ? 0 : l.way.miles), 0));
    assert.equal(t.cash, pr.legs.reduce((q, l) => q + (l.p.verdict === "cash" ? l.p.cash : 0), 0));
  }
  return both + " round trips covered";
});

/* ---------- Reading seats.aero's rows ---------- */
const FX = { USD: 1, CAD: 0.72, AUD: 0.66, EUR: 1.16, GBP: 1.33, MXN: 0.055 };
const LETTERS = { economy: "Y", premium: "W", business: "J", first: "F" };
function makeRows(rnd, n) {
  return Array.from({ length: n }, (_, i) => {
    const r = { ID: "row" + i, Source: rnd.pick(["united", "virginatlantic", "american", "flyingblue", "alaska", "nosuch"]), Date: rnd() < 0.03 ? "" : "2027-01-" + String(rnd.int(10, 28)), TaxesCurrency: rnd.pick(["USD", "CAD", "GBP", "EUR", "XYZ", ""]),
      UpdatedAt: "2026-12-01T00:00:00Z", Route: { OriginAirport: "LAX", DestinationAirport: "LHR", Distance: 5456 } };
    for (const c of Object.values(LETTERS)) for (const kind of ["", "Direct"]) if (rnd() < 0.45) {
      r[c + "Available"] = rnd() < 0.9; r[c + kind + "MileageCost"] = rnd() < 0.05 ? rnd.int(1, 900) : rnd.int(10, 400) * 500; r[c + kind + "TotalTaxes"] = rnd() < 0.1 ? 0 : rnd.int(100, 90000); r[c + kind + "RemainingSeats"] = rnd.int(0, 9);
    }
    return r;
  });
}
await s.check("prices read from seats.aero rows match a second reading (taxes, currencies, mistakes dropped)", () => {
  const rows = makeRows(random(5), 3000), real = (m, d) => m >= 1000 && m >= d * 0.9 && m < 3e6;
  const want = new Set();
  for (const a of rows) {
    const pid = D.SOURCE[a.Source] || a.Source; if (!D.PROG[pid] || !a.Date) continue;
    for (const [cab, c] of Object.entries(LETTERS)) {
      const m = +a[c + "MileageCost"], dm = +a[c + "DirectMileageCost"], rate = FX[a.TaxesCurrency || "USD"];
      const put = (miles, cents, stop) => { if (real(miles, 5456)) want.add([a.ID, cab, miles, cents > 0 && rate ? ((cents / 100) * rate).toFixed(4) : "?", stop].join()); };
      if (m && a[c + "Available"]) put(m, a[c + "TotalTaxes"], dm === m ? 0 : 1);
      if (dm && dm !== m) put(dm, a[c + "DirectTotalTaxes"], 0);
    }
  }
  const got = F.offers(rows).map((o) => [o.id, o.cab, o.miles, o.taxes == null ? "?" : o.taxes.toFixed(4), o.stop].join());
  assert.equal(got.length, want.size, `app reads ${got.length} prices, the second reading finds ${want.size}`);
  for (const g of got) assert.ok(want.has(g), "app reads a price the rows don't hold: " + g);
  return got.length + " prices";
});

await s.check("dates: adding days, counting days, return windows and month lists hold on every day of 3 years", () => {
  let d = "2026-01-01";
  for (let i = 0; i < 1100; i++) {
    const next = R.addDays(d, 1);
    assert.equal(R.gap(d, next), 1, d); assert.equal(R.addDays(next, -1), d, d);
    assert.equal(new Date(d + "T00:00:00Z").getTime() + 864e5, new Date(next + "T00:00:00Z").getTime(), "day after " + d);
    assert.match(R.medDate(d), /\d{4}$/); assert.match(R.shortDate(d), new RegExp(d.slice(0, 4) + "$"));
    const [r1, r2] = R.returnDates(R.addDays(d, 7), R.addDays(d, 66), undefined, undefined, d);
    assert.ok(r1 >= R.addDays(d, 7) && r2 >= r1 && R.gap(r1, r2) <= R.SPAN && r2 <= R.lastDay(d), `return window on ${d}: ${r1} to ${r2}`);
    for (const m of R.cheapMonths(d)) { const [a, b] = R.cheapWindow(m, d); assert.ok(a > d && b >= a && b <= R.lastDay(d) && a.startsWith(m) && b.startsWith(m), `${m} on ${d}`); }
    assert.equal(R.dateProblem({ d1: d, d2: next }, d), ""); assert.notEqual(R.dateProblem({ d1: R.addDays(d, -9), d2: R.addDays(d, -1) }, d), "");
    d = next;
  }
});

await s.check("typed amounts are read back exactly, however they're written", () => {
  const rnd = random(9);
  for (let i = 0; i < 3000; i++) {
    const n = rnd.int(0, 5000000);
    for (const t of [String(n), n.toLocaleString("en-US"), "$" + n.toLocaleString("en-US"), ` ${n} `]) assert.equal(R.parseNum(t), n, t);
    const k = rnd.int(1, 999); assert.equal(R.parseNum(k + "k"), k * 1000); assert.equal(R.parseNum(k + ".5K"), k * 1000 + 500);
  }
  for (const bad of ["", "abc", "$", "k"]) assert.equal(R.parseNum(bad), 0, bad);
});

await s.check("saved cheap prices keep each program's cheapest, even after hiding old ones", () => {
  const rnd = random(31), now = Date.now();
  for (let i = 0; i < 400; i++) {
    const list = Array.from({ length: rnd.int(1, 40) }, () => ({ pid: rnd.pick(["a", "b", "c", "d"]), miles: rnd.int(1, 500) * 100, at: now - rnd.int(0, 60) * 864e5 }));
    const kept = R.keepPrices(list, now);
    assert.ok(kept.length <= 10 && kept.length > 0);
    for (const days of R.AGES) {
      const fresh = list.filter((o) => !R.tooOld(o.at, days, now)), left = kept.filter((o) => !R.tooOld(o.at, days, now));
      if (fresh.length) assert.equal(Math.min(...left.map((o) => o.miles)), Math.min(...fresh.map((o) => o.miles)), "cheapest lost when hiding older than " + days);
    }
  }
});

/* ---------- The reference tables ---------- */
await s.check("airport, program, card and transfer tables hang together", () => {
  assert.equal(new Set(D.AIRPORTS.map((a) => a.c)).size, D.AIRPORTS.length, "an airport code is listed twice");
  for (const a of D.AIRPORTS) assert.ok(/^[A-Z]{3}$/.test(a.c) && Math.abs(a.lat) <= 90 && Math.abs(a.lon) <= 180 && a.city, "bad airport " + a.c);
  const cards = D.BANKS.flatMap((b) => b.cards.map((c) => c.id)); assert.equal(new Set(cards).size, cards.length, "a card id is used twice");
  for (const b in D.TRANSFERS) { assert.ok(D.BANK[b], b); for (const p in D.TRANSFERS[b]) assert.ok(D.PROG[p] && D.PSHORT[p] && D.TRANSFERS[b][p] > 0 && D.TRANSFERS[b][p] <= 2, `${b} to ${p}`); }
  for (const p in D.PROG) assert.ok(D.PSHORT[p], "no short name for " + p);
  for (const k in D.SOURCE) assert.ok(D.PROG[D.SOURCE[k]], "unknown program " + D.SOURCE[k]);
  for (const p of F.programs()) assert.equal(F.pidOf(F.sourceOf(p)), p, p);
  return `${D.AIRPORTS.length} airports, ${Object.keys(D.PROG).length} programs`;
});

/* the numbers that decide money. Changing one on purpose: node test.mjs --accept-numbers */
export const locked = () => ({ POINT_CENTS: P.POINT_CENTS, banks: D.BANKS.map((b) => ({ id: b.id, step: b.step, min: b.min, cards: Object.fromEntries(b.cards.map((c) => [c.id, c.t])) })), transfers: D.TRANSFERS, cabins: Object.keys(D.CABIN) });
await s.check("point value, transfer ratios and card rules haven't changed by accident", () => {
  const was = readJson(ROOT + "/tests/locked-numbers.json"), now = JSON.parse(JSON.stringify(locked()));
  assert.deepEqual(now, was, "A money number changed. If that was on purpose, run: node test.mjs --accept-numbers");
});

await s.check("every limited-time bonus names a real bank, program, size and last day", () => {
  assert.ok(Array.isArray(D.BONUS), "no list of bonuses in site/data.js");
  for (const x of REAL) {
    assert.ok(D.TRANSFERS[x.bank]?.[x.pid], `${x.bank} can't send to ${x.pid}`);
    assert.ok(x.extra > 0 && x.extra <= 1, `${x.bank} to ${x.pid}: ${x.extra} isn't a likely bonus`);
    assert.match(x.until, /^\d{4}-\d\d-\d\d$/);
    if (x.note !== undefined) assert.match(x.note, /^[A-Z].*\.$/, `${x.bank} to ${x.pid}: the note should be a sentence`);
  }
  assert.ok(Array.isArray(REAL_HOTEL), "no list of hotel bonuses in site/data.js");
  for (const x of REAL_HOTEL) {
    assert.ok(D.HOTEL[x.bank]?.[x.prog], `${x.bank} can't send to ${x.prog}`);
    assert.ok(x.extra > 0 && x.extra <= 1, `${x.bank} to ${x.prog}: ${x.extra} isn't a likely bonus`);
    assert.match(x.until, /^\d{4}-\d\d-\d\d$/);
  }
  return REAL.length + " bonuses listed, " + REAL_HOTEL.length + " for hotels";
});
await s.check("a hotel transfer bonus makes the points sent smaller, only to its program and only until its last day", () => {
  const A = { cards: ["ago"], points: { amex: 100000 }, miles: {} };
  const plain = P.hotelWays("marriott", 40000, A).ways[0];
  assert.deepEqual([plain.send, plain.r, plain.bonus], [40000, 1, null], "no bonus: 1 to 1");
  D.HOTELBONUS.push({ bank: "amex", prog: "marriott", extra: 0.35, until: "2999-12-31" });
  try {
    const w = P.hotelWays("marriott", 40000, A).ways[0];
    assert.deepEqual([w.send, w.bonus?.extra], [30000, 0.35], "40,000 / 1.35 = 29,630, up to the 1,000 step");
    assert.equal(P.hotelWays("hilton", 40000, A).ways[0].send, 20000, "another program is unchanged");
    assert.equal(P.hotelWays("marriott", 40000, { cards: [], points: {}, miles: {} }).ways.find((x) => x.bank === "amex").send, 30000, "nothing saved yet: shown too");
    D.HOTELBONUS[0].until = "2000-01-01";
    assert.deepEqual([P.hotelWays("marriott", 40000, A).ways[0].send, P.hotelBonus("amex", "marriott")], [40000, null], "an ended bonus stops counting");
  } finally { D.HOTELBONUS.splice(0, D.HOTELBONUS.length); }
  return "35% extra";
});
await s.check("cheaper card-holder prices apply only for what you have, and never raise a price", () => {
  const r = { ID: "p1", Source: "united", Date: "2027-02-01", TaxesCurrency: "USD", UpdatedAt: "2026-12-01T00:00:00Z", Route: { OriginAirport: "LAX", DestinationAirport: "LHR", Distance: 5456 },
    YAvailable: true, YMileageCost: "30000", YTotalTaxes: 560, YRemainingSeats: 4, YAirlines: "UA", OptionalPricing: { UACARD: { Y: 27000 }, UAELITE: { Y: 24000 }, UAELITECARD: { Y: 22500 }, NOSUCH: { Y: 1500 } },
    AvailabilityTrips: [{ Cabin: "economy", MileageCost: 30000, TotalTaxes: 560, FlightNumbers: "UA1", DepartsAt: "2027-02-01T10:00:00Z", ArrivesAt: "2027-02-01T20:00:00Z", OptionalPrices: { UACARD: { MileageCost: 27000, Filtered: false }, UAELITE: { MileageCost: 1200, Filtered: true }, UAELITECARD: { MileageCost: 22500 }, BASICECONOMY: { MileageCost: 45000 } } }] };
  const price = () => [F.offers([r])[0], F.flights([r])[0].opts[0]].map((o) => o.miles);
  F.setPerks([]); assert.deepEqual(price(), [30000, 30000], "nothing is on, so the plain price shows");
  F.setPerks(["UACARD"]); assert.deepEqual(price(), [27000, 27000]);
  F.setPerks(["UAELITE"]); assert.deepEqual(price(), [24000, 30000], "status alone: the row has its price, and the trip's filtered one is ignored");
  F.setPerks(["UACARD", "UAELITE"]); assert.deepEqual(price(), [22500, 22500], "the card and status together unlock their own price");
  F.setPerks(["BASICECONOMY", "NOSUCH"]); assert.deepEqual(price(), [30000, 30000], "a dearer basic price or an unknown name changes nothing");
  const o = F.offers([r])[0]; F.setPerks(["UACARD"]); F.reprice({ deep: [{ x: o }] });
  assert.equal(o.miles, 27000, "switching it on changes what is already saved"); F.setPerks([]); F.reprice(o); assert.equal(o.miles, 30000, "switching it off puts it back");
  assert.match(F.perkWords({ perk: "UACARD" }), /not confirmed/);
  F.setPerks([]);
});
await s.check("hotel quality guesses and deal levels follow brand, price and the program's usual value", async () => {
  const S2 = await import("../site/stays.js"), k = (name, brand = "", cash = 0, nights = 3) => S2.tierOf({ name, brand, cash, nights }).k;
  assert.deepEqual([k("Park Hyatt Tokyo"), k("Grand Hyatt Seattle"), k("Courtyard by Marriott"), k("Hampton Inn"), k("Holiday Inn Express"), k("Super 8 by Wyndham"), k("Hotel Indigo"), k("Westin Kierland")],
    ["luxury", "upscale", "midscale", "midscale", "midscale", "budget", "upscale", "upscale"]);
  assert.deepEqual([k("Mystery Lodge"), k("Mystery Lodge", "", 120000), k("Mystery Lodge", "", 60000), k("Mystery Lodge", "", 45000), k("Mystery Lodge", "", 25000)], ["", "luxury", "upscale", "midscale", "budget"], "no known brand: a night's cash price decides");
  assert.equal(S2.tierOf({ name: "Mystery Lodge" }).label, "Not rated");
  assert.ok(S2.upscale({ name: "Grand Hyatt" }) && !S2.upscale({ name: "Hampton Inn" }));
  const mk = (source, cpp) => ({ source, cpp, pts: 1000, cash: 1000 }), five = [0.4, 0.5, 0.75, 0.8, 2, 2.85].map((c) => mk("a", c)), lv = (l) => S2.judge(l).map((x) => x.level);
  assert.deepEqual(lv(five), [0, 0, 2, 2, 4, 4], "six of one program are judged against each other: median 0.775");
  assert.deepEqual(lv([mk("a", 1), mk("b", 1), mk("b", 3)]), [2, 2, 4], "a few stays of each program are all judged together");
  assert.equal(S2.judge([{ source: "a", pts: 5000, cash: 0, cpp: 0 }])[0].level, -1, "no cash price, no level");
  assert.equal(S2.judge([{ source: "a", pts: 10000, cash: 25000, cpp: 0 }])[0].cpp, 2.5, "worked out from cash and points when not sent");
  assert.ok(S2.judge([...five, mk("c", 1)]).every((x) => x.vs === "" || x.vs === "a"), "a small group is judged against all");
  const link = S2.reviewLink({ name: "A & B <Hotel>", city: "Paris", country: "FR" });
  assert.ok(link.startsWith("https://www.google.com/maps/search/?api=1&query=") && !/[<> ]/.test(link), "the reviews link is a plain, escaped search");
});
await s.check("hotel how to pay: the points to send are the smallest step that reaches the price, from the cards you hold", () => {
  const A = (cards, points) => ({ cards, points, miles: {} }), ways = (prog, pts, acct) => P.hotelWays(prog, pts, acct);
  const sum = (w) => w.ways.map((x) => [x.bank, x.send, x.ok, x.card, x.short]);
  const mine = A(["csp", "ago", "ovx", "tse"], { chase: 100000, amex: 50000, cap1: 60000, citi: 40000, bilt: 20000 });
  let w = ways("hyatt", 20000, mine);
  assert.deepEqual(sum(w), [["bilt", 20000, true, "", 0], ["chase", 27000, true, "Sapphire Preferred", 0]], "Preferred sends 4 to 3: 26,667 rounds up to 27,000");
  assert.deepEqual(w.no, ["amex", "cap1", "citi"], "banks with no hotel route are named, not listed as ways");
  assert.deepEqual(sum(ways("hyatt", 20000, A(["csr"], { chase: 30000 }))), [["chase", 20000, true, "Sapphire Reserve", 0]], "Reserve sends 1 to 1");
  assert.equal(ways("hyatt", 20000, A(["csr", "csp"], { chase: 30000 })).ways[0].send, 20000, "with both, the better card is used");
  assert.deepEqual(sum(ways("hilton", 135000, mine)), [["amex", 68000, false, "", 18000], ["bilt", 135000, false, "", 115000]], "Amex doubles to Hilton: 67,500 rounds up to 68,000; short ones come after, nearest first");
  assert.deepEqual(sum(ways("wyndham", 15000, mine)).map((x) => [x[0], x[1], x[2]]), [["chase", 15000, true], ["cap1", 15000, true], ["citi", 15000, true], ["bilt", 15000, true]]);
  assert.equal(ways("iprefer", 10000, A(["tdc"], { citi: 40000 })).ways[0].send, 8000, "a Double Cash gets Citi's weaker 1.4: 7,143 rounds up to 8,000");
  assert.equal(ways("iprefer", 10000, A(["tse"], { citi: 40000 })).ways[0].send, 5000, "a Strata Elite gets 2");
  assert.equal(ways("wyndham", 10000, A(["tst"], { citi: 40000 })).ways[0].send, 15000, "Citi's 0.7 to Wyndham: 14,286 rounds up to 15,000");
  w = ways("marriott", 40000, A(["cfu"], { chase: 50000 }));
  assert.deepEqual([w.ways[0].why, w.ways[0].send, w.ways[0].ok], ["card", 0, null], "Freedom points can't be sent to hotels: it says what card is needed");
  w = ways("marriott", 40000, A([], {}));
  assert.deepEqual([w.ways.map((x) => x.bank), w.ways.every((x) => x.ok === null && x.have === 0), w.no], [["chase", "amex", "bilt"], true, ["cap1", "citi"]], "nothing saved yet: every route, and nothing about what you have");
  assert.equal(ways("hyatt", 500, mine).ways.find((x) => x.bank === "bilt").send, 2000, "Bilt's minimum is 2,000");
  assert.equal(ways("choice", 500, mine).ways.find((x) => x.bank === "cap1").send, 1000, "Capital One's minimum is 1,000");
  /* every bank, program and price, against the smallest amount found by trying each one */
  const all = A(Object.values(D.BANKS).flatMap((b) => b.cards.filter((c) => c.t !== "none").map((c) => c.id)), Object.fromEntries(D.BANKS.map((b) => [b.id, 9e6])));
  let n = 0;
  for (const prog of ["hyatt", "hilton", "marriott", "ihg", "choice", "wyndham", "iprefer"]) for (const pts of [500, 7777, 20000, 135000, 250000]) for (const x of ways(prog, pts, all).ways) {
    const b = D.BANK[x.bank]; let p = b.min; while (Math.floor(p * x.r + 1e-9) < pts) p += b.step;
    assert.equal(x.send, p, `${x.bank} to ${prog} for ${pts}`); n++;
  }
  assert.ok(n >= 90, "the loop checked too little");
  return n + " amounts";
});
await s.check("hotel rate table: every bank, program and card named in it exists", () => {
  const progs = ["hyatt", "hilton", "marriott", "ihg", "choice", "wyndham", "iprefer"];
  for (const [bank, row] of Object.entries(D.HOTEL)) {
    assert.ok(D.BANK[bank], "no such bank: " + bank);
    for (const [prog, spec] of Object.entries(row)) {
      assert.ok(progs.includes(prog), `${bank}: unknown hotel program ${prog}`);
      for (const [k, r] of Object.entries(typeof spec === "number" ? { x: spec } : spec)) { assert.ok(r > 0 && r <= 4, `${bank} ${prog} ${k}: odd rate ${r}`); if (typeof spec === "object") assert.ok(["full", "part"].includes(k) || D.BANK[bank].cards.some((c) => c.id === k), `${bank} ${prog}: no card or level ${k}`); }
    }
  }
  for (const k of Object.keys(D.HOTELNOTE)) { const [bank, prog] = k.split("|"); assert.ok(D.HOTEL[bank]?.[prog] != null, "a note for a route that isn't there: " + k); }
});
await s.check("how fresh the facts are: old only after their days, with a real date and sources for each block", async () => {
  D.FACTS.zz = { n: "Test facts", on: "2026-01-01", days: 30, src: "nowhere", holds: "BONUS" };
  try {
    const at = (day) => P.fact("zz", day);
    assert.deepEqual([at("2026-01-01").age, at("2026-01-31").age, at("2026-01-31").stale, at("2026-02-01").age, at("2026-02-01").stale], [0, 30, false, 31, true], "30 days is still fine; day 31 is old");
    assert.equal(at("2025-12-01").stale, false, "a date before the check can't be old");
    assert.ok(P.facts("2026-02-01").some((f) => f.key === "zz" && f.stale) && P.facts("2026-01-05").every((f) => f.key !== "zz" || !f.stale), "the list says which are old");
  } finally { delete D.FACTS.zz; }
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  for (const [k, f] of Object.entries(D.FACTS)) {
    assert.ok(iso.test(f.on) && Date.parse(f.on) <= Date.now() + 864e5, `${k}: its checked date isn't a real past day`);
    assert.ok(f.days > 0 && f.n && f.src, `${k} needs days, a name and its sources`);
    for (const name of f.holds.split(", ")) assert.ok(D[name] != null, `${k} says it holds ${name}, which isn't in data.js`);
  }
  const { report } = await import("../refresh.mjs"), names = Object.values(D.FACTS).map((f) => f.n), far = report("2999-01-01"), near = report("2000-01-01");
  assert.ok(names.every((x) => far.includes(x) && near.includes(x)), "the refresh list leaves a block out");
  assert.ok(far.includes(`${names.length} of ${names.length} are old`) && far.split("\n").filter((l) => l.startsWith("OLD")).length === names.length, "everything old far ahead");
  assert.ok(near.includes("Nothing is old yet") && !near.includes("OLD "), "nothing is old before the checks");
  assert.match(far, /pointshogger-refresh/, "the list says what to do next");
});
/* ---------- What a point is worth to you (Settings) ---------- */
await s.check("your own point value: 1.5 gives exactly the old answers, another value changes every cost and flips the verdict where it should", () => {
  for (const c of plans.slice(0, 1500)) {
    const same = P.plan(c.f, c.n, { ...c.a, cents: 1.5 }), set = P.plan(c.f, c.n, { ...c.a, set: { cents: 1.5 } });
    assert.deepEqual([same.verdict, same.ways.map((w) => w.cost)], [c.p.verdict, c.p.ways.map((w) => w.cost)], say(c, "1.5 given by hand differs from the default"));
    assert.deepEqual([set.verdict, P.rank(set)], [c.p.verdict, P.rank(c.p)], say(c, "1.5 saved in Settings differs from the default"));
  }
  let flips = 0;
  for (const c of plans) {
    const cents = 2.3, p = P.plan(c.f, c.n, { ...c.a, cents });
    for (const w of p.ways) {
      const fees = w.sends.reduce((t, x) => t + feeOf(x.bank, w.pid, x.pts), 0);
      assert.ok(Math.abs(w.cost - (usd({ taxes: w.taxes, cur: w.cur }) + fees + (w.points * cents) / 100)) < 1e-6, say(c, "cost at 2.3 cents a point"));
    }
    const b = p.best;
    if (b?.ok) { assert.equal(p.verdict, c.f.cash != null && c.f.cash * c.n < b.cost ? "cash" : "points", say(c, "verdict at 2.3 cents")); if (p.verdict !== c.p.verdict) flips++; }
  }
  /* worked by hand (Aeroplan, which has no made-up bonus here): 10,000 points and 1 cent of taxes is $150.01 at 1.5¢, $159.01 at 1.59¢ and $200.01 at 2¢,
     so a $160 cash price flips from points to cash between them */
  const f = { date: "2027-02-01", cash: 160, seats: 0, opts: [{ pid: "aeroplan", miles: 10000, taxes: 0.01, cur: "USD" }] }, a = { cards: ["csp"], points: { chase: 50000 }, miles: {} };
  assert.deepEqual([P.plan(f, 1, a).verdict, P.plan(f, 1, { ...a, cents: 2 }).verdict, P.plan(f, 1, { ...a, set: { cents: 2 } }).verdict, P.plan(f, 1, { ...a, cents: 1.59 }).verdict], ["points", "cash", "cash", "points"]);
  assert.ok(Math.abs(P.plan(f, 1, { ...a, cents: 2 }).best.cost - 200.01) < 1e-6, "10,000 points at 2¢ plus 1 cent of taxes");
  assert.deepEqual([P.worth({}), P.worth({ cents: 0.4 }), P.worth({ cents: 6 }), P.worth({ set: { cents: 2.2 } }), P.worth({ cents: 0.5 }), P.worth({ cents: 5 })], [1.5, 1.5, 1.5, 2.2, 0.5, 5]);
  assert.equal(P.POINT_CENTS, 1.5, "the default stays 1.5");
  return flips + " verdicts flipped at 2.3¢";
});

/* ---------- Two travelers, two wallets ---------- */
await s.check("two wallets: 2 seats paid by you, by them or one each, never counting a balance or a seat twice, and the cheapest is picked", () => {
  const rnd = random(57), fit = (f, o, k) => { const x = o.seats || f.seats; return !x || x >= k; };
  let n = 0, split = 0;
  for (let i = 0; i < 2500; i++) {
    const a = account(rnd), b = account(rnd), f = flight(rnd), d = P.duo(f, a, b), more = `\n${JSON.stringify({ a, b, f })}`;
    const pay2 = (w) => f.opts.some((o) => fit(f, o, 2) && canPay(w, o.pid, o.miles * 2));
    const each = f.opts.some((x, i) => f.opts.some((y, j) => fit(f, x, 1) && fit(f, y, 1) && (i !== j || fit(f, x, 2)) && canPay(a, x.pid, x.miles) && canPay(b, y.pid, y.miles)));
    assert.equal(!!d.best, pay2(a) || pay2(b) || each, "says it can pay when the sums say otherwise" + more);
    if (!d.best) continue;
    n++; if (d.best.how === "split") split++;
    const who = d.best.how === "split" ? [a, b] : [d.best.how === "a" ? a : b], seats = d.best.how === "split" ? 1 : 2;
    d.best.ways.forEach((w, k) => {
      const acct = who[k]; let got = w.own;
      assert.ok(w.ok && w.own <= (acct.miles[w.pid] || 0), "uses miles that wallet doesn't hold" + more);
      for (const x of w.sends) { assert.ok(x.pts <= (acct.points[x.bank] || 0) && rateOf(acct, x.bank, w.pid) > 0, "spends another wallet's points" + more); got += arrive(x.pts, rateOf(acct, x.bank, w.pid)); }
      assert.ok(got >= w.miles, "not enough miles arrive" + more);
      assert.ok(f.opts.some((o) => o.pid === w.pid && o.miles * seats === w.miles), "the miles aren't the price of " + seats + " seats" + more);
      const fees = w.sends.reduce((t, x) => t + feeOf(x.bank, w.pid, x.pts), 0);
      assert.ok(Math.abs(w.cost - (usd({ taxes: w.taxes, cur: w.cur }) + fees + w.points * 0.015)) < 1e-6, "cost" + more);
    });
    assert.ok(Math.abs(d.best.cost - d.best.ways.reduce((t, w) => t + w.cost, 0)) < 1e-6, "the total isn't the sum of its parts" + more);
    if (d.best.how === "split") {
      const at = (w) => f.opts.map((o, i) => (o.pid === w.pid && o.miles === w.miles ? i : -1)).filter((i) => i >= 0), [x, y] = d.best.ways;
      assert.ok(at(x).some((i) => at(y).some((j) => i !== j || fit(f, f.opts[i], 2))), "one seat each from an offer with only one seat" + more);
    }
    /* nothing cheaper among the other arrangements, worked out one offer at a time */
    const ok = (p) => p.ways.filter((w) => w.ok), alone = (w) => [].concat(...f.opts.map((o) => (fit(f, o, 1) ? ok(P.plan({ ...f, opts: [o] }, 1, w)).map((x) => ({ x, o })) : [])));
    const cands = [a, b].map((w) => P.plan(f, 2, w)).filter((p) => p.best?.ok && p.verdict !== "setup").map((p) => [p.best]);
    for (const x of alone(a)) for (const y of alone(b)) if (x.o !== y.o || fit(f, x.o, 2)) cands.push([x.x, y.x]);
    const unl = (l) => l.filter((w) => !(w.taxes != null && w.cur === "USD")).length, cost = (l) => l.reduce((t, w) => t + w.cost, 0);
    const least = Math.min(...cands.map(unl));
    assert.equal(unl(d.best.ways), least, "picked more unconfirmed taxes than needed" + more);
    for (const l of cands.filter((l) => unl(l) === least)) assert.ok(d.best.cost <= cost(l) + 0.5, `picked $${d.best.cost.toFixed(2)}, also had $${cost(l).toFixed(2)}` + more);
  }
  /* worked by hand: each of you has 10,000 Chase points, a seat is 10,000 Aeroplan miles (no made-up bonus) and $50: neither can pay both, one each costs 2 x ($50 + $150) */
  const f2 = (seats) => ({ date: "2027-02-01", cash: null, seats: 0, opts: [{ pid: "aeroplan", miles: 10000, taxes: 50, cur: "USD", seats }] });
  const me = { cards: ["csp"], points: { chase: 10000 }, miles: {} }, you = { cards: ["cip"], points: { chase: 10000 }, miles: {} };
  const two = P.duo(f2(2), me, you);
  assert.deepEqual([two.best.how, two.best.ways.map((w) => w.sends.map((x) => x.bank + " " + x.pts).join()), Math.round(two.best.cost * 100) / 100], ["split", ["chase 10000", "chase 10000"], 400]);
  assert.equal(P.duo(f2(1), me, you).verdict, "none", "the one seat left was counted for both of you");
  assert.equal(P.duo(f2(2), { ...me, points: { chase: 20000 } }, you).best.how, "a", "you can pay both: one booking is cheaper than or as cheap as two");
  assert.equal(P.duo({ ...f2(2), cash: 150 }, me, you).verdict, "cash", "$300 cash beats $400 in points");
  return `${n} pairs of wallets that can pay, ${split} split one seat each`;
});

/* ---------- Round trip by length of stay ---------- */
await s.check("length of stay: only the return days it allows, on every day of 3 years, and nothing allowed that the window didn't", () => {
  const ref = (s) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))), nights = (a, b) => Math.round((ref(b) - ref(a)) / 864e5);
  const plus = (s, k) => new Date(ref(s).getTime() + k * 864e5).toISOString().slice(0, 10);
  let n = 0;
  for (let i = 0; i < 1096; i += 5) {
    const d = plus("2026-01-01", i);
    for (const [min, max] of [[3, 5], [5, 10], [10, 14], [0, 1], [7, 7], [0, 180]]) for (const out of [{ date: d }, { date: d, arr: plus(d, 1) + "T06:10:00" }]) {
      const land = out.arr ? out.arr.slice(0, 10) : d, q = { d1: d, d2: plus(d, 20) };
      for (let k = -2; k < 30; k += 3) {
        const day = plus(land, k); n++;
        assert.equal(R.inStay(day, { min, max }, out), nights(land, day) >= min && nights(land, day) <= max, `${day}, landing ${land}, ${min} to ${max} nights`);
        assert.equal(R.inStay(day, { min, max }, null, q), nights(q.d1, day) >= min && nights(q.d2, day) <= max + 1, `${day}, no outbound yet, ${min} to ${max}`);
        assert.ok(R.inStay(day, null, out) && R.inStay(day, { k: "" }, out), "no stay picked hides nothing");
      }
    }
  }
  for (const bad of [{ min: 5, max: 3 }, { min: -1, max: 3 }, { min: 3, max: 200 }, {}, null, { min: "x", max: 4 }]) assert.equal(R.stayOf(bad), null, JSON.stringify(bad));
  assert.deepEqual(R.STAYS.map((x) => x[0]), ["", "3-5", "5-10", "10-14", "own"]);
  return n + " days";
});

/* ---------- Trip ideas: the whole trip's worth ---------- */
await s.check("a trip idea's worth: flights' cash and the stay's, less flight taxes, over all the points, judged against your own point value", async () => {
  const { tripWorth } = await import("../site/stays.js"), rnd = random(77), edges = [0.65, 0.9, 1.2, 1.5];
  for (let i = 0; i < 3000; i++) {
    const x = { cash: rnd.int(0, 3000), n: rnd.int(1, 4), taxes: rnd() < 0.2 ? 0 : rnd.int(0, 900), miles: rnd.int(10, 300) * 1000, stayCash: rnd() < 0.1 ? 0 : rnd.int(100, 4000), stayPts: rnd.int(0, 200) * 1000, cents: rnd.pick([0.5, 1, 1.5, 2, 3.7, 5]) };
    const got = tripWorth(x);
    if (!x.cash || !x.stayCash) { assert.equal(got, null, "a level without a cash price: " + JSON.stringify(x)); continue; }
    const cpp = Math.max(0, ((x.cash * x.n + x.stayCash - x.taxes) / (x.miles + x.stayPts)) * 100);
    let level = 0; for (const e of edges) if (cpp / x.cents >= e) level++;
    assert.ok(Math.abs(got.cpp - cpp) < 1e-9 && got.level === level, JSON.stringify({ x, got, cpp, level }));
  }
  /* by hand: $800 x 2 travelers + $600 stay - $200 taxes = $2,000 over 60,000 + 40,000 points = 2¢; at 1.5¢ that is 1.33 times, past 1.2: "Great" */
  assert.deepEqual(tripWorth({ cash: 800, n: 2, taxes: 200, miles: 60000, stayCash: 600, stayPts: 40000, cents: 1.5 }), { cpp: 2, level: 3 });
  assert.equal(tripWorth({ cash: 800, n: 2, taxes: 200, miles: 60000, stayCash: 600, stayPts: 40000, cents: 1.25 }).level, 4, "at 1.25¢ the same trip is Excellent");
});

/* ---------- Look up cash price ---------- */
await s.check("the “Look up cash price” link is a plain Google Flights search with the flight's route, day, cabin and travelers", () => {
  assert.equal(F.cashLink({ o: "LAX", d: "LHR", date: "2027-02-01", cab: "business" }, 2), "https://www.google.com/travel/flights?q=Flights%20from%20LAX%20to%20LHR%20on%202027-02-01%20one%20way%20business%202%20adults");
  assert.equal(F.cashLink({ o: "JFK", d: "NRT", date: "2027-03-15", cab: "premium" }, 1), "https://www.google.com/travel/flights?q=Flights%20from%20JFK%20to%20NRT%20on%202027-03-15%20one%20way%20premium%20economy%201%20adult");
  const odd = F.cashLink({ o: 'A&B"<', d: "C?D", date: "2027-01-01", cab: "economy" }, 1);
  assert.ok(odd.startsWith("https://www.google.com/travel/flights?q=Flights%20from%20A%26B%22%3C%20to%20C%3FD") && !/[&"<?]/.test(odd.split("?q=")[1]), "odd text gets through unescaped: " + odd);
});

/* ---------- Card deals ---------- */
await s.check("card deals: every card and bank is a real one, every item has its source, day read and plain dates", () => {
  const ids = new Set(D.BANKS.flatMap((b) => b.cards.map((c) => c.id))), day = /^\d{4}-\d\d-\d\d$/, seen = new Set();
  assert.ok(Array.isArray(D.DEALS) && D.DEALS.length, "no DEALS in site/data.js");
  for (const d of D.DEALS) {
    const name = d.c || d.bank + " to " + d.to;
    assert.ok(d.src && day.test(d.on) && Date.parse(d.on) <= Date.now() + 864e5, name + ": needs its source and the day it was read");
    assert.ok(!d.end || day.test(d.end), name + ": end date"); assert.ok(!d.from || day.test(d.from), name + ": start date"); assert.ok(!d.end || !d.from || d.from <= d.end, name + ": ends before it starts");
    if (d.c) {
      assert.ok(ids.has(d.c), "no such card in BANKS: " + d.c); assert.ok(!seen.has(d.c), d.c + " is listed twice"); seen.add(d.c);
      assert.ok(d.shut ? !d.o : d.o && d.s && /^\$\d/.test(d.fee), d.c + ": an offer needs its words, spend and annual fee (or shut, with none)");
    } else {
      assert.ok(D.BANK[d.bank], "no such bank: " + d.bank); assert.ok(d.to && d.x > 0 && d.x <= 1, name + ": program and size");
      assert.ok(!d.pid || (D.PROG[d.pid] && D.TRANSFERS[d.bank][d.pid]), name + ": the app's program " + d.pid + " doesn't take " + d.bank + " points");
    }
  }
  assert.equal(D.FACTS.deals?.holds, "DEALS"); assert.equal(D.FACTS.deals.days, 14);
  return D.DEALS.length + " deals";
});
for (const x of REAL) if (x.until < R.today()) s.warn("A transfer bonus has ended and can be removed", `${x.bank} to ${x.pid} (ended ${x.until})`);
for (const f of P.facts()) if (f.stale) s.warn(`${f.n} may be out of date (checked ${f.on}, old after ${f.days} days)`, "Run node refresh.mjs, then follow claude-skills/pointshogger-refresh.");
await s.check("places sort by points, day, taxes or name, with no price and unconfirmed taxes last", () => {
  const l = [{ c: "B", v: 20, date: "2027-02-01", tax: 5 }, { c: "A", v: 30, date: "2027-01-01", tax: null }, { c: "D", v: 1e9, date: "9999", tax: null }, { c: "C", v: 10, date: "2027-03-01", tax: 90 }];
  const by = (k) => [...l].sort(R.placeOrder(k)).map((x) => x.c).join("");
  assert.deepEqual(["pts", "date", "tax", "name", undefined, "nonsense"].map(by), ["CBAD", "ABCD", "BCAD", "ABCD", "CBAD", "CBAD"]);
});
await s.check("every city has a flag, of the right country, drawn from plain colours", () => {
  assert.deepEqual(Object.keys(D.CITY).filter((c) => !G.flag(c)), [], "cities with no flag");
  for (const [city, code] of [["London", "GB"], ["Paris", "FR"], ["New York", "US"], ["Toronto", "CA"], ["Tokyo", "JP"], ["Doha", "QA"], ["Sydney", "AU"], ["Karachi", "PK"]]) assert.equal(G.countryOf(city), code, city);
  for (const c of Object.keys(D.CITY)) { const f = G.flag(c); assert.ok(f.startsWith('<svg class="flag"') && f.includes('aria-hidden="true"') && !/undefined|NaN/.test(f), c + ": " + f); }
  assert.equal(G.flag("Nowhere"), ""); assert.equal(G.flag(undefined), "");
  return Object.keys(D.CITY).length + " cities";
});
await s.check("hotel distances are straight-line miles, and a stay with no place on the map has none", async () => {
  const { milesFrom, milesText } = await import("../site/stays.js"), spot = { lat: 51.5007, lng: -0.1246 };
  assert.ok(Math.abs(milesFrom({ lat: 48.8584, lng: 2.2945 }, spot) - 211.6) < 2, "London to Paris is about 212 miles");
  assert.equal(milesFrom(spot, spot), 0);
  const rnd = random(5), r = (d) => d * Math.PI / 180;
  for (let i = 0; i < 2000; i++) {
    const a = { lat: rnd() * 140 - 70, lng: rnd() * 360 - 180 }, b = { lat: rnd() * 140 - 70, lng: rnd() * 360 - 180 };
    const other = 3958.8 * Math.acos(Math.min(1, Math.max(-1, Math.sin(r(a.lat)) * Math.sin(r(b.lat)) + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.cos(r(a.lng - b.lng)))));
    assert.ok(Math.abs(milesFrom(a, b) - other) < 0.5, JSON.stringify([a, b]));
  }
  assert.deepEqual([milesFrom({ lat: null, lng: null }, spot), milesFrom({ lat: 1, lng: 1 }, null)], [null, null]);
  assert.deepEqual([0.04, 0.34, 9.96, 12.4].map(milesText), ["under 0.1 mi", "0.3 mi", "10.0 mi", "12 mi"]);
});
await s.check("hotel nights: green, grey and amber follow the flight calendar's rule, and a whole stay comes from a night's average", async () => {
  const { nightLevels, nightPlace, whole } = await import("../site/stays.js"), rnd = random(11);
  for (let i = 0; i < 500; i++) {
    const nights = Array.from({ length: Math.floor(rnd() * 28) }, (_, k) => ({ date: "2027-03-" + String(k + 1).padStart(2, "0"), pts: rnd() < 0.2 ? 0 : 1000 * (5 + Math.floor(rnd() * 40)) }));
    const have = nights.filter((n) => n.pts), sorted = have.map((n) => n.pts).sort((a, b) => a - b), mid = sorted[Math.floor(sorted.length / 2)], lv = nightLevels(nights);
    assert.deepEqual(Object.keys(lv), have.map((n) => n.date));
    for (const n of have) assert.equal(lv[n.date], sorted.length < 4 ? "b" : n.pts <= mid * 0.88 ? "a" : n.pts <= mid * 1.1 ? "b" : "c", n.pts + " of " + sorted);
    if (!have.length) continue;
    const low = nightPlace(nights, sorted[0]), high = nightPlace(nights, sorted.at(-1));
    if (sorted.length < 7) assert.deepEqual([low, high], [null, null]);
    else { assert.ok(low.at <= high.at && low.at > 0 && high.at < 1, sorted.join()); if (sorted[0] * 2 < sorted.at(-1) && sorted.filter((x) => x === sorted[0]).length === 1) assert.equal(low.word, "Cheap"); }
  }
  /* rooms.aero's number is a night's average cut to whole points (a real 3-night answer: 18,666): the stay is that times the nights, a shortfall under the nights rounded back up */
  assert.deepEqual([whole(15000, 3), whole(18666, 3), whole(18666, 1), whole(9000, 5), whole(12499, 4)], [45000, 56000, 18666, 45000, 49996], "a stay's points");
});
await s.check("every city has a photo on the kept list, with who made it, its licence and its page, all from Wikimedia", async () => {
  const { CITY_PHOTOS } = await import("../city-photos.js");
  assert.deepEqual(Object.keys(D.CITY).filter((c) => !CITY_PHOTOS[c]), [], "cities with no photo");
  for (const [city, [img, by, license, page, more]] of Object.entries(CITY_PHOTOS)) {
    assert.ok(D.CITY[city], city + " isn't one of the app's cities");
    assert.match(img, /^https:\/\/(thumb|upload)\.wikimedia\.org\/[^?\s"'<>]+$/, city);
    assert.match(page, /^https:\/\/(commons\.wikimedia|en\.wikipedia)\.org\/wiki\/File:[^\s"'<>]+$/, city);
    assert.ok(by && license && more === undefined, city);
  }
  return Object.keys(CITY_PHOTOS).length + " photos";
});
/* the owner typed "washington dc" and got Arlington: nothing matched, so the words went to rooms.aero unread (Dec 8). Flights and hotels share these rules */
await s.check("typed places: nicknames, a city with more words after it, a near miss, and the words hotels search by", async () => {
  const { NICK, STAY_WORDS, cityFor, nearMiss, stayWords } = await import("../site/places.js");
  for (const [n, c] of Object.entries(NICK)) assert.ok(D.CITY[c], `${n} is a nickname for ${c}, which isn't a city`);
  for (const c of Object.keys(STAY_WORDS)) assert.ok(D.CITY[c], c + " isn't a city");
  for (const [t, c] of [["washington dc", "Washington"], ["Washington, D.C.", "Washington"], ["DC", "Washington"], ["nyc", "New York"], ["New York City", "New York"], ["new york, ny", "New York"], ["la", "Los Angeles"], ["sf", "San Francisco"], ["San Francisco CA", "San Francisco"], ["vegas", "Las Vegas"], ["Paris, France", "Paris"]]) assert.equal(cityFor(t)[0], c, t);
  for (const t of ["", "x", "zzzz", "paris", "Washington", "Amalfi coast"]) assert.deepEqual(cityFor(t), [], "read as a city: " + t);
  for (const [t, c] of [["washingtn", "Washington"], ["pariss", "Paris"], ["tokio", "Tokyo"], ["washingtn dc", "Washington"], ["londen", "London"]]) assert.equal(nearMiss(t)[0], c, t);
  for (const t of ["london", "Paris", "xqzvk", "ab", ""]) assert.deepEqual(nearMiss(t), [], "a miss offered for " + t);
  assert.ok(nearMiss("san").length <= 3);
  assert.equal(stayWords("Washington"), "Washington, DC"); assert.equal(stayWords("Paris"), "Paris"); assert.equal(stayWords("constructor"), "constructor");
});
s.done();
