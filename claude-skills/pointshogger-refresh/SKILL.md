---
name: pointshogger-refresh
description: How to refresh PointsHogger's facts (card transfer rates to airlines and hotels, limited-time bonuses, transfer times) against their sources, show the owner what changed, and update the app's checked dates. Use when the owner says refresh, update the rates, or check for new deals, or when the app or `node refresh.mjs` says something is old.
---
# Refreshing facts in PointsHogger

Nothing refreshes by itself: Claude checks the sources, shows the owner what changed, and updates only after a yes.

## 1. See what is old
Run `node refresh.mjs`. It lists each block of facts with its checked date, how old it is, where it lives in `site/data.js`, and its sources. The same list shows in the app under Settings, "How up to date is this?". The blocks and when each counts as old are `FACTS` in `site/data.js`.

## 2. Check each old block (or all, if the owner asks)
- Read the source pages. Prefer the bank's or program's own page. If it won't load, say so and use two independent sites; mark anything from one site as single source.
- A bank page that returns 404 or "not found" is a failed load, not proof. Don't guess a URL twice.
- Never fill a gap from memory. A missing rate stays missing and is said so.
- Dates: write down the date each source page says, not just today.

## 3. Show the owner what changed
A short list: old value, new value, source and its date, and how sure it is (bank page, two sites agree, one blog). Mention conflicts between sources. Wait for a yes.

## 4. After the yes
1. Change the values in `site/data.js` (`BANKS`, `TRANSFERS`, `BONUS`, `HOTELBONUS`, `TIMES`, `TIMES_ON`, `HOTEL`, `HOTELNOTE`, `DEALS`; see `pointshogger-data` for each).
   - `DEALS` (Card deals page, old after 14 days): each card offer and transfer bonus with its source and `on` (the day read). Prefer the bank's page; Amex and Citi pages often hide the amount, so use two blogs and say so. Drop ended ones; an "Upcoming" item needs a source that announced it with a date. A transfer bonus found here goes into `BONUS` (which changes How to pay) only after the owner's yes.
2. Set that block's `on` in `FACTS` to the day you checked (`YYYY-MM-DD`), and update its `src` if the sources changed. Don't touch `on` for a block you didn't recheck.
3. Remove ended bonuses. Add new ones with their last day.
4. If point value, banks or ratios in `tests/locked-numbers.json` changed, tell the owner old and new values, then `node test.mjs quick --accept-numbers` only after he agrees.
5. Run the tests that fit (`node tests/numbers.test.mjs`, then `node test.mjs quick`). The full `node test.mjs` only with the owner's yes.
6. Update the line in the private running log.

## New things to look for while refreshing
New transfer partners or ended ones, changed ratios by card, new hotel or airline partners, current bonuses and their end dates. Report these as questions; build nothing unasked.

## Rules
- Everything from outside stays labelled "not confirmed". A refreshed date means "checked", never "confirmed".
- Never put the seats.aero key anywhere.
