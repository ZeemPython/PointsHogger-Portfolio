---
name: pointshogger-data
description: How to update PointsHogger's money facts and lists - card transfer ratios, cards, limited-time transfer bonuses, loyalty programs, airline names and airports. Use whenever one of these changes, looks out of date, or a real search shows a program or airline the app doesn't know.
---
# Updating facts in PointsHogger

Check a current, reliable source first and note the date. Never fill a gap with a guess: ask the owner.

## Where each fact lives
| Fact | Place in `site/data.js` |
|---|---|
| Banks and cards: send steps, minimum, `full` / `part` / `none` | `BANKS` |
| Miles received per point sent | `TRANSFERS` |
| How long a transfer takes, in minutes (not listed = not measured) and the month read. From awardwallet.com/mile-transfer-times | `TIMES`, `TIMES_ON` |
| Program full name / short name | `PROG` / `PSHORT` |
| seats.aero's different name for a program | `SOURCE` |
| Airline names by code | `AIRNAME` |
| Airports (`code|city|airport|lat|lon|0,1,2`; 2 shows in cheap flights) | `AREAS` |
| Limited-time transfer bonuses: bank, program, extra (0.4 is 40%), last day, optional `note` for a catch (shown in How to pay). Airline programs the app searches only. How to pay counts them, so be sure; ended ones stop by themselves | `BONUS`; hotel programs: `HOTELBONUS` (bank, `prog`, extra, last day) |
| Hotel points received per point sent, by bank and hotel program (a number, or per card or level), and a plain note for a row | `HOTEL`, `HOTELNOTE` |
| Card deals page: sign-up bonuses per card id, closed cards (`shut`), and transfer bonuses (shown only; How to pay counts `BONUS` and `HOTELBONUS` only; a hotel bonus needs `prog` on its deal to be marked as counted). Each with its source and the day read | `DEALS` |
| When each block above was last checked, how many days until the app calls it old, and its sources | `FACTS` |

Elsewhere:
- Amex to Delta fee: `fee()` in `site/planner.js`. Citi's weaker rate for some cards: `rate()` there.
- What a point is worth (`POINT_CENTS`, 1.5 cents): the owner's call. Each account can set its own in Settings (`set.cents`, 0.5 to 5); `worth()` in `site/planner.js` reads it, and 1.5 gives the locked answers.

A new program needs `PROG`, `PSHORT`, any `TRANSFERS`, and `SOURCE` if seats.aero names it differently.

## After a change
1. `node planner.test.js` and `node tests/numbers.test.mjs`.
2. Point value, banks and ratios are locked in `tests/locked-numbers.json`, so a change fails on purpose. Tell the owner old and new values; once agreed, `node test.mjs quick --accept-numbers`.
3. Set that block's `on` date in `FACTS` (and the "Checked" note next to the table), and update the line in the private running log. To check everything against its sources, follow `pointshogger-refresh`.
4. `node test.mjs` before saying it's done.
