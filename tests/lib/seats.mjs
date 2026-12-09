// A pretend seats.aero with hand-written flights, so every number on screen can be worked out in advance.
// Dates count from today, so the tests never go out of date. It costs no real searches.
import http from "node:http";
import { FAKE_KEY, freePort } from "./copy.mjs";

const pad = (n) => String(n).padStart(2, "0");
export const day = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const at = (n, time) => `${day(n)}T${time}:00Z`;
const MILES = { LHR: 5456, CDG: 5660, FRA: 5790, JFK: 2475, YYZ: 2170, NRT: 5450 };
const CAB = { economy: "Y", premium: "W", business: "J", first: "F" };

/* cabins: { Y: [miles, taxes in cents, seats, airline codes, "direct" when a nonstop sells at that price] } */
function row(id, source, from, to, when, cabins, { cur = "USD", old = 0, trips = [], perks = null } = {}) {
  const r = { ID: (id + "AAAAAAAAAAAAAAAA").slice(0, 16), Source: source, Date: day(when), TaxesCurrency: cur, UpdatedAt: new Date(Date.now() - (old ? old * 864e5 : 2 * 36e5)).toISOString(),
    Route: { OriginAirport: from, DestinationAirport: to, Distance: MILES[to] ?? MILES[from] } };
  for (const [c, [miles, taxes, seats, air, direct]] of Object.entries(cabins)) {
    Object.assign(r, { [c + "Available"]: true, [c + "MileageCost"]: String(miles), [c + "TotalTaxes"]: taxes, [c + "RemainingSeats"]: seats, [c + "Airlines"]: air });
    if (direct) Object.assign(r, { [c + "DirectMileageCost"]: miles, [c + "DirectTotalTaxes"]: taxes, [c + "DirectRemainingSeats"]: seats, [c + "DirectAirlines"]: air });
  }
  /* cheaper prices for card holders: seats.aero sends them on the row and on each trip. perks: name -> economy miles */
  if (perks) r.OptionalPricing = Object.fromEntries(Object.entries(perks).map(([k, m]) => [k, { Y: m, YTaxes: cabins.Y[1], YSeats: cabins.Y[2] }]));
  r.trips = trips.map((t) => {
    const cab = t.cab ?? "economy", [miles, taxes, seats, air] = cabins[CAB[cab]], legs = t.legs;
    return { Cabin: cab, MileageCost: miles, TotalTaxes: taxes, RemainingSeats: seats, Carriers: air, FlightNumbers: legs.map((l) => l[0]).join(", "), TaxesCurrency: cur,
      ...(perks && cab === "economy" && { OptionalPrices: Object.fromEntries(Object.entries(perks).map(([k, m]) => [k, { MileageCost: m, Filtered: false }])) }),
      OriginAirport: from, DestinationAirport: to, DepartsAt: legs[0][3], ArrivesAt: legs.at(-1)[4], TotalDuration: t.mins, Stops: legs.length - 1, Connections: legs.slice(1).map((l) => l[1]), Aircraft: ["Airbus A350"],
      AvailabilitySegments: legs.map(([num, a, b, dep, arr], i) => ({ Order: i, FlightNumber: num, OriginAirport: a, DestinationAirport: b, DepartsAt: dep, ArrivesAt: arr, Duration: 300, AircraftName: "Airbus A350", Cabin: cab })) };
  });
  return r;
}
const one = (num, a, b, n, dep, m, arr) => [num, a, b, at(n, dep), at(m, arr)];

/* with "include high prices" seats.aero also fills a second set of columns ending in Raw */
const unfiltered = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => /^[YWJF][A-Z]/.test(k)).map(([k, v]) => [k + "Raw", v]));

