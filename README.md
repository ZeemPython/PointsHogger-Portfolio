# PointsHogger

A personal web app for finding flights and hotel stays you can pay for with credit card points. It searches award availability, then says which of your own cards can pay for each one, how many points to send, and what is left afterwards.

A personal project, not for sale. This is a cleaned copy for review: real names, addresses and account IDs are replaced with placeholders. It runs on Cloudflare's free tier behind a login.

## What it does

- **Flights:** cheap flights from home to a list of places, searches by date range, round trips, and layovers shown leg by leg. Each result says which bank's points to send, to which airline, and how many are left.
- **Hotels:** a list beside a map with points on each pin, sorting by distance, price or value, a calendar of the cheapest check-in days, room types, and a link to book. A cash price is compared with the points price.
- **Place search:** nicknames (DC, NYC), "did you mean" for near spellings, and the centre of a place, shared by flights and hotels.
- **Tracked:** saved flights and stays, with prices checked only when asked.
- **My points:** the cards and balances, so every price is worked out against what you have.
- **Quick tours:** a step-by-step guided tour on the flights and hotels pages.

Prices are never promoted as confirmed. Every screen says where the number came from and how old it is, and that the airline or hotel's own page decides.

## How it is built

- **Server:** one Cloudflare Worker (`worker.js`) with D1 (accounts, counters, price history) and KV (saved answers). It is the only thing that talks to the data providers, so no key ever reaches the browser.
- **App:** plain JavaScript modules in `site/`, no framework and no build step.
- **Data:** award flights from seats.aero, hotel awards from rooms.aero, places from OpenStreetMap, city photos from a kept Wikimedia list.
- **Login:** accounts with a password and authenticator-app codes (MFA), recovery codes, sign-up by approval, and rate limits.
- **Money rules:** how points transfer between banks and airlines or hotels is plain code in `site/` that the tests lock down.

## How the APIs are used

**Outside APIs it consumes**

| Service | Used for | How |
|---|---|---|
| seats.aero Partner API | flight award availability, one flight's legs and booking links, a live re-check of a seat | server only, key sent as a header |
| rooms.aero Partner API | hotel award search, a hotel's check-in days, room types | server only, same key |
| OpenStreetMap Nominatim | the centre of a typed place, or a spot to measure from | server only, kept 30 days |
| Wikimedia | city photos | looked up once and kept as a list in the code, so nothing is called while the app is used |
| OpenStreetMap tiles | the hotel map | the visitor's browser, through the Leaflet library |

**Keeping usage inside the providers' limits**

- The key lives only in the server's secret storage. It is never in a file or a page, and a test fails if it shows up in any file.
- Each provider's daily allowance is budgeted: the app stops at 950 of seats.aero's 1,000 calls a day and at 900 of rooms.aero's 1,000, and place lookups are capped at 300 per account a day. Each account also has its own daily limits (a new account gets 30 flight and 10 hotel searches a day, which the admin can change).
- A call is counted before it is made, and the count is handed back if the provider fails or refuses. The searches left are read back from the provider's own rate-limit headers and shown in the top bar, so the screen matches the provider's count.
- Repeats cost nothing: a 30-minute edge cache, then saved answers kept 12 hours (with caps on how many and how big), and place lookups kept 30 days. Every screen says how old a price is.
- A call has a 30-second timeout. The provider's 401, 403, 404 and 429 each become a plain message, and anything else becomes a 502 with the status. An answer must be complete JSON before it is saved, so a cut-off answer is never kept or shown.
- Everything typed is checked against a strict pattern (airport codes, dates, ids, place text) before any provider is called.

**The app's own API**

About 45 JSON endpoints under `/api` in `worker.js`. Sign-in is staged: password, then an authenticator code, then a full session; each endpoint says which stage it needs. Changing requests must be same-origin with a JSON body, every API answer is `no-store`, and the standard security headers are set. Sign-in, sign-up and the searches have rate limits, and failures come back as JSON with the right status code. Not done, because it is a private app: an OpenAPI description and versioned paths.

**Where to look**

- `worker.js`: `ask` (the call to seats.aero, its budget and errors), `saved` (the cache), `limit` and `bump` (counters), `usage` (what each account has left), and the `API` table of endpoints.
- `tests/server.test.mjs` and `worker.test.mjs`: how each endpoint behaves, including the attempts to break in.
- `tests/real.test.mjs`: one real provider search, to catch the provider changing its answer's shape.

## Tests

Plain Node, no test framework, and a real headless browser for the screens.

- `node test.mjs quick` runs the fast checks (seconds).
- `node test.mjs` runs everything: server behaviour, the points maths, a safety and file audit, speed, and screens in a real browser at phone and computer sizes, light and dark (about 20 minutes).
- Rules the tests enforce: a new feature must come with its test, no secret may appear in any file or page, every address answers correctly when signed out, and buttons and layouts are checked for overlap.

## Run it on your own computer

You need Node (tested on version 22).

```
node start.mjs
```

It starts at `http://127.0.0.1:8765` with a local database, and the invite code for a new account is `local`. Without a `SEATS_AERO_API_KEY` environment variable it runs on pretend sample answers.

## Notes

- Built with Claude Code (Anthropic) as a pair-programming tool. `CLAUDE.md` and `claude-skills/` are the instructions it worked under: build only what was asked, a test with every change, never touch a secret, and nothing goes online without a clear yes.
- `wrangler.jsonc` holds the Cloudflare settings. The database and storage IDs, the email addresses and the domain are placeholders. No key or password is stored in the repository.
- Hotel and flight data belong to their providers. Not for resale.
