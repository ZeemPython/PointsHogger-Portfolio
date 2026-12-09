# PointsHogger: notes for Claude

Personal award-flight search for the owner and a family member. Not for sale. Runs on this computer; not online yet.

**Read the private running log first.** It has the files, tests, rules, status and next steps. Keep it current and don't add other notes files.

- **Test every change:** run `node test.mjs` (free, about 5 minutes) before saying it's done, and before it ever goes online. `node test.mjs quick` is fine while working.
- **Anything new gets its test in the same change** (file, button, list, page, server address, money rule). The guardrails fail otherwise.
- **A bug:** first add the check that catches it, then fix it. Don't weaken a test, or add to `tests/known.json`, without the owner's yes.
- Never put the seats.aero key in a file, a page or chat, and never print it. Don't read the terminal where it was pasted.
- Going online needs a clear yes from the owner.