export function world() {
  return [
    row("vsout", "virginatlantic", "LAX", "LHR", 10, { Y: [12000, 15900, 4, "VS", 1], J: [47500, 56000, 2, "VS", 1] }, { trips: [
      { mins: 625, legs: [one("VS24", "LAX", "LHR", 10, "22:05", 11, "16:30")] }, { cab: "business", mins: 625, legs: [one("VS24", "LAX", "LHR", 10, "22:05", 11, "16:30")] }] }),
    row("fbout", "flyingblue", "LAX", "LHR", 10, { Y: [20000, 9860, 6, "AF"] }, { trips: [{ mins: 810, legs: [one("AF65", "LAX", "CDG", 10, "15:30", 11, "10:20"), one("AF1680", "CDG", "LHR", 11, "12:35", 11, "13:05")] }] }),
    row("uaout", "united", "LAX", "LHR", 12, { Y: [30000, 560, 1, "UA", 1] }, { perks: { UACARD: 27000, UAELITECARD: 25500 }, trips: [{ mins: 630, legs: [one("UA934", "LAX", "LHR", 12, "06:15", 13, "00:45")] }] }),
    row("aaold", "american", "LAX", "LHR", 15, { Y: [22500, 560, 3, "AA", 1] }, { old: 40, trips: [{ mins: 630, legs: [one("AA136", "LAX", "LHR", 15, "13:10", 16, "07:40")] }] }),
    row("qrout", "qatar", "LAX", "LHR", 20, { Y: [35000, 0, 2, "QR"] }, { trips: [{ mins: 1500, legs: [one("QR740", "LAX", "DOH", 20, "16:00", 21, "19:00"), one("QR3", "DOH", "LHR", 22, "01:00", 22, "06:00")] }] }),
    row("etout", "ethiopian", "LAX", "LHR", 22, { Y: [50000, 560, 5, "ET"] }, { trips: [{ mins: 1600, legs: [one("ET505", "LAX", "ADD", 22, "09:00", 23, "12:00"), one("ET710", "ADD", "LHR", 23, "23:00", 24, "05:00")] }] }),
    row("acout", "aeroplan", "LAX", "LHR", 25, { Y: [40000, 10000, 5, "AC", 1] }, { cur: "CAD", trips: [{ mins: 640, legs: [one("AC780", "LAX", "LHR", 25, "18:00", 26, "12:40")] }] }),
    row("junk", "delta", "LAX", "LHR", 10, { Y: [92, 560, 9, "DL", 1] }),
    row("strange", "nosuchprogram", "LAX", "LHR", 10, { Y: [9000, 560, 9, "ZZ", 1] }),

    row("aaback", "american", "LHR", "LAX", 11, { Y: [9000, 560, 4, "AA", 1] }, { trips: [{ mins: 690, legs: [one("AA137", "LHR", "LAX", 11, "08:00", 11, "11:30")] }] }),
    row("vsback", "virginatlantic", "LHR", "LAX", 17, { Y: [15000, 20000, 4, "VS", 1] }, { trips: [{ mins: 680, legs: [one("VS7", "LHR", "LAX", 17, "11:00", 17, "14:20")] }] }),
    row("fbback", "flyingblue", "LHR", "LAX", 19, { Y: [24000, 11000, 4, "AF"] }, { trips: [{ mins: 900, legs: [one("AF1081", "LHR", "CDG", 19, "07:00", 19, "09:20"), one("AF66", "CDG", "LAX", 19, "13:00", 19, "15:30")] }] }),

    row("fbpar", "flyingblue", "LAX", "CDG", 14, { Y: [18000, 9860, 4, "AF", 1] }, { trips: [{ mins: 655, legs: [one("AF77", "LAX", "CDG", 14, "17:00", 15, "12:55")] }] }),
    row("acfra", "aeroplan", "LAX", "FRA", 16, { Y: [35000, 560, 4, "LH", 1] }, { trips: [{ mins: 660, legs: [one("LH457", "LAX", "FRA", 16, "15:00", 17, "11:00")] }] }),
    row("uajfk", "united", "LAX", "JFK", 11, { Y: [7500, 560, 4, "UA", 1] }, { trips: [{ mins: 320, legs: [one("UA1", "LAX", "JFK", 11, "07:00", 11, "15:20")] }] }),
    row("dljfk", "delta", "LAX", "JFK", 13, { Y: [9000, 560, 9, "DL", 1] }, { trips: Array.from({ length: 14 }, (_, i) => ({ mins: 315 + i, legs: [one("DL" + (100 + i), "LAX", "JFK", 13, pad(6 + i) + ":00", 13, pad(6 + i) + ":45")] })) }),
    row("acyyz", "aeroplan", "LAX", "YYZ", 18, { Y: [8500, 3000, 4, "AC", 1] }, { cur: "CAD", trips: [{ mins: 285, legs: [one("AC792", "LAX", "YYZ", 18, "09:00", 18, "16:45")] }] }),
  ];
}
export const REACH = { "from=LAX": [{ airport: "DOH", economy: 40000 }, { airport: "ADD", economy: 55000 }], "to=LUN": [{ airport: "DOH", economy: 30000 }, { airport: "ADD", economy: 20000 }, { airport: "JNB", economy: 10000 }] };

/* where each pretend hotel is, and its picture (.invalid addresses never load, so nothing leaves this computer). h7 has no position; h5's picture isn't https */
const spotAt = (latitude, longitude, image_url, address = "1 Test Street") => ({ latitude, longitude, image_url, address });
const WHERE = { h1: spotAt(37.789, -122.407, "https://img.hotels.invalid/h1.jpg", "345 Stockton St"), h2: spotAt(37.806, -122.44, "https://img.hotels.invalid/h2.jpg"), h3: spotAt(37.765, -122.385, "https://img.hotels.invalid/h3.jpg"),
  h4: spotAt(37.752, -122.448, "https://img.hotels.invalid/h4.jpg"), h5: spotAt(37.806, -122.386, "http://img.hotels.invalid/h5.jpg"), h6: spotAt(37.762, -122.416, "https://img.hotels.invalid/h6.jpg") };
