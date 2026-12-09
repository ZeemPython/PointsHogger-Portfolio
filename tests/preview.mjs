// A throwaway copy of the app with made-up flights, to look at while building. It costs no searches
// and never touches your accounts or your copy on port 8765. Run: node tests/preview.mjs
import { startCopy } from "./lib/copy.mjs";
import { startSeats } from "./lib/seats.mjs";
import { totp } from "../worker.js";

const seats = await startSeats(), app = await startCopy({ seats });
console.log(`\nPreview: ${app.url}\nMade-up flights (try Los Angeles to London). To get in, make an account with invite code: local, then set up MFA\nEverything is thrown away when you stop it (Ctrl+C).`);
const stop = async () => { await app.stop(); seats.stop(); process.exit(0); };
for (const sign of ["SIGINT", "SIGTERM", "SIGBREAK"]) process.on(sign, stop);
/* --once: start, check it answers, and stop (how the tests try it) */
if (process.argv.includes("--once")) {
  /* whether flights are live is only told to someone signed in, so it makes a throwaway account first */
  const h = { "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json" };
  const made = await fetch(app.url + "/api/signup", { method: "POST", headers: h, body: JSON.stringify({ invite: "local", name: "preview", email: "preview@example.com", key: "a".repeat(64) }) });
  /* every account sets up MFA before anything opens */
  let cookie = (made.headers.get("set-cookie") || "").split(";")[0];
  const secret = (await (await fetch(app.url + "/api/mfa", { method: "POST", headers: { ...h, Cookie: cookie }, body: "{}" })).json()).secret ?? "";
  let v = 0, n = 0; const bytes = []; for (const c of secret) { v = (v << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c); n += 5; if (n >= 8) { bytes.push((v >>> (n - 8)) & 255); n -= 8; } v &= 255; }
  const done = await fetch(app.url + "/api/mfa/confirm", { method: "POST", headers: { ...h, Cookie: cookie }, body: JSON.stringify({ code: await totp(new Uint8Array(bytes), Math.floor(Date.now() / 30000)) }) });
  cookie = (done.headers.get("set-cookie") || "").split(";")[0];
  const page = await (await fetch(app.url, { headers: { Cookie: cookie } })).text(), door = await (await fetch(app.url)).text(), who = await (await fetch(app.url + "/api/me", { headers: { Cookie: cookie } })).json();
  const good = page.includes("app.js") && door.includes("PointsHogger") && !door.includes("app.js") && who.live === true;
  console.log(good ? "ok    the preview copy serves the app with made-up flights" : "the preview copy didn't answer properly");
  process.exitCode = good ? 0 : 1; await app.stop(); seats.stop();
}
