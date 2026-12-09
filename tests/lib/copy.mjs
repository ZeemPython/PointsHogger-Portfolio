// Starts a throwaway copy of the app: its own port, an empty storage folder, and never the real seats.aero key.
// It cannot touch your own accounts (.wrangler/local) or your port (8765).
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ROOT } from "./check.mjs";

export const FAKE_KEY = "pretend-key-for-tests";
export const sleep = (ms) => new Promise((z) => setTimeout(z, ms));

export function freePort() {
  return new Promise((ok, no) => {
    const s = http.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }).on("error", no);
  });
}
export function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" }); else child.kill("SIGKILL");
}
export async function remove(dir) {
  for (let i = 0; i < 20; i++) { try { rmSync(dir, { recursive: true, force: true }); return; } catch { await sleep(250); } }
}

/* seats: the pretend seats.aero to talk to. Leave it out for sample mode (no key at all). */
export async function startCopy({ seats } = {}) {
  let port = await freePort(); while (port === 8765) port = await freePort();
  const store = mkdtempSync(join(tmpdir(), "pointshogger-test-"));
  const env = { ...process.env, PORT: String(port), POINTSHOGGER_STORE: store };
  delete env.SEATS_AERO_API_KEY; delete env.SEATS_AERO_BASE;
  if (seats) Object.assign(env, { SEATS_AERO_API_KEY: FAKE_KEY, SEATS_AERO_BASE: seats.url });
  const child = spawn(process.execPath, [ROOT + "/start.mjs"], { env, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; for (const s of [child.stdout, child.stderr]) s.on("data", (d) => { log = (log + d).slice(-4000); });
  const url = `http://127.0.0.1:${port}`;
  const stop = async () => { killTree(child); await remove(store); };
  for (let i = 0; ; i++) {
    try { const r = await fetch(url + "/api/me", { signal: AbortSignal.timeout(3000) }); if (r.ok) break; } catch { /* still starting */ }
    if (i > 120 || child.exitCode !== null) { await stop(); throw new Error("The test copy didn’t start.\n" + log); }
    await sleep(500);
  }
  return { url, port, stop, log: () => log };
}
