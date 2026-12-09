// The scorekeeper every test file uses. A check passes, fails, or is a KNOWN bug (listed in tests/known.json).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..").replaceAll("\\", "/");
export const OUT = ROOT + "/test-results";
export const readJson = (file, other) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch (e) { if (other !== undefined) return other; throw e; } };
export const KNOWN = readJson(ROOT + "/tests/known.json");

const short = (s) => String(s).replace(/\s+\n/g, "\n").slice(0, 900);

export function suite(name, title) {
  const results = [];
  const add = (r) => {
    results.push(r);
    const tag = { pass: "ok   ", fail: "FAIL ", known: "known", warn: "note " }[r.state];
    console.log(`${tag} ${r.title}${r.ms > 4000 ? ` (${(r.ms / 1000).toFixed(0)} s)` : ""}${r.detail && r.state !== "known" ? "\n      " + r.detail.replaceAll("\n", "\n      ") : ""}`);
  };
  return {
    results,
    /* known: the id of a bug already listed in known.json. It is shown, but doesn't fail the run. */
    async check(what, fn, { known } = {}) {
      const t = performance.now();
      try {
        let timer; const note = await Promise.race([fn(), new Promise((_, no) => { timer = setTimeout(() => no(new Error("gave up after 4 minutes")), 240000); })]).finally(() => clearTimeout(timer));
        if (known && KNOWN.bugs[known]) add({ title: what, state: "warn", detail: `Passes now. Remove "${known}" from tests/known.json.` });
        else add({ title: what, state: "pass", note: note ?? "", ms: Math.round(performance.now() - t) });
        return true;
      } catch (e) {
        const bug = known && KNOWN.bugs[known];
        add({ title: what, state: bug ? "known" : "fail", detail: short((bug ? bug + "\nExample: " : "") + (e.message || e)) });
        return false;
      }
    },
    warn: (what, detail = "") => add({ title: what, state: "warn", detail: short(detail) }),
    done(extra = {}) {
      mkdirSync(OUT, { recursive: true });
      writeFileSync(`${OUT}/${name}.json`, JSON.stringify({ name, title, results, ...extra }, null, 1));
      const bad = results.filter((r) => r.state === "fail").length;
      console.log(`${title}: ${results.filter((r) => r.state === "pass").length} passed, ${bad} failed${results.some((r) => r.state === "known") ? ", " + results.filter((r) => r.state === "known").length + " known bugs" : ""}`);
      process.exitCode = bad ? 1 : 0;
    },
  };
}

/* the same "random" numbers every run, so a failure can be repeated */
export function random(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  next.int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  next.pick = (list) => list[Math.floor(next() * list.length)];
  next.some = (list, p = 0.5) => list.filter(() => next() < p);
  return next;
}
