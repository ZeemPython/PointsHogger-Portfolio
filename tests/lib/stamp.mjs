// A fingerprint of the app and its tests, so the automatic run only happens when something changed.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { ROOT } from "./check.mjs";

export function fingerprint() {
  const h = createHash("sha1");
  const walk = (dir) => {
    for (const e of readdirSync(ROOT + dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.isDirectory()) { if (["/site", "/tests"].includes(dir + "/" + e.name) || dir.startsWith("/site") || dir.startsWith("/tests")) walk(dir + "/" + e.name); }
      else if (/\.(js|mjs|json|jsonc|html|css|cmd|svg|png)$/.test(e.name)) h.update(dir + "/" + e.name + "\0").update(readFileSync(ROOT + dir + "/" + e.name)).update("\0");
    }
  };
  walk("");
  return h.digest("hex");
}
