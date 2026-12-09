---
name: pointshogger-build
description: How to add or change a screen, button, setting, search feature or server address in PointsHogger so it matches the rest of the app and arrives with its test. Use before building, restyling or changing how anything works in this project.
---
# Building in PointsHogger

Read the private running log first. Build only what the owner asked for; list other ideas as questions.

## Check how others do it first
Before settling how something behaves, look at how Google Flights and well-known award tools do it (public pages and docs only: no sign-ups, no scraping seats.aero, never the key). Say whether ours matches. If it differs, say why that is better here, or that it isn't, and let the owner decide. Record the decision in the private running log.

## Facts that catch people out
- Day prices (`offers` in `site/flights.js`) have no flight times. Times come a week at a time (`week` in `site/store.js`) and may cost a search. Anything that depends on the time of day can't be decided from day prices.
- A round trip is two one way searches; the return is only asked for when opened.
- Nothing searches without a press: a saved search waits for "Show flights" after the app is reopened (`GO` in `site/search.js`), and cheap flights and tracked prices wait for their buttons. Don't add an automatic search.
- The daily limit is 1,000 searches: say what a new feature costs in searches before building it.

## Where things go
| Change | File |
|---|---|
| Top bar, which page shows, presses | `site/app.js` |
| Search bar, search tabs | `site/search.js` |
| Cheap flights | `site/deals.js` |
| One search: comparing places, calendar, flights, filters, round trip | `site/trip.js` |
| Tracked (and saved flights), My points (and the second traveler's wallet), Settings | `site/pages.js` |
| Hotels page and Trip ideas | `site/hotels.js` |
| Hotel quality guess, deal levels, a trip idea's worth | `site/stays.js` |
| Anywhere page | `site/anywhere.js` |
| Card deals page (text only, no links) | `site/cards.js` |
| Date and place pickers | `site/pickers.js` |
| Map | `site/map.js` |
| Saved data, live searches | `site/store.js` |
| Reading seats.aero answers, booking links, seat check | `site/flights.js` |
| Best way to pay, point value (`worth`), two wallets (`duo`) | `site/planner.js` |
| Date rules (round trip, length of stay), typed numbers | `site/rules.js` |
| Shared helpers and parts | `site/lib.js` |
| Looks | `site/style.css` |
| Server | `worker.js` |

Money and date logic goes in `site/planner.js`, `site/rules.js` or `site/flights.js`, never inside screen code, so it can be checked without a screen.

## Reuse these, don't make new ones
- Buttons: `.btn`, `.btn soft`, `.btn plain`, `.icon`, `.link`. On/off: `.chip`, `.chip sm`. One of a few: `seg()`. Boxes: `.card`; nothing to show: `.card empty` with a heading, one sentence, one button.
- Movement: `party(element)` (a short burst of colour for good news) and `glide()` (a plane while loading) in `site/lib.js`; keyframes in the Movement block of `site/style.css`. Keep it under about 600 ms, never in the way of a press, and off with reduced motion.
- From `site/lib.js`: `esc` (every piece of outside text goes through it), `num`, `money`, `plural`, `medDate`, `longDate`, `range` (every date shows its year), `seg`, `opts`, `tip(id)` (words live in `TIPS`), `openPop`, `closePop`, `toast`, icons in `I`.
- A press: `data-do="name"` on the button, `ACT.name = (data, button) => …`. Give every button a steady `id`.
- A drop-down: handled in the page's change function (`barChange`, `dealChange`, `pageChange`, `tripChange`).
- A saved setting: put it in `S.set`, then call `save()`.

## Looks
- Colours, corners and fonts only in the first part of `site/style.css`. It must work in all 8 colours, light and dark.
- Phone rules go inside `@media (max-width:760px)`.
- Flights and My points have their own phone layout: `phone()` in `site/lib.js` picks it. After a change there, check the computer layout didn’t move (new CSS for phone-only markup stays in the phone block).
- Nothing overlaps or gets cut off. On a phone, anything pressable is 44px (an invisible `::after` area is fine). Text contrast 4.5 to 1. Few words.
- A new look: show the owner a picture to pick from before building it.

## Server
- Every address checks who is signed in (`stagesOk`) unless it is meant to be public.
- seats.aero: cached search only, 1,000 calls a day, count each call, never print the key. API facts are in the private running log.

## See it while building
`node tests/preview.mjs` starts a throwaway copy with made-up flights and prints its address (run it in the background and open it in the built-in browser). Invite code `local`. The flights are in `tests/lib/seats.mjs`. Never build against the real copy on port 8765 or read `.wrangler/local`.

## Done means
1. A test for the new thing (skill `pointshogger-test`). A new file also goes in `tests/covers.json`.
2. `node test.mjs` passes.
3. You looked at the pictures of changed screens, computer and phone.
4. the private running log is up to date, "Start here" first: a new chat should be able to carry on from it alone.
5. Tell the owner: what to try, what to decide, what wasn't tested.

Going online needs the owner's clear yes and a passing run right before.
