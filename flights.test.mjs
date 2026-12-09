// Checks how seats.aero's answers are read. Run: node flights.test.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";

globalThis.PointsHoggerData = createRequire(import.meta.url)("./site/data.js");
const { offers, flights, tax, sane, pidOf, sourceOf, clock, later, partOfDay, hours, taxWords, plusTax, bookLinks, seatCheck, checkProblem, legsOf, askFor, programs } = await import("./site/flights.js");

// taxes: cents in the ticket's own money; 0 means unknown
assert.deepEqual(tax(560, "USD"), { taxes: 5.6, approx: false });
assert.deepEqual(tax(10000, "GBP"), { taxes: 133, approx: true });
assert.deepEqual(tax(0, "USD"), { taxes: null, approx: false });
assert.deepEqual(tax(500, "XYZ"), { taxes: null, approx: false });

// impossible prices are dropped
assert.ok(!sane(92, 5700)); assert.ok(!sane(999, 100)); assert.ok(!sane(3e6, 100)); assert.ok(!sane(NaN, 100));
assert.ok(sane(9000, 5456)); assert.ok(sane(4500, 370));

assert.equal(pidOf("virginatlantic"), "virgin"); assert.equal(pidOf("united"), "united"); assert.equal(sourceOf("virgin"), "virginatlantic");

const row = (extra) => ({ ID: "row1", Source: "virginatlantic", Date: "2027-01-10", UpdatedAt: "2026-12-03T10:00:00Z", TaxesCurrency: "USD",
  Route: { OriginAirport: "LAX", DestinationAirport: "LHR", Distance: 5456 }, ...extra });
// one stop and nonstop at different prices become two lines
let o = offers([row({ YAvailable: true, YMileageCost: "9000", YDirectMileageCost: 12000, YTotalTaxes: 15900, YDirectTotalTaxes: 16000, YRemainingSeats: 3, YAirlines: "VS", YDirectAirlines: "VS" })]);
assert.deepEqual(o.map((x) => [x.cab, x.miles, x.stop, x.taxes, x.seats, x.pid]), [["economy", 9000, 1, 159, 3, "virgin"], ["economy", 12000, 0, 160, null, "virgin"]]);
// same price both ways is one nonstop line
o = offers([row({ JAvailable: true, JMileageCost: 57500, JDirectMileageCost: 57500 })]);
assert.deepEqual(o.map((x) => [x.cab, x.miles, x.stop]), [["business", 57500, 0]]);
// not available, mistake prices, unknown programs and undated rows are left out
assert.equal(offers([row({ YAvailable: false, YMileageCost: 9000 }), row({ YAvailable: true, YMileageCost: 92 }), row({ Source: "nosuch", YAvailable: true, YMileageCost: 9000 }), row({ Date: "", YAvailable: true, YMileageCost: 9000 })]).length, 0);
// "include high prices" reads the unfiltered columns
assert.equal(offers([row({ YAvailable: false, YAvailableRaw: true, YMileageCostRaw: 90000 })], true)[0].miles, 90000);

const trip = (x) => ({ Cabin: "economy", MileageCost: 9000, TotalTaxes: 15900, FlightNumbers: "VS24", DepartsAt: "2027-01-10T22:05:00Z", ArrivesAt: "2027-01-11T16:30:00Z", TotalDuration: 625, Stops: 0, Carriers: "VS", ...x });
let f = flights([row({ AvailabilityTrips: [trip(), trip({ MileageCost: 8000 }), trip({ Cabin: "nosuch" }), trip({ MileageCost: 5 })] }),
  row({ ID: "row2", Source: "flyingblue", AvailabilityTrips: [trip({ MileageCost: 38000 })] })]);
// the same real flight is one line, with each program's lowest price
assert.equal(f.length, 1);
assert.deepEqual(f[0].opts.map((x) => [x.id, x.miles]), [["row1", 8000], ["row2", 38000]]);
assert.deepEqual([f[0].o, f[0].d, f[0].mins, f[0].stop], ["LAX", "LHR", 625, 0]);

