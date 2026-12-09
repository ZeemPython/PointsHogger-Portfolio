---
name: pointshogger-test
description: How to run PointsHogger's tests quickly, add a check for something new, and fix a bug the right way. Use whenever testing, fixing a bug, a check fails, or something new needs a test in this project.
---
# Testing PointsHogger

## Run the smallest thing while working
| Changed | Run | Takes |
|---|---|---|
| `site/planner.js`, `site/data.js` | `node planner.test.js` then `node tests/numbers.test.mjs` | seconds |
| `site/rules.js` | `node rules.test.mjs` | seconds |
| `site/flights.js` | `node flights.test.mjs` | seconds |
| One screen | `POINTSHOGGER_ONLY="Round trip" node tests/ui.test.mjs` | about a minute |
| `worker.js` | `node tests/server.test.mjs` | about a minute |
| Quick all-round | `node test.mjs quick` | seconds |
| Before saying "done" | `node test.mjs` (run it in the background) | about 5 minutes |
| Real seats.aero still reads right | `node test.mjs real` (uses 1 real search) | about 5 minutes |

`POINTSHOGGER_ONLY` takes a part's name from `tests/ui.test.mjs`. Only sign-up runs first, so a step that needs points saved by "My points" fails on its own. It doesn't judge the screen rules; the findings are in the results folder, `test-results`.

## Add a check
- Numbers: `tests/numbers.test.mjs`. Work the expected answer out a second, simpler way.
- Screens: in `tests/ui.test.mjs`, a `step("plain words", …)` inside a `part`. Helpers: `b.click(selector, words)`, `b.type`, `b.choose`, `b.text`, `b.texts`, `see`, `toast`, `search(place, { kind, n, days, back })`, `saved(change)`.
- Every new screen or state gets `look("Its name")`: pictures and screen rules at computer and phone, light and dark. Something only a phone has: `look(name, [["phone", "light"], ["phone", "dark"]])`, as in the part “Short on a phone”.
- Expected numbers come from the made-up flights in `tests/lib/seats.mjs`, worked out by hand. Dates are `day(n)` from today, so a calendar day may be in the next month.
- Calendar: `calDay(n)` gives a day's price, or "no seats" when it can't be pressed.
- Changing the pretend flights during a run (`seats.rows`, `seats.price`): the app and server keep recent searches, so search different dates or reload before expecting the change.
- Server: `worker.test.mjs` (break-ins), `live.test.mjs` (searches and limits).
- The guardrails (`tests/guard.test.mjs`) name anything new without a test: file, button, drop-down, page, server address.

## Fix a bug
1. Write the check that catches it and watch it fail.
2. Fix the cause.
3. Watch it pass, then run everything.
4. If it was listed in `tests/known.json`, remove the line.

## Not without the owner's yes
- Weakening or deleting a check.
- Adding to `tests/known.json`, or `--accept-screens`.
- `--accept-numbers` (only after a money change the owner agreed to).

## When something fails
Open `test-results/report.html`; pictures are in `test-results/screens` (named after the `look` title, computer or phone, light or dark). A screen rule that is wrong about a deliberate design gets a narrow exception with a comment in `tests/lib/screen.mjs`, and a note to the owner.
