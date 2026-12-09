// One page you can open to see how the last run went, with a picture of every screen.
import { writeFileSync } from "node:fs";
import { OUT, readJson } from "./check.mjs";

const e = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
export function report(names, took) {
  const suites = names.map((n) => readJson(`${OUT}/${n}.json`, null)).filter(Boolean);
  const all = suites.flatMap((s) => s.results.map((r) => ({ ...r, suite: s.title })));
  const of = (state) => all.filter((r) => r.state === state), screens = suites.find((s) => s.screens)?.screens ?? [], found = suites.find((s) => s.findings)?.findings ?? [], spot = suites.find((s) => s.spot)?.spot ?? [];
  const list = (title, items, cls) => (items.length ? `<h2>${title}</h2>${items.map((r) => `<div class="card ${cls}"><b>${e(r.title)}</b><small>${e(r.suite)}</small>${r.detail ? `<pre>${e(r.detail.replace(/\s+\d+ !== \d+\s*$/, ""))}</pre>` : ""}</div>`).join("")}` : "");
  const bad = of("fail").length;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PointsHogger test report</title><style>
:root{--bg:#f4f6f4;--card:#fff;--ink:#17201b;--mut:#56645b;--line:#dbe2dd;--ok:#14703f;--bad:#b3261e;--warn:#8a4300}
@media(prefers-color-scheme:dark){:root{--bg:#101512;--card:#19211c;--ink:#eef3ef;--mut:#a9b8ae;--line:#2e3a32;--ok:#6fd69b;--bad:#ff9d94;--warn:#ffc37a}}
body{margin:0;padding:24px;background:var(--bg);color:var(--ink);font:16px/1.45 system-ui,'Segoe UI',sans-serif;max-width:1500px;margin-inline:auto}
h1{margin:0 0 4px;color:var(--${bad ? "bad" : "ok"})}h2{margin:28px 0 10px}small{display:block;color:var(--mut)}
.card{background:var(--card);border:1px solid var(--line);border-left:6px solid var(--line);border-radius:12px;padding:12px 16px;margin-bottom:8px}
.fail{border-left-color:var(--bad)}.known,.warn{border-left-color:var(--warn)}.pass{border-left-color:var(--ok)}
pre{white-space:pre-wrap;word-break:break-word;font:13px/1.5 Consolas,monospace;margin:8px 0 0}
table{border-collapse:collapse;width:100%;background:var(--card)}td,th{border:1px solid var(--line);padding:6px 10px;text-align:left;vertical-align:top;font-size:14px}
.shots{display:grid;grid-template-columns:2fr 2fr .75fr .75fr;gap:8px;align-items:start}.shots a{display:block;max-height:420px;overflow:hidden;border:1px solid var(--line);border-radius:8px}.shots img{width:100%;display:block}
details summary{cursor:pointer;padding:8px 0}@media(max-width:800px){body{padding:16px}.shots{grid-template-columns:repeat(2,minmax(0,1fr))}table{display:block;overflow-x:auto}.card{overflow-wrap:anywhere}}
</style></head><body>
<h1>${bad ? `${bad} thing${bad > 1 ? "s" : ""} failed` : "Everything passed"}</h1>
<small>${new Date().toLocaleString("en-US")} · ${of("pass").length} checks passed · ${of("known").length} known bugs · ${of("warn").length} notes · took ${took}</small>
${list("Failed", of("fail"), "fail")}${list("Known bugs, not fixed yet", of("known"), "known")}${list("Notes", of("warn"), "warn")}
<h2>Your part (about 5 minutes)</h2><div class="card"><b>1. Flip through the pictures below.</b> Anything that looks wrong or awkward: tell Claude the screen’s name. It gets fixed and turned into a check.<br>
<b>2. Compare a few real prices.</b> ${spot.length ? "Search these on seats.aero and check points and taxes match:" : "Run <code>node test.mjs real</code> (uses 1 search) and a short list appears here."}
${spot.length ? `<table><tr><th>Program</th><th>Route</th><th>Date</th><th>Points</th><th>Taxes</th><th>Last seen</th></tr>${spot.map((x) => `<tr>${[x.program, x.route, x.date, x.miles, x.taxes, x.seen].map((v) => `<td>${e(v)}</td>`).join("")}</tr>`).join("")}</table>` : ""}</div>
${found.length ? `<details><summary><b>${found.length} screen problems found</b> (${found.filter((f) => !f.known).length} new)</summary><table><tr><th>Kind</th><th>Where first seen</th><th>What</th></tr>${found.map((f) => `<tr><td>${e(f.rule)}${f.known ? "" : " <b>new</b>"}</td><td>${e(f.screen)}, ${e(f.size)}${f.rule === "faint" ? ", " + e(f.scheme) : ""}</td><td>${e(f.where)}<br>${e(f.detail)}</td></tr>`).join("")}</table></details>` : ""}
${screens.length ? `<h2>Pictures (made-up flights)</h2><small>Computer light, computer dark, phone light, phone dark. Press one to see it full size.</small>${screens.map((s) => `<h3>${e(s.title)}</h3><div class="shots">${s.shots.map((x) => `<a href="${e(x.file)}" target="_blank"><img loading="lazy" src="${e(x.file)}" alt="${e(s.title)}, ${x.size} ${x.scheme}"></a>`).join("")}</div>`).join("")}` : ""}
<h2>Every check</h2>${suites.map((s) => `<details><summary><b>${e(s.title)}</b> · ${s.results.filter((r) => r.state === "pass").length} passed of ${s.results.filter((r) => r.state !== "warn").length}</summary>${s.results.filter((r) => r.state !== "warn").map((r) => `<div class="card ${r.state}">${e(r.title)}${r.note ? `<small>${e(r.note)}</small>` : ""}</div>`).join("")}</details>`).join("")}
</body></html>`;
  writeFileSync(OUT + "/report.html", html);
  return { fail: of("fail"), known: of("known"), warn: of("warn"), pass: of("pass").length };
}