assert.equal(clock("2027-01-10T22:05:00Z"), "10:05 PM"); assert.equal(clock("2027-01-10T00:09:00Z"), "12:09 AM");
assert.equal(later("2027-01-10T22:05", "2027-01-11T16:30"), 1);
assert.equal(partOfDay("2027-01-10T22:05"), "evening"); assert.equal(partOfDay("2027-01-10T03:00"), "evening");
assert.equal(partOfDay("2027-01-10T05:00"), "morning"); assert.equal(partOfDay("2027-01-10T12:00"), "afternoon"); assert.equal(partOfDay("2027-01-10T18:00"), "evening");
assert.equal(hours(625), "10h 25m"); assert.equal(hours(null), "");

// taxes in words
assert.equal(plusTax({ taxes: 159 }), " + $159"); assert.equal(plusTax({ taxes: 133, approx: true }), " + about $133");
assert.equal(plusTax({ taxes: null }), ", taxes not confirmed"); assert.equal(taxWords({ taxes: null, fees: 12 }), "taxes not confirmed, plus a $12 transfer fee");
assert.equal(taxWords({ taxes: 100, fees: 12 }), "$112");

// booking links come from outside: only ordinary https addresses get through
const link = (l, extra) => ({ label: "Book via X", link: l, primary: false, ...extra });
const got = bookLinks({ booking_links: [
  link("https://www.delta.com/flightsearch?x=1", { label: "Book via Delta SkyMiles" }),
  link("https://www.virginatlantic.com/flights?a=b", { label: "Book via Virgin Atlantic", primary: true }),
  link("http://example.com"), link("javascript:alert(1)"), link("JavaScript:https://x.com"), link("data:text/html,hi"), link("//example.com/x"), link("/relative"),
  link(" https://example.com"), link("https:example.com"), link("https://user:pw@example.com/"), link("https://"), link(null), link(42), null,
  link("https://www.delta.com/flightsearch?x=1"),
] });
assert.deepEqual(got.map((x) => [x.label, x.site, x.primary]), [["Book via Virgin Atlantic", "virginatlantic.com", true], ["Book via Delta SkyMiles", "delta.com", false]]);
assert.ok(got.every((x) => x.url.startsWith("https://")));
assert.deepEqual(bookLinks({ booking_links: [{ link: "https://wwws.airfrance.us/search" }] }).map((x) => [x.label, x.site]), [["Book on airfrance.us", "airfrance.us"]]);
// quotes and tags in an address come out encoded, and a long label is cut
const odd = bookLinks({ booking_links: [{ label: "y".repeat(200), link: 'https://example.com/"><script>' }] })[0];
assert.ok(!/[<>"]/.test(odd.url)); assert.equal(odd.label.length, 80);
assert.equal(bookLinks({ booking_links: Array.from({ length: 20 }, (_, i) => link("https://example.com/" + i)) }).length, 6);
for (const bad of [null, {}, { booking_links: "https://x.com" }]) assert.deepEqual(bookLinks(bad), []);

// two airlines' links didn't get there as seats.aero sends them, so they are put right (tried on their sites, Dec 5, 2026)
{
  const fl = { Cabin: "business", OriginAirport: "LHR", DestinationAirport: "LAX", DepartsAt: "2027-01-11T08:05:00Z" };
  const home = { label: "Book via Qatar Airways Privilege Club", link: "https://www.qatarairways.com/en/homepage.html", primary: true };
  const at = (answer, how) => new URL(bookLinks(answer, how)[0].url);
  const u = at({ data: [fl], booking_links: [home] }, { cab: "business", n: 2 });
  assert.equal(u.origin + u.pathname, "https://booking.qatarairways.com/nsp/views/showBooking.action");
  assert.deepEqual(["fromStation", "toStation", "departing", "bookingClass", "adults", "qmilesFlow", "tripType"].map((k) => u.searchParams.get(k)), ["LHR", "LAX", "2027-01-11", "B", "2", "true", "O"]);
  assert.equal(at({ data: [fl], booking_links: [home] }, { cab: "economy" }).searchParams.get("bookingClass"), "E");
  // no flight to build it from, or flights that disagree: the link is left as it came
  for (const data of [[], [{ ...fl, OriginAirport: "x&y" }], [{ ...fl, DepartsAt: "soon" }], [fl, { ...fl, DestinationAirport: "SFO" }]]) assert.equal(at({ data, booking_links: [home] }).href, home.link);
  // Qantas reads the date as midnight in London: west of there it showed the day before
  const q = { link: "https://www.qantas.com/?departureAirportCode=JFK&departureDate=2027-12-31&usePoints=true" };
  assert.equal(at({ booking_links: [q] }, { west: () => true }).searchParams.get("departureDate"), "2028-01-01");
  assert.equal(at({ booking_links: [q] }, { west: () => false }).searchParams.get("departureDate"), "2027-12-31");
  // other sites are never touched
  const other = "https://www.delta.com/flightsearch/search?departureDate=2027-01-10";
  assert.equal(at({ data: [fl], booking_links: [{ link: other }] }, { west: () => true }).href, other);
}

// checking a seat again, for everyone traveling
const t = (x) => ({ Cabin: "economy", FlightNumbers: "VS24", MileageCost: 9000, RemainingSeats: 4, ...x }), me = { cab: "economy", nums: "VS24" };
assert.deepEqual(seatCheck({ data: [t(), t({ MileageCost: 8000, Cabin: "business" }), t({ MileageCost: 1000, FlightNumbers: "VS8" })] }, me, 2), { miles: 9000 });
assert.deepEqual(seatCheck({ data: [t({ RemainingSeats: 1 })] }, me, 2), { seats: 1 });
assert.deepEqual(seatCheck({ data: [t({ RemainingSeats: 1 }), t({ RemainingSeats: 5, MileageCost: 12000 })] }, me, 2), { miles: 12000 });
assert.deepEqual(seatCheck({ data: [t({ RemainingSeats: 0 })] }, me, 2), { miles: 9000 }); // 0 means not given
assert.deepEqual(seatCheck({ data: [] }, me, 1), { gone: true }); assert.deepEqual(seatCheck({}, me, 1), { gone: true });

// a seat check only confirms when seats.aero really looked
assert.equal(checkProblem("succeeded"), null); assert.equal(checkProblem("fresh"), null);
for (const x of ["failed", "skipped_outage", "not_refreshable", "not_found", "insufficient_quota", "queued", "something new", undefined]) assert.ok(checkProblem(x), String(x));

assert.match(checkProblem("processing"), /still checking/);

// each leg of a connection, in order, with the wait before it
const seg = (Order, OriginAirport, DestinationAirport, DepartsAt, ArrivesAt, more) => ({ Order, OriginAirport, DestinationAirport, DepartsAt, ArrivesAt, ...more });
const two = { Cabin: "business", FlightNumbers: "QR1, QR2", DepartsAt: "2027-01-08T20:00:00Z", AvailabilitySegments: [
  seg(1, "DOH", "BKK", "2027-01-09T19:15:00Z", "2027-01-10T06:00:00Z", { Cabin: "Economy", Duration: 405, AircraftCode: "77W" }),
  seg(0, "JFK", "DOH", "2027-01-08T20:00:00Z", "2027-01-09T17:00:00Z", { Cabin: "business", Duration: 780, FlightNumber: "QR1", AircraftName: "Airbus A350" })] };
const flight = { cab: "business", nums: "QR1, QR2", dep: "2027-01-08T20:00:00Z" };
const legs = legsOf({ data: [two] }, flight);
assert.deepEqual(legs.map((l) => [l.o, l.d, l.wait, l.mins, l.plane, l.cab, l.landed]), [["JFK", "DOH", null, 780, "Airbus A350", "business", null], ["DOH", "BKK", 135, 405, "77W", "economy", null]]);
two.AvailabilitySegments[0].OriginAirport = "DIA"; assert.equal(legsOf({ data: [two] }, flight)[1].landed, "DOH");
assert.deepEqual(legsOf({ data: [two] }, { ...flight, dep: "2027-01-09T20:00:00Z" }), []); assert.deepEqual(legsOf({}, flight), []);

// the filters seats.aero can apply itself
assert.equal(askFor({}, "economy"), null); assert.equal(askFor({ pts: 50000, stops: 1, dep: "morning" }, "economy"), null);
assert.deepEqual(askFor({ stops: 0 }, "business"), { nonstop: "1", cabin: "business" });
assert.deepEqual(askFor({ airs: ["Delta", "United"], progs: ["virgin", "delta"] }, "first"), { carriers: "DL,UA", sources: "delta,virginatlantic", cabin: "first" });
assert.ok(programs().includes("virgin") && programs().includes("aa") && programs().length > 15);
// airlines met in real seats.aero answers show by name, not as a bare code such as "2L"
assert.deepEqual("2L YU RV ZH WK NQ HO LY VY".split(" ").filter((c) => !globalThis.PointsHoggerData.AIRNAME[c]), []);

console.log("flights: all good");