/* one hotel's single nights: cheap, usual and high by the day, one day in 11 with nothing, as rooms.aero's /availability sends them */
export const nightCost = (date) => { const n = Math.round(Date.parse(date) / 864e5); return n % 11 === 0 ? 0 : [6500, 6500, 5000, 6500, 9000][n % 5]; };
function nights(q) {
  const out = [];
  for (let d = new Date(q.get("start_date") + "T12:00:00Z"); d.toISOString().slice(0, 10) <= q.get("end_date"); d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10), cost = nightCost(date), id = q.get("hotel_id");
    out.push({ id: "av-" + id + "-" + date, hotel_id: id, arrival_date: date, num_nights: Number(q.get("nights")), cash_currency_code: "USD", standard_award_available: cost > 0, standard_award_cost: cost, standard_cash_cost: 19000,
      suite_award_available: false, suite_award_cost: 0, last_checked_at: new Date(Date.now() - 36e5).toISOString() });
  }
  return { data: out, count: out.length, has_more: false };
}
const ROOMLIST = [{ name: "Junior Suite", suite: true, award_cost: 13000, image_url: "" }, { name: "1 King Bed", suite: false, award_cost: 6500, image_url: "https://img.hotels.invalid/room1.jpg" }, { name: "<b>Odd</b> Room", suite: false, accessible: true, award_cost: 7000, image_url: "javascript:alert(1)" }];

/* a hotel result as rooms.aero's search really sends it: points and cash are a NIGHT's average, cut to whole points (18666 for 56,000 over 3 nights), whatever its
   docs say. The numbers passed in here are the whole 3-night stay */
const stay = (id, source, brand, name, cat, pts, cash, cpp) => ({ hotel: { id, source, program: source, name, brand, award_category: cat, city: "San Francisco", state: "CA", country: "US", last_checked_at: new Date(Date.now() - 36e5).toISOString(), ...WHERE[id] },
  lowest_award_standard: Math.floor(pts / 3), lowest_award_suite: 0, lowest_cash_standard: cash / 3, lowest_cash_suite: 0, currency_code: "USD", standard_date: day(40), standard_nights: 3, cpp });

