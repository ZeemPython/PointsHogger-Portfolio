// The real server code on a throwaway database in memory, with a clock the test moves and a pretend inbox.
// Used by tests/invites.test.mjs and tests/people.test.mjs.
import { DatabaseSync } from "node:sqlite";
import worker, { totp, testMail } from "../../worker.js";

/* the database calls the server makes, done by Node's own SQLite. A batch is one transaction, as on Cloudflare */
export function d1(db) {
  const reads = (sql) => /^\s*SELECT|RETURNING/i.test(sql);
  const make = (sql, args = []) => ({
    bind: (...a) => make(sql, a),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    now: () => (reads(sql) ? { results: db.prepare(sql).all(...args), meta: { changes: 0 } } : { results: [], meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return {
    prepare: (sql) => make(sql),
    batch: async (list) => { db.exec("BEGIN"); try { const out = list.map((x) => x.now()); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; } },
  };
}

/* a clock the test moves forward */
const start = Date.now(); let ahead = 0;
Date.now = () => start + ahead * 1000;
export const wait = (secs) => { ahead += secs; };
export const HOUR = 3600, DAY = 86400;

/* the pretend inbox: the ALERT binding, as Cloudflare gives it, but kept here */
export const inbox = [];
testMail.Message = class { constructor(from, to, raw) { Object.assign(this, { from, to, raw }); } };
export const ALERT = { fail: false, async send(m) { if (this.fail) throw new Error("mail is down"); inbox.push(m); } };

export function world(extra = {}) {
  const db = new DatabaseSync(":memory:");
  const env = { DB: d1(db), APP_SECRET: "s".repeat(40), INVITE_CODE: "first-account-code-for-tests", SEATS_AERO_API_KEY: "pretend-key-for-tests", ALERT, ...extra };
  const later = [], ctx = { waitUntil(p) { later.push(p); } };
  let ipn = 0;
  async function call(e, who, method, path, body, { ip = "10.0.0." + (++ipn % 250), raw, page = false } = {}) {
    const headers = { "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json", "CF-Connecting-IP": ip };
    if (who?.cookie) headers.Cookie = who.cookie;
    const res = await worker.fetch(new Request("https://pointshogger.test" + (page ? path : "/api/" + path), { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) }), e, ctx);
    await Promise.all(later.splice(0));
    const set = res.headers.get("Set-Cookie"); if (set && who) who.cookie = set.split(";")[0];
    const text = await res.text(); let j; try { j = JSON.parse(text); } catch { j = text; }
    return { status: res.status, j, text, headers: res.headers, set };
  }
  const post = (w, p, b, o) => call(env, w, "POST", p, b, o), get = (w, p, o) => call(env, w, "GET", p, undefined, o);
  return { db, env, ctx, call, post, get };
}

const unbase32 = (s) => { let v = 0, n = 0; const o = []; for (const c of s) { v = (v << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c); n += 5; if (n >= 8) { o.push((v >>> (n - 8)) & 255); n -= 8; } v &= 255; } return new Uint8Array(o); };
/* the next authenticator code this person hasn't used yet (moves the clock on 30 seconds when needed) */
export async function code(who) {
  const at = Math.floor(Date.now() / 30000);
  if ((who.step ?? -1) >= at) { wait(30); return code(who); }
  who.step = at; return totp(who.secret, at);
}
/* from the MFA set-up step to fully signed in, the way the sign-in page does it */
export async function enroll({ post }, who) {
  const m = await post(who, "mfa", {});
  if (m.status !== 200) throw new Error("mfa: " + JSON.stringify(m.j));
  who.secret = unbase32(m.j.secret); who.step = -1;
  const r = await post(who, "mfa/confirm", { code: await code(who) });
  if (r.status !== 200) throw new Error("mfa/confirm: " + JSON.stringify(r.j));
  who.codes = r.j.codes; return r;
}
export const K = (c) => c.repeat(64);
export const step = (s) => console.log("ok  " + s);
