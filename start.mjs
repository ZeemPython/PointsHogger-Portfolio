// Starts the app on this computer only. Double-click "Start PointsHogger.cmd", or run: node start.mjs
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const port = process.env.PORT || "8765", store = process.env.POINTSHOGGER_STORE || root + "/.wrangler/local";

// This computer's own secret. It sits next to the local accounts because they can't be opened without it.
mkdirSync(store, { recursive: true });
const file = store + "/secret.txt";
if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString("hex"));

// Pass on only what is needed, not every Windows setting.
const env = { APP_SECRET: readFileSync(file, "utf8").trim(), INVITE_CODE: "local", CLOUDFLARE_INCLUDE_PROCESS_ENV: "true", WRANGLER_SEND_METRICS: "false" };
for (const k of ["PATH", "Path", "PATHEXT", "SystemRoot", "ComSpec", "TEMP", "TMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "HOME", "SEATS_AERO_API_KEY", "SEATS_AERO_BASE"]) if (process.env[k]) env[k] = process.env[k];

console.log(`\nPointsHogger: http://127.0.0.1:${port}\nInvite code for a new account on this computer: local\nFlights: ${env.SEATS_AERO_API_KEY ? "live" : "samples (no seats.aero key yet)"}\nClose this window to stop it.\n`);
spawn(`npx --yes wrangler@4.151.1 dev --ip 127.0.0.1 --port ${Number(port)} --persist-to "${store}" --show-interactive-dev-session=false --log-level warn`, { cwd: root, env, stdio: "inherit", shell: true })
  .on("exit", (c) => process.exit(c ?? 0));