/* what a test can change while it runs: fail (a status to answer with), cut (say there is more), seat (what a seat check says), price (row id start -> new miles), gone (row id start) */
export async function startSeats() {
  const port = await freePort(), s = { url: `http://127.0.0.1:${port}`, log: [], left: 990, fail: 0, cut: false, seat: "succeeded", price: {}, gone: "", rows: world(),
    hotels: [
      stay("h1", "hyatt", "grand", "Grand Hyatt San Francisco", "6", 20000, 57000, 2.85),
      stay("h2", "hyatt", "park", "Park Hyatt San Francisco", "8", 90000, 180000, 2.0),
      stay("h3", "hilton", "HI", "Hilton San Francisco Union Square", "", 135000, 54000, 0.4),
      stay("h4", "hilton", "HP", "Hampton Inn San Francisco", "", 60000, 30000, 0.5),
      stay("h5", "wyndham", "SE", "Super 8 San Francisco", "1", 15000, 11250, 0.75),
      stay("h6", "marriott", "MC", "Courtyard San Francisco", "", 75000, 60000, 0.8),
      stay("h7", "ihg", "", "Mystery Lodge <b>x</b>", "", 40000, 0, 0)],
    alerts: [{ ID: "al1", Type: "award", CreatedAt: new Date().toISOString(), OriginAirport: "LAX", DestinationAirport: "LHR", Channel: "email", DateFrom: day(30), DateTo: day(40), AnyDate: false, Paused: false, Source: "virginatlantic", Nickname: "<b>Summer</b> trip", Cabins: ["business"], MaxPoints: 80000, DirectOnly: true },
      { ID: "al2", Type: "award", CreatedAt: new Date().toISOString(), OriginAirport: "JFK", DestinationAirport: "NRT", Channel: "", DateFrom: "", DateTo: "", AnyDate: true, Paused: true, Cabins: ["economy", "premium"] }] };
  const priced = (r) => {
    const miles = s.price[r.ID.replace(/A+$/, "")]; if (!miles) return r;
    return { ...r, YMileageCost: String(miles), ...(r.YDirectMileageCost && { YDirectMileageCost: miles }), trips: r.trips.map((t) => (t.Cabin === "economy" ? { ...t, MileageCost: miles } : t)) };
  };
  const answer = (url, body) => {
    const q = url.searchParams;
    if (url.pathname === "/search") {
      const list = (k) => q.get(k)?.split(",");
      const from = list("origin_airport"), to = list("destination_airport"), cab = list("cabins"), src = list("sources"), air = list("carriers");
      const data = s.rows.map(priced).filter((r) => from.includes(r.Route.OriginAirport) && to.includes(r.Route.DestinationAirport) && r.Date >= q.get("start_date") && r.Date <= q.get("end_date")
        && (!cab || cab.some((c) => r[CAB[c] + "Available"])) && (!src || src.includes(r.Source)) && (!air || Object.values(CAB).some((c) => air.includes(r[c + "Airlines"])))
        && (!q.get("only_direct_flights") || r.YDirectMileageCost || r.JDirectMileageCost))
        .map(({ trips, ...r }) => ({ ...r, ...(q.get("include_filtered") && unfiltered(r)), ...(q.get("include_trips") && { AvailabilityTrips: trips }) }));
      return { data, hasMore: s.cut && !q.get("skip"), cursor: 123456 };
    }
    if (url.pathname === "/destinations") return { destinations: REACH[q.get("origin_airport") ? "from=" + q.get("origin_airport") : "to=" + q.get("destination_airport")] ?? [] };
    if (url.pathname === "/alerts") return { data: s.alerts };
    if (url.pathname === "/rooms/search") return { data: q.get("start_date") === q.get("end_date") ? s.hotels.map((h) => ({ ...h, standard_date: q.get("start_date") })) : s.hotels, count: s.hotels.length, has_more: /^Californ/.test(q.get("location") ?? ""), hotels_limited: /^Californ/.test(q.get("location") ?? "") };
    if (url.pathname === "/rooms/availability") return nights(q);
    /* one night's answer: only this one carries the booking link, as the real one does (a link that isn't https is sent for days ending in 1) */
    if (url.pathname.startsWith("/rooms/availability/")) { const id = url.pathname.split("/").pop(), date = id.slice(-10), hotel = id.slice(3, -11); return { id, arrival_date: date, rooms: ROOMLIST, booking_link: { label: "Book on the pretend site", url: (date.endsWith("1") ? "http" : "https") + "://www.example.com/hotel/" + hotel + "?in=" + date } }; }
    /* OpenStreetMap's place search, which gets no key */
    if (url.pathname === "/geo/search") return /nowhere|^San Francisco$/i.test(q.get("q")) ? [] : /^Faraway/.test(q.get("q")) ? [{ lat: "53.4881", lon: "-113.6756", display_name: "Faraway, Edmonton, Alberta, Canada" }] : /^Washington, DC$/.test(q.get("q")) ? [{ lat: "37.7955", lon: "-122.3937", display_name: "Washington, District of Columbia, United States" }] : [{ lat: "37.7955", lon: "-122.3937", display_name: "Ferry Building, San Francisco" }];
    if (url.pathname === "/refresh") return { items: [{ status: s.seat, updated_at: new Date().toISOString() }], complete: true };
    const found = s.rows.map(priced).find((r) => url.pathname === "/trips/" + r.ID);
    if (!found) return { data: [], booking_links: [] };
    return { data: s.gone && found.ID.startsWith(s.gone) ? [] : found.trips,
      booking_links: s.links || [{ label: "Book via " + found.Source, link: "https://www.example.com/book/" + found.ID, primary: true }, { label: "unsafe", link: "http://www.example.com/plain" }, { label: "bad", link: "javascript:alert(1)" }] };
  };
  const server = http.createServer(async (q, r) => {
    let body = ""; for await (const c of q) body += c;
    const url = new URL(q.url, s.url), free = url.pathname.startsWith("/geo/"), status = !free && q.headers["partner-authorization"] !== FAKE_KEY ? 401 : s.fail || (/^(Nowhereland|Everywhere|Pariss)$/.test(url.searchParams.get("location") ?? "") ? 400 : 200);
    s.log.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), body, key: q.headers["partner-authorization"] || "", agent: q.headers["user-agent"] || "" });
    r.writeHead(status, { "Content-Type": "application/json", ...(!free && { "x-ratelimit-remaining": String(--s.left), "x-ratelimit-reset": "36000" }) });
    r.end(JSON.stringify(status === 200 ? answer(url, body) : { error: status === 400 ? (url.searchParams.get("location") === "Everywhere" ? "too_many_hotels" : "location_not_found") : "pretend" }));
  }).listen(port, "127.0.0.1");
  s.stop = () => { server.close(); server.closeAllConnections(); };
  return s;
}
