// The guardrails: anything new in the app must have a test, or this fails.
// It reads what the app offers (files, buttons, server addresses, pages) and what the tests actually used.
// Run after the screen tests: node tests/guard.test.mjs
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { suite, ROOT, OUT, readJson } from "./lib/check.mjs";

const s = suite("guard", "Guardrails");
const text = (f) => readFileSync(`${ROOT}/${f}`, "utf8");
const plan = readJson(ROOT + "/tests/covers.json");
const SITE = readdirSync(ROOT + "/site").map((f) => "site/" + f);
const CODE = [...SITE, ...readdirSync(ROOT).filter((f) => /\.(js|mjs)$/.test(f) && !/\.test\.|^test\.mjs$/.test(f))];

await s.check("every file of the app says which tests cover it", () => {
  const missing = CODE.filter((f) => !plan.files[f]);
  assert.equal(missing.length, 0, `New file without a test: ${missing.join(", ")}.\nAdd test cases for it, then list it in tests/covers.json.`);
  for (const [f, by] of Object.entries(plan.files)) {
    assert.ok(existsSync(`${ROOT}/${f}`), `tests/covers.json still lists ${f}, which is gone`);
    for (const t of by) assert.ok(existsSync(`${ROOT}/${t}`), `${f} says ${t} covers it, but that test is gone`);
  }
});
await s.check("every test file is run by test.mjs", () => {
  const runner = text("test.mjs") + text("tests/server.test.mjs");
  const all = [...readdirSync(ROOT), ...readdirSync(ROOT + "/tests")].filter((f) => /\.test\.m?js$/.test(f));
  const idle = all.filter((f) => !runner.includes(f));
  assert.equal(idle.length, 0, "Never run: " + idle.join(", "));
});
await s.check("every page is visited by the screen tests", () => {
  const pages = [...text("site/pages.js").match(/export const PAGES = \{(.*?)\};/s)[1].matchAll(/(\w+): \[/g)].map((m) => m[1]);
  const ui = text("tests/ui.test.mjs"), missed = pages.filter((p) => !ui.includes(`/#${p}`));
  assert.ok(pages.length >= 3, "couldn't read the list of pages");
  assert.equal(missed.length, 0, "New page without a screen test: " + missed.join(", "));
});
await s.check("every tip is shown by a screen test", () => {
  const tips = [...text("site/search.js").match(/const COACH = \{(.*?)\};/s)[1].matchAll(/(\w+): '/g)].map((m) => m[1]);
  const ui = text("tests/ui.test.mjs"), missed = tips.filter((t) => !ui.includes(`"co-${t}"`));
  assert.ok(tips.length >= 3, "couldn't read the list of tips");
  assert.equal(missed.length, 0, "New tip without a screen test: " + missed.join(", "));
});

const used = readJson(OUT + "/coverage.json", null);
if (!used?.complete) s.warn("Buttons and server calls weren't checked for tests", "The screen tests didn't all run and pass first.");
else {
  const js = SITE.filter((f) => f.endsWith(".js")).map(text).join("\n");
  const actions = [...new Set([...js.matchAll(/\bACT\.(\w+)\s*=/g), ...js.matchAll(/data-do="([a-z]\w*)"/g)].map((m) => m[1]))].sort();
  await s.check("every kind of button is pressed by a screen test", () => {
    const missed = actions.filter((a) => !used.pressed.includes(a) && !plan.buttonsNotPressed[a]);
    assert.equal(missed.length, 0, `New button without a test: ${missed.join(", ")} (its data-do name).\nAdd a step in tests/ui.test.mjs that presses it and checks what happens.`);
    return `${actions.length} kinds of button`;
  });
  await s.check("every drop-down that does something is used by a screen test", () => {
    const lists = [...new Set([...js.matchAll(/<select[^>]*?\bid="([a-z]\w*)"/g), ...js.matchAll(/\bpick\('(f\w+)'/g), ...js.matchAll(/\bsorter\('(\w+)'/g)].map((m) => m[1]))];
    const missed = lists.filter((id) => !used.changed.includes("#" + id) && !plan.listsNotUsed[id]);
    assert.equal(missed.length, 0, "New list without a test: " + missed.join(", "));
    return `${lists.length} lists`;
  });
  await s.check("every server address is used by a test", () => {
    const routes = [...text("worker.js").matchAll(/"(GET|POST) (\/api\/[a-z/]+)"/g)].map((m) => `${m[1]} ${m[2]}`);
    const scripts = text("worker.test.mjs") + text("live.test.mjs");
    const missed = routes.filter((r) => !used.asked.includes(r) && !new RegExp(`["'\`]${r.split("/api/")[1]}["'\`?]`).test(scripts));
    assert.equal(missed.length, 0, "New server address without a test: " + missed.join(", "));
    return `${routes.length} addresses`;
  });
}
s.done();
