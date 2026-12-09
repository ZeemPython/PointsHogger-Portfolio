// Shows which sets of facts in the app are old and where they live. It checks nothing online and changes nothing.
// Run: node refresh.mjs   (then follow claude-skills/pointshogger-refresh to check the old ones against their sources)
import { createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import { dirname } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const need = createRequire(import.meta.url);
const P = need(here + "/site/planner.js");

export function report(day) {
  const list = P.facts(day), old = list.filter((f) => f.stale);
  const lines = list.map((f) => `${f.stale ? "OLD " : "ok  "} ${f.n}: checked ${f.on} (${f.age} day${f.age === 1 ? "" : "s"} ago, old after ${f.days}). Lives in site/data.js as ${f.holds}. Sources: ${f.src}.`);
  lines.push("", old.length ? `${old.length} of ${list.length} are old. Check them against their sources, show the owner what changed, and update only after a yes. See claude-skills/pointshogger-refresh/SKILL.md.` : "Nothing is old yet. A refresh is still fine any time the owner asks.");
  return lines.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(report(process.argv[2]));
