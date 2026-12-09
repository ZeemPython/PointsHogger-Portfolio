// Reads the project's own files: leaked keys, unsafe habits, broken code and settings that must stay as they are.
// Run: node tests/audit.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { suite, ROOT } from "./lib/check.mjs";

const s = suite("audit", "Safety and file audit");
/* every project file. .wrangler holds your local accounts and is never opened */
function files(dir = ROOT) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if ([".wrangler", "node_modules", ".git"].includes(e.name)) return [];
    const p = dir + "/" + e.name;
    return e.isDirectory() ? files(p) : [p];
  });
}
const ALL = files(), rel = (p) => p.slice(ROOT.length + 1), text = (p) => readFileSync(p, "utf8");
const SITE = ALL.filter((p) => rel(p).startsWith("site/"));
const OURS = SITE.filter((p) => !/\/(qr|world)\.js$|\/leaflet\.(js|css)$/.test(p));

await s.check("the seats.aero key is not written in any project file", () => {
  /* looked for by value when this computer has it. The value is never printed */
  const key = process.env.POINTSHOGGER_REAL_KEY || process.env.SEATS_AERO_API_KEY;
  const bad = ALL.filter((p) => statSync(p).size < 20e6).filter((p) => { const t = readFileSync(p); return (key && key.length > 8 && t.includes(key)) || /\bpro_[A-Za-z0-9]{24,}/.test(t.toString("latin1")); });
  assert.equal(bad.length, 0, "A key appears in: " + bad.map(rel).join(", "));
  return key ? "searched for your real key" : "this computer has no key to search for, so only its usual shape was";
});
await s.check("no secrets files are lying in the project", () => {
  const bad = ALL.filter((p) => /(^|\/)(\.dev\.vars|\.env)[^/]*$|secret\.txt$/.test(rel(p)));
  assert.equal(bad.length, 0, bad.map(rel).join(", "));
  for (const x of [".wrangler/", ".dev.vars*", ".env*", "test-results/"]) assert.ok(text(ROOT + "/.gitignore").includes(x), ".gitignore is missing " + x);
});
await s.check("nothing sent to the browser names a server secret", () => {
  for (const p of SITE) assert.ok(!/APP_SECRET|INVITE_CODE|SEATS_AERO_API_KEY|Partner-Authorization/.test(text(p)), rel(p));
});
await s.check("invite codes are never written down: not in any file, never logged, only their fingerprint stored", () => {
  const shape = /\b[2-9A-HJKMNP-Z]{4}(?:[ -]?[2-9A-HJKMNP-Z]{4}){5}\b/;
  const bad = ALL.filter((p) => !rel(p).startsWith("test-results/") && statSync(p).size < 20e6 && /\.(js|mjs|json|jsonc|md|html|css|txt|cmd)$/.test(p) && shape.test(text(p)));
  assert.equal(bad.length, 0, "Something shaped like an invite code is in: " + bad.map(rel).join(", "));
  const w = text(ROOT + "/worker.js");
  assert.deepEqual(w.match(/console\.\w+\([^)]*\)/g), ["console.error(e?.stack ?? e)"], "the server only ever logs unexpected errors");
  assert.match(w, /INSERT INTO invites\([^)]*\)[^;]*\.bind\(id, await seal\(env, "invite", code\)/, "an invite must be stored as its keyed fingerprint");
  assert.ok(!/invites\([^)]*\bcode\b/.test(w), "the invites table must not have a column for the code");
});
await s.check("the map library is Leaflet 1.9.4 exactly as its makers published it", () => {
  const sum = (f) => createHash("sha256").update(readFileSync(ROOT + f)).digest("base64");
  assert.equal(sum("/site/leaflet.js"), "20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=", "site/leaflet.js was changed");
  assert.equal(sum("/site/leaflet.css"), "p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=", "site/leaflet.css was changed");
});
await s.check("outside pictures are allowed in, and nothing else from outside runs or is called", () => {
  const w = text(ROOT + "/worker.js"), csp = w.match(/"Content-Security-Policy": "([^"]+)"/)[1];
  const part = (k) => csp.split("; ").find((x) => x.startsWith(k + " "));
  assert.equal(part("img-src"), "img-src 'self' data: https:");
  assert.equal(part("script-src"), "script-src 'self'"); assert.equal(part("connect-src"), "connect-src 'self'"); assert.equal(part("default-src"), "default-src 'none'"); assert.equal(part("frame-src"), undefined);
  assert.match(w, /"Referrer-Policy": "no-referrer"/);
  /* only the map's pictures are told this site's address, as OpenStreetMap's rules ask */
  assert.deepEqual(OURS.filter((p) => /strict-origin|referrerPolicy: 'unsafe|referrerpolicy="(?!no-referrer)/.test(text(p))).map(rel), ["site/hotelmap.js"]);
});
await s.check("search engines are turned away: robots.txt and a noindex, nofollow header on every answer", () => {
  assert.match(text(ROOT + "/site/robots.txt"), /^User-agent: \*\r?\nDisallow: \/\r?$/m);
  assert.match(text(ROOT + "/worker.js"), /"X-Robots-Tag": "noindex, nofollow"/);
});
await s.check("the pages only reach this app, seats.aero's credit link, Google Fonts and Qatar's booking link", () => {
  const ok = ["fonts.googleapis.com", "fonts.gstatic.com", "seats.aero", "www.w3.org"];
  /* the hotel reviews link opens Google Maps for the hotel by name: a plain link, no key, nothing sent from here (the owner, Dec 5) */
  /* allowed in one file only: Qatar's award page, opened when its booking link is pressed (the owner's yes, 2026-12-05) */
  /* and the "Look up cash price" link: a plain Google Flights search in words, built in flights.js only (the owner's yes, 2026-12-06) */
  /* and, for the hotel map only (the owner's yes, 2026-12-08: Leaflet with OpenStreetMap): its pictures and the credit they ask for */
  const one = { "site/flights.js": ["booking.qatarairways.com", "www.google.com"], "site/stays.js": ["www.google.com"], "site/hotelmap.js": ["tile.openstreetmap.org", "www.openstreetmap.org"] };
  for (const p of OURS) for (const [, host] of text(p).matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) assert.ok(ok.includes(host) || one[rel(p)]?.includes(host), `${rel(p)} mentions ${host}`);
});
/* the owner's choice, Dec 7, 2026: after taking access away or banning, "Email them" opens his own mail app with a short message filled in.
   Nothing is sent by the app, and no outside service is used */
await s.check("the only email link is People's “Email them”: built in one place, for one plain address, with only a subject and a message", () => {
  const where = OURS.filter((p) => /mailto:/i.test(text(p))).map(rel);
  assert.deepEqual(where, ["site/people.js"], "an email link outside the People page");
  const t = text(ROOT + "/site/people.js");
  assert.equal((t.match(/mailto:/gi) || []).length, 1, "more than one place makes an email link");
  assert.ok(t.includes("return 'mailto:' + to + '?subject=' + encodeURIComponent('Your PointsHogger access') + '&body=' + encodeURIComponent(body);"), "the email link is built another way");
  assert.equal(t.match(/if \(typeof to !== 'string' \|\| to\.length > 254 \|\| !\/(.+?)\/\.test\(to\)\) return '';/)?.[1], "^[a-z0-9._+-]{1,64}@[a-z0-9-]+(\\.[a-z0-9-]+)+$", "the address allowed in an email link got looser");
  assert.ok(!/[?&](cc|bcc|to|from|reply-to|in-reply-to)=/i.test(t), "an email link adds a header or a person");
  /* and no other kind of link: phone, text message, script or file */
  for (const p of OURS.filter((p) => /\.(js|html)$/.test(p))) assert.ok(!/["'`(](?:tel|sms|javascript|vbscript|intent|file|blob):/i.test(text(p)), rel(p) + " has another kind of link");
});
await s.check("the Card deals page has no links at all, and names only real banks and cards", () => {
  const t = text(ROOT + "/site/cards.js");
  assert.ok(!/https?:|<a\s|href=/.test(t.replace(/<a class="btn soft" id="cd-back" href="#points">/, "")), "cards.js has a link: the page is text only");
  assert.ok(!/\byou should\b|\bapply now\b|\bguaranteed?\b/i.test(t + text(ROOT + "/site/data.js")), "advice or promises in the card deals words");
  assert.ok(!/[^t] confirmed\b/.test(t.replace(/Not confirmed/g, "")), "the card deals page calls something confirmed");
});
await s.check("no code is built from text, and links to other sites can't reach back", () => {
  for (const p of OURS.filter((p) => p.endsWith(".js"))) {
    assert.ok(!/\beval\s*\(|new Function\s*\(|document\.write|insertAdjacentHTML\([^)]*\blocation\b/.test(text(p)), rel(p));
    for (const [tag] of text(p).matchAll(/<a [^`]*?target="_blank"[^>]*>/g)) assert.match(tag, /rel="[^"]*noopener/, rel(p));
  }
  assert.match(text(ROOT + "/site/index.html"), /href="https:\/\/seats\.aero"/, "seats.aero's terms need a visible credit that links to them");
});
await s.check("every code file can be read by Node without errors", () => {
  const dir = mkdtempSync(join(tmpdir(), "pointshogger-syntax-"));
  try {
    const list = ALL.filter((p) => /\.(js|mjs)$/.test(p) && !rel(p).startsWith("test-results/"));
    for (const [i, p] of list.entries()) {
      const module = p.endsWith(".mjs") || /^\s*(import|export)\b/m.test(text(p));
      const copy = join(dir, i + (module ? ".mjs" : ".cjs"));
      copyFileSync(p, copy);
      const r = spawnSync(process.execPath, ["--check", copy], { encoding: "utf8" });
      assert.equal(r.status, 0, rel(p) + "\n" + r.stderr.split("\n").slice(0, 6).join("\n"));
    }
    return list.length + " files";
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
await s.check("everything one file borrows from another really is there", () => {
  const mods = new Map(OURS.filter((p) => p.endsWith(".js")).map((p) => [rel(p).slice(5), text(p)]));
  const offered = (t) => new Set([...t.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+([\w$]+)/g)].map((m) => m[1])
    .concat([...t.matchAll(/export\s+const\s+[^;\n]*?,\s*([A-Z_]\w*)\s*=/g)].map((m) => m[1]))
    .concat([...t.matchAll(/export\s*\{([^}]+)\}/g)].flatMap((m) => m[1].split(",").map((x) => x.trim().split(/\s+as\s+/).pop()))));
  for (const [name, t] of mods) for (const [, names, from] of t.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]\.\/([\w.]+)['"]/g)) {
    if (from === "world.js") continue;
    assert.ok(mods.has(from), `${name} needs ${from}, which isn't there`);
    const have = offered(mods.get(from));
    for (const n of names.split(",").map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) assert.ok(have.has(n), `${name} needs ${n} from ${from}`);
  }
});
await s.check("the settings that keep it private are unchanged", () => {
  const w = text(ROOT + "/wrangler.jsonc");
  assert.match(w, /"workers_dev":\s*false/); assert.match(w, /"preview_urls":\s*false/); assert.match(w, /"run_worker_first":\s*true/);
  assert.deepEqual([...w.matchAll(/"pattern":\s*"([^"]+)"/g)].map((m) => m[1]), ["pointshogger.example.com"], "the app has exactly one public address: a new name on example.com");
  assert.match(w, /"custom_domain":\s*true/, "the address must be a custom domain, not a route that could catch other pages on example.com");
  assert.match(text(ROOT + "/start.mjs"), /wrangler@\d+\.\d+\.\d+ dev --ip 127\.0\.0\.1 /, "the local copy must stay on this computer only, with a fixed wrangler version");
  assert.match(text(ROOT + "/worker.js"), /RESERVE = 10, MAX_CALLS = 450/, "the search limits changed");
});
await s.check("the Settings button is drawn as a gear: one toothed outline round a hole, not loose rays like a sun", () => {
  const d = text(ROOT + "/site/lib.js").match(/gear: '<circle cx="12" cy="12" r="3"\/><path d="([^"]+)"\/>'/)?.[1] ?? "";
  assert.ok((d.match(/m/gi) || []).length === 1 && /z$/i.test(d), "the Settings icon is separate strokes: the owner took it for something else");
});
await s.check("the app is called PointsHogger wherever people see it", () => {
  /* every file, hidden labels too. Not this one (it has to spell the old name), the handoff's history, test results,
     or Claude's own .claude folder (only a chat that owns the folder can change it) */
  const seen = ALL.filter((p) => !/^(tests\/audit\.test\.mjs|HANDOFF\.md|test-results\/.*|\.claude\/.*)$/.test(rel(p)));
  const old = seen.filter((p) => /Award(%20| )(App|Flights)|Award(Data|Planner|Login)\b|AWARD_|award[-_](app|build|test|data|syntax|live|browser)|__Host-award|Mile ?Hogger|MILEHOGGER|milehogger[-_.]/.test(rel(p) + "\n" + text(p)));
  assert.equal(old.length, 0, "The old name is still in: " + old.map(rel).join(", "));
  const page = text(ROOT + "/site/index.html");
  assert.match(page, /<title>PointsHogger<\/title>/); assert.match(page, /class="logo"[^>]*>(<svg class="mark"[\s\S]*?<\/svg>)?PointsHogger<\/a>/);
  assert.match(text(ROOT + "/site/login.js"), /6 digits for PointsHogger\./, "the sign-in code screen");
  assert.match(text(ROOT + "/worker.js"), /otpauth:\/\/totp\/PointsHogger:.*&issuer=PointsHogger`/, "the name in the authenticator app");
  assert.match(text(ROOT + "/wrangler.jsonc"), /"name": "pointshogger"[\s\S]*"database_name": "pointshogger"/);
  /* not a name anyone sees: it is mixed into every password, so it keeps the app's earlier name on purpose (the Dec 5 rename to
     PointsHogger left it alone). Changing it locks out every account */
  assert.match(text(ROOT + "/site/login.js"), /'milehogger:'\+name/, "the hidden label mixed into passwords changed");
});
await s.check("the icon is one plane everywhere, blue by default, with its own colours in every theme", () => {
  /* the colours live in door.css, which the sign-in page and the app both load */
  const page = text(ROOT + "/site/index.html"), css = text(ROOT + "/site/door.css"), tab = text(ROOT + "/site/icon.svg");
  assert.match(page, /<html[^>]*data-color="blue"/, "the look before anyone chooses");
  assert.match(page, /<link rel="icon" href="icon\.svg" type="image\/svg\+xml">/);
  assert.match(page, /<link rel="apple-touch-icon" href="icon-192\.png">/);
  const mark = page.match(/<a class="logo"[^>]*>(<svg class="mark"[\s\S]*?<\/svg>)PointsHogger<\/a>/)?.[1];
  assert.ok(mark, "the icon beside the name in the top bar is gone");
  const plane = (t) => t.match(/<clipPath id="ic"><path d="([^"]+)"/)?.[1];
  assert.ok(plane(mark) && plane(mark) === plane(tab), "icon.svg is a different drawing from the one in the top bar");
  const themes = text(ROOT + "/site/pages.js").match(/const COLORS = \[([^\]]+)\]/)[1].match(/\w+/g);
  /* green is the plain [data-color] rule; every other theme overrides it */
  const colours = (c) => css.match(new RegExp(`^\\[data-color${c === "green" ? "" : "=" + c}\\]\\{[^}]*?--i1:(#\\w{6});--i2:(#\\w{6});--i3:(#\\w{6})`, "m"))?.slice(1);
  for (const c of themes) assert.ok(colours(c), c + " has no icon colours in style.css");
  assert.equal(new Set(themes.map((c) => String(colours(c)))).size, themes.length, "two themes share icon colours");
  assert.deepEqual([...tab.matchAll(/class="i[123]"[^>]*?(?:stop-color|fill)="(#\w{6})"/g)].map((m) => m[1]), colours("blue"), "icon.svg isn't wearing the default blue");
  assert.ok(!/<script|<foreignObject|\shref=|\son\w+=|javascript:/i.test(tab), "icon.svg must be a plain drawing");
  const png = readFileSync(ROOT + "/site/icon-192.png");
  assert.deepEqual([png.toString("latin1", 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)], ["PNG", 192, 192], "the phone's home screen picture");
});
await s.check("strangers get one small sign-in page: its files are pinned, and it loads nothing of the app", () => {
  const door = text(ROOT + "/site/door.html"), w = text(ROOT + "/worker.js");
  assert.match(door, /<title>PointsHogger<\/title>/); assert.match(door, />PointsHogger<\/span>/); assert.match(door, /<body class="door">/);
  assert.deepEqual([...door.matchAll(/<(?:script|link)[^>]+?(?:src|href)="([^"]+)"/g)].map((m) => m[1]), ["icon.svg", "icon-192.png", "look.js", "door.css", "qr.js", "login.js"]);
  /* changing who can fetch what before signing in needs the owner's yes */
  assert.match(w, /export const PUBLIC = \["\/", "\/door\.css", "\/login\.js", "\/qr\.js", "\/look\.js", "\/icon\.svg", "\/icon-192\.png", "\/robots\.txt"\];/, "the files a stranger can fetch changed");
  assert.match(w, /const OWNER_FILES = \["\/people\.js"\];/);
  assert.match(text(ROOT + "/site/index.html"), /<link rel="stylesheet" href="door\.css">\n<link rel="stylesheet" href="style\.css">/, "the app loads the shared look first");
});
await s.check("Cloudflare keeps only the server's own error lines, never a record of each visit", () => {
  assert.equal(text(ROOT + "/wrangler.jsonc").match(/"observability":.*\}/)?.[0], '"observability": { "enabled": true, "logs": { "invocation_logs": false } }', "error logging is off, or it records every request");
  const w = text(ROOT + "/worker.js");
  assert.equal((w.match(/console\.\w+\(/g) || []).length, 1, "the server writes to the log in more than one place");
  assert.match(w, /const oops = \(e\) => console\.error\(e\?\.stack \?\? e\);/, "the log line is the fault only");
});
await s.check("email goes only to the owner's own address, from one place, and never carries a code, a password or the power to approve", () => {
  const w = text(ROOT + "/worker.js"), wr = text(ROOT + "/wrangler.jsonc");
  assert.equal(wr.match(/"send_email":\s*\[[^\]]*\]/)?.[0], '"send_email": [{ "name": "ALERT", "destination_address": "owner@example.com" }]');
  assert.equal((w.match(/\.send\(/g) || []).length, 1, "mail leaves the app in more than one place");
  assert.match(w, /ALERT_TO = "owner@example\.com"/);
  assert.match(w, /ALERT_FROM = "pointshogger@example\.net"/, "the sender must stay on a domain with Email Routing on (the owner's other domain)");
  assert.ok(!/RESEND|api\.resend\.com|mailchannels/i.test(w), "no outside mail service: the owner passes codes on himself (his choice, Dec 6)");
  const alerts = [...w.matchAll(/(?<!function )alert\(env, ([^;]+);/g)].map((m) => m[1]).join("\n");
  assert.ok(alerts.length > 50, "couldn't find the emails in worker.js");
  assert.ok(!/code|key|pass|secret|mail\b|email/i.test(alerts.replace(/This email can't approve anyone|change your password in Settings/g, "")), "an email names a code, a password or an email address:\n" + alerts);
});
/* the how-to skills are only useful while they match the app */
await s.check("the project's skills are all there and only point at files that exist", () => {
  const found = ALL.filter((p) => /^(claude-skills|\.claude\/skills)\/[\w-]+\/SKILL\.md$/.test(rel(p)));
  const names = found.map((p) => rel(p).split("/").at(-2));
  for (const n of ["pointshogger-build", "pointshogger-test", "pointshogger-data", "pointshogger-refresh"]) assert.ok(names.includes(n), "missing skill: " + n);
  assert.equal(new Set(names).size, names.length, "a skill is in both claude-skills and .claude/skills: keep one");
  for (const p of found) {
    const t = text(p), name = rel(p).split("/").at(-2);
    assert.match(t, new RegExp(`^---\\r?\\nname: ${name}\\r?\\ndescription: \\S`), rel(p) + " needs its name and description at the top");
    for (const [, f] of t.matchAll(/`(?:node )?((?!test-results)(?:[\w-]+\/)*[\w-]+(?:\.test)?\.(?:mjs|js|json|jsonc|css|html))\b[^`]*`/g)) assert.ok(existsSync(`${ROOT}/${f}`), `${rel(p)} points to ${f}, which isn't there`);
  }
  return found.length + " skills";
});
if (!existsSync(ROOT + "/CLAUDE.md") || !/test\.mjs/.test(text(ROOT + "/CLAUDE.md"))) s.warn("CLAUDE.md no longer says to run the tests");
s.done();
