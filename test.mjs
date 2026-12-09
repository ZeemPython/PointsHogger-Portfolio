// Tests the whole app in one go. Double-click "Test PointsHogger.cmd", or:
//   node test.mjs                  everything, against pretend flights (free, no searches used)
//   node test.mjs quick            numbers, files and speed only, in a few seconds
//   node test.mjs screens          only the screens in a hidden browser
//   node test.mjs real             everything, plus 1 real seats.aero search
//   --open                         open the report when done
//   --accept-numbers               a money number (point value, transfer ratio, card rule) was changed on purpose
//   --accept-screens               list today's screen problems as known (only after looking at them)
// It never touches your own accounts or your copy on port 8765.
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { suite, ROOT, OUT, readJson } from "./tests/lib/check.mjs";
import { report } from "./tests/lib/report.mjs";
import { fingerprint } from "./tests/lib/stamp.mjs";

const args = process.argv.slice(2), flag = (f) => args.includes(f), mode = args.find((a) => !a.startsWith("-")) ?? "all";
if (!["all", "quick", "screens", "real"].includes(mode)) { console.error("Use: node test.mjs [quick | screens | real] [--open]"); process.exit(2); }
const json = (file, data) => writeFileSync(file, JSON.stringify(data, null, 1) + "\n");

if (flag("--accept-numbers")) {
  const need = createRequire(import.meta.url), D = need("./site/data.js"), P = need("./site/planner.js");
  json(ROOT + "/tests/locked-numbers.json", { POINT_CENTS: P.POINT_CENTS, banks: D.BANKS.map((b) => ({ id: b.id, step: b.step, min: b.min, cards: Object.fromEntries(b.cards.map((c) => [c.id, c.t])) })), transfers: D.TRANSFERS, cabins: Object.keys(D.CABIN) });
  console.log("The new money numbers are now the locked ones.");
}

const key = process.env.SEATS_AERO_API_KEY;
const env = { ...process.env }; delete env.SEATS_AERO_API_KEY; delete env.SEATS_AERO_BASE; delete env.POINTSHOGGER_REAL_KEY;
const run = (file, extra = {}) => new Promise((ok) => {
  const c = spawn(process.execPath, [`${ROOT}/${file}`], { cwd: ROOT, env: { ...env, ...extra }, stdio: "inherit" });
  c.on("exit", (code) => ok(code));
});

const started = Date.now(), before = fingerprint(), names = [];
mkdirSync(OUT, { recursive: true });
for (const n of ["basics", "numbers", "audit", "speed", "server", "screens", "guard", "real", "coverage"]) rmSync(`${OUT}/${n}.json`, { force: true });
async function part(name, file, extra) {
  console.log(`\n— ${name} —`); names.push(name);
  const code = await run(file, extra);
  if (!existsSync(`${OUT}/${name}.json`)) json(`${OUT}/${name}.json`, { name, title: name, results: [{ state: "fail", title: file + " stopped before finishing", detail: "exit " + code }] });
}

if (mode !== "screens") {
  console.log("\n— basics —"); names.push("basics");
  const s = suite("basics", "Original tests");
  const quiet = (file, tz) => { const r = spawnSync(process.execPath, [`${ROOT}/${file}`], { cwd: ROOT, env: { ...env, ...(tz && { TZ: tz }) }, encoding: "utf8", timeout: 120000 }); if (r.status !== 0) throw new Error((r.stderr || r.stdout).split("\n").slice(0, 14).join("\n")); };
  await s.check("payment planning (planner.test.js)", () => quiet("planner.test.js"));
  await s.check("reading seats.aero (flights.test.mjs)", () => quiet("flights.test.mjs"));
  await s.check("invite codes and the owner, with a clock that moves (tests/invites.test.mjs)", () => quiet("tests/invites.test.mjs"));
  await s.check("asking to join, approving, the one-time code, required MFA, the lock on the files and the log (tests/people.test.mjs)", () => quiet("tests/people.test.mjs"));
  await s.check("saved answers shared by every account for 12 hours, Search again, and price history (tests/saved.test.mjs)", () => quiet("tests/saved.test.mjs"));
  for (const tz of ["America/Los_Angeles", "Pacific/Auckland", "Asia/Kolkata", "UTC"]) await s.check(`dates and typed numbers in ${tz} (rules.test.mjs)`, () => quiet("rules.test.mjs", tz));
  s.done();
  await part("numbers", "tests/numbers.test.mjs");
  await part("audit", "tests/audit.test.mjs", key ? { POINTSHOGGER_REAL_KEY: key } : {});
  await part("speed", "tests/speed.test.mjs");
}
if (mode === "all" || mode === "real") await part("server", "tests/server.test.mjs");
if (mode !== "quick") await part("screens", "tests/ui.test.mjs");
if (mode === "all" || mode === "real") await part("guard", "tests/guard.test.mjs");
if (mode === "real") await part("real", "tests/real.test.mjs", key ? { SEATS_AERO_API_KEY: key } : {});

if (flag("--accept-screens")) {
  const found = readJson(OUT + "/screens.json", null)?.findings;
  if (found) { const k = readJson(ROOT + "/tests/known.json"); k.screens = found.map((f) => f.key).sort(); json(ROOT + "/tests/known.json", k); console.log(`\n${k.screens.length} screen problems are now listed as known. Run again to confirm.`); }
}

const secs = Math.round((Date.now() - started) / 1000), took = secs > 90 ? `${Math.floor(secs / 60)} min ${secs % 60} s` : secs + " s";
const sum = report(names, took);
console.log(`\n${"=".repeat(60)}\n${sum.fail.length ? sum.fail.length + " FAILED" : "ALL PASSED"} · ${sum.pass} passed, ${sum.known.length} known bugs, ${sum.warn.length} notes · ${took}`);
for (const r of sum.fail) console.log(`  FAIL ${r.suite}: ${r.title}`);
for (const r of sum.known) console.log(`  known ${r.suite}: ${r.title}`);
console.log(`Report: ${OUT}/report.html`);
/* remember that this exact version passed everything */
if (!sum.fail.length && (mode === "all" || mode === "real") && before === fingerprint()) json(OUT + "/last-pass.json", { fingerprint: before, at: new Date().toISOString() });
if (flag("--open")) spawn(process.platform === "win32" ? "cmd" : "open", process.platform === "win32" ? ["/c", "start", "", `${OUT}/report.html`.replaceAll("/", "\\")] : [`${OUT}/report.html`], { detached: true, stdio: "ignore" }).unref();
process.exitCode = sum.fail.length ? 1 : 0;
