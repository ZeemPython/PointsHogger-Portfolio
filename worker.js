// The server. Runs on Cloudflare: logins, each account's saved data, and the hidden seats.aero key.
// Secrets (Cloudflare: Settings > Variables and Secrets, never in a file):
//   APP_SECRET          long random text; locks stored passwords and MFA secrets. Changing it breaks every login.
//   INVITE_CODE         makes the very first account, which becomes the owner. Remove it once the owner's account exists.
//   SEATS_AERO_API_KEY  without it the app shows sample flights.
// How people get in: they ask on the sign-in page, the owner approves them on the People page (signed in, with MFA),
// then passes on the one-time code shown there. Every account must set up MFA before it can use anything.
// Binding (wrangler.jsonc, not a secret): ALERT, which emails the owner's own address that someone is waiting. It carries no code and no power.

import { CITY_PHOTOS } from "./city-photos.js";

const MINUTE = 60, HOUR = 3600, DAY = 86400;
const MAX_USERS = 10, MAX_BODY = 600_000, MAX_SMALL = 16_000, MAX_PRICES = 48_000, MAX_DATA = 500_000, MAX_INVITES = 10;
const MAX_PENDING = 5, PENDING_DAYS = 14, CODE_TRIES = 5, NEW_FLIGHTS = 30, NEW_HOTELS = 10, OWNER_HOTELS = 60;
const MAX_BANS = 500, EVENT_DAYS = 90, MAX_EVENTS = 20_000, EVENTS_A_DAY = 2_000, ALERTS_AN_HOUR = 3, ALERTS_A_DAY = 10;
/* sent from a second domain: Cloudflare can send from it, while example.com's mail is hosted elsewhere and must stay that way */
const PEOPLE_LINK = "https://pointshogger.example.com/#people", ALERT_FROM = "pointshogger@example.net", ALERT_TO = "owner@example.com";
const now = () => Math.floor(Date.now() / 1000);
const enc = new TextEncoder();

/* ---------- Small helpers ---------- */
/* the only thing the server ever logs: an unexpected error */
const oops = (e) => console.error(e?.stack ?? e);
class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s) => new Uint8Array(s.match(/../g).map((x) => parseInt(x, 16)));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes) {
  let bits = 0, v = 0, out = "";
  for (const b of bytes) { v = (v << 8) | b; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } v &= 255; }
  return bits ? out + B32[(v << (5 - bits)) & 31] : out;
}
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/* keyed fingerprint: useless to a thief who has the database but not APP_SECRET */
async function seal(env, label, text) {
  const k = await crypto.subtle.importKey("raw", enc.encode(env.APP_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(label + "\0" + text)));
}
async function aes(env) {
  return crypto.subtle.importKey("raw", unhex(await seal(env, "aes", "mfa")), "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function encrypt(env, bytes, uid) {
  const iv = random(12);
  return hex(iv) + hex(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(uid) }, await aes(env), bytes));
}
async function decrypt(env, s, uid) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unhex(s.slice(0, 24)), additionalData: enc.encode(uid) }, await aes(env), unhex(s.slice(24))));
}

/* ---------- MFA: the same sum your authenticator app does (RFC 6238) ---------- */
export async function totp(secret, step) {
  const msg = new DataView(new ArrayBuffer(8));
  msg.setUint32(0, Math.floor(step / 2 ** 32)); msg.setUint32(4, step >>> 0);
  const k = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", k, msg.buffer)), o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, "0");
}
/* right now, or 30 seconds either side for slow clocks. A code works only once. */
async function checkCode(env, user, code) {
  const secret = await decrypt(env, user.secret, user.id), at = Math.floor(now() / 30);
  for (const step of [at, at - 1, at + 1]) {
    if (!same(await totp(secret, step), code)) continue;
    const r = await env.DB.prepare("UPDATE users SET last_step=? WHERE id=? AND last_step<?").bind(step, user.id, step).run();
    return r.meta.changes === 1;
  }
  return false;
}

/* ---------- Storage ---------- */
let ready;
/* users.status: pending (asked, waiting for the owner), approved (owner said yes; must type the one-time code), active (in; must also have MFA on), revoked */
function setup(env) {
  return (ready ||= env.DB.batch([
    "CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT UNIQUE NOT NULL,pass TEXT NOT NULL,secret TEXT NOT NULL,mfa INTEGER NOT NULL DEFAULT 0,last_step INTEGER NOT NULL DEFAULT 0,codes TEXT NOT NULL DEFAULT '[]',made INTEGER NOT NULL,email TEXT,status TEXT NOT NULL DEFAULT 'active',role TEXT NOT NULL DEFAULT 'user',approved INTEGER,seen INTEGER,country TEXT)",
    "CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,uid TEXT NOT NULL,stage TEXT NOT NULL,exp INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS data(uid TEXT PRIMARY KEY,ver INTEGER NOT NULL,body TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS tries(k TEXT PRIMARY KEY,n INTEGER NOT NULL,exp INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS quota(id INTEGER PRIMARY KEY,left INTEGER NOT NULL,reset INTEGER NOT NULL)",
    // max: the person's own daily limit. top and hotels: set by the owner only
    "CREATE TABLE IF NOT EXISTS caps(uid TEXT PRIMARY KEY,max INTEGER NOT NULL,top INTEGER,hotels INTEGER)",
    "CREATE TABLE IF NOT EXISTS heard(id INTEGER PRIMARY KEY,at INTEGER NOT NULL)",
    // one-time codes: only a keyed fingerprint of each code is kept, never the code. id is a public name for revoking.
    // uid empty: an invite that skips the wait. uid set: the code that finishes that approved person's access
    "CREATE TABLE IF NOT EXISTS invites(id TEXT PRIMARY KEY,hash TEXT UNIQUE NOT NULL,label TEXT NOT NULL,made INTEGER NOT NULL,exp INTEGER NOT NULL,used INTEGER,by TEXT NOT NULL,uid TEXT,tries INTEGER NOT NULL DEFAULT 0)",
    // what happened, for the owner. tag: a keyed fingerprint of the internet address, never the address
    // email: only on lines about asking, joining and banning, so the admin can act on who tried
    "CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,kind TEXT NOT NULL,uid TEXT,name TEXT,by TEXT,tag TEXT,country TEXT,note TEXT,email TEXT)",
    "CREATE INDEX IF NOT EXISTS events_at ON events(at)",
    // emails the admin banned: they can't ask or join again, invite code or not. At most 500
    "CREATE TABLE IF NOT EXISTS banned(email TEXT PRIMARY KEY,at INTEGER NOT NULL,by TEXT)",
    PRICES_TABLE,
    // for the admin's data health card: when each saved answer was kept and its size (no question, no account), and the last problem
    "CREATE TABLE IF NOT EXISTS saves(at INTEGER NOT NULL,bytes INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS health(k TEXT PRIMARY KEY,v TEXT NOT NULL,at INTEGER NOT NULL)",
    // the log can't be edited, and nothing younger than 90 days can be deleted, even by a mistake in this file
    "CREATE TRIGGER IF NOT EXISTS events_no_edit BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'the log can''t be changed'); END",
    `CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events WHEN old.at>CAST(strftime('%s','now') AS INTEGER)-${EVENT_DAYS * DAY} BEGIN SELECT RAISE(ABORT,'the log can''t be changed'); END`,
  ].map((s) => env.DB.prepare(s))).then(() => upgrade(env)).catch((e) => { ready = null; throw e; }));
}
/* price history: one line per route, cabin, flight day, day seats.aero saw it and program: that program's lowest price that day, and the airlines
   seats.aero lists for it. low 0: maybe not the day's lowest (above where a cut-off answer was cut, or a cabin that wasn't the one searched). Nothing about who searched */
const PRICES_TABLE = "CREATE TABLE IF NOT EXISTS prices(o TEXT NOT NULL,d TEXT NOT NULL,cab TEXT NOT NULL,seen TEXT NOT NULL,day TEXT NOT NULL,prog TEXT NOT NULL,miles INTEGER NOT NULL,taxes INTEGER,at INTEGER NOT NULL,air TEXT NOT NULL DEFAULT '',low INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(o,d,cab,seen,day,prog)) WITHOUT ROWID";
/* a database made before sign-up requests gets the new columns once. Its first account becomes the owner, and every account must set up MFA */
export async function upgrade(env) {
  const has = (sql) => env.DB.prepare(sql).first().then(() => true, () => false);
  if (!(await has("SELECT email,status,role,approved,seen,country FROM users LIMIT 1"))) {
    for (const c of ["email TEXT", "status TEXT NOT NULL DEFAULT 'active'", "role TEXT NOT NULL DEFAULT 'user'", "approved INTEGER", "seen INTEGER", "country TEXT"]) await env.DB.prepare("ALTER TABLE users ADD COLUMN " + c).run().catch(() => {});
    await env.DB.prepare("UPDATE users SET role='owner' WHERE id=(SELECT id FROM users ORDER BY made,id LIMIT 1) AND NOT EXISTS(SELECT 1 FROM users WHERE role='owner')").run();
  }
  if (!(await has("SELECT uid,tries FROM invites LIMIT 1"))) for (const c of ["uid TEXT", "tries INTEGER NOT NULL DEFAULT 0"]) await env.DB.prepare("ALTER TABLE invites ADD COLUMN " + c).run().catch(() => {});
  if (!(await has("SELECT top,hotels FROM caps LIMIT 1"))) for (const c of ["top INTEGER", "hotels INTEGER"]) await env.DB.prepare("ALTER TABLE caps ADD COLUMN " + c).run().catch(() => {});
  // the log from before banned emails gets an email column; adding one changes no line
  if (!(await has("SELECT email FROM events LIMIT 1"))) await env.DB.prepare("ALTER TABLE events ADD COLUMN email TEXT").run().catch(() => {});
  // the first price history kept only the cheapest program: its lines move to the new shape, all or nothing. Adding the two columns
  // comes first on purpose: on a table already moved it fails, which undoes the whole batch, so nothing is ever moved twice
  if (!(await has("SELECT air,low FROM prices LIMIT 1"))) await env.DB.batch(["ALTER TABLE prices ADD COLUMN air TEXT NOT NULL DEFAULT ''", "ALTER TABLE prices ADD COLUMN low INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE prices RENAME TO prices_old", PRICES_TABLE, "INSERT INTO prices(o,d,cab,seen,day,prog,miles,taxes,at,air,low) SELECT o,d,cab,seen,day,prog,miles,taxes,at,air,low FROM prices_old",
    "DROP TABLE prices_old"].map((s) => env.DB.prepare(s))).catch(oops);
  await env.DB.batch(["CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email)", "CREATE UNIQUE INDEX IF NOT EXISTS one_owner ON users(role) WHERE role='owner'",
    "CREATE INDEX IF NOT EXISTS events_uid ON events(uid,id)", "CREATE INDEX IF NOT EXISTS events_kind ON events(kind,id)"].map((s) => env.DB.prepare(s)));
}
/* adds by (one, unless told) to a counter that empties itself after secs, and says where it is now */
async function bump(env, k, secs, by = 1) {
  const t = now();
  return (await env.DB.prepare("INSERT INTO tries(k,n,exp) VALUES(?1,?4,?2) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN exp<=?3 THEN ?4 ELSE n+?4 END,exp=CASE WHEN exp<=?3 THEN ?2 ELSE exp END RETURNING n")
    .bind(k, t + secs, t, by).first()).n;
}
/* counts an attempt before checking it, so many guesses at once can't slip through */
async function limit(env, k, max, secs, message = "Too many tries. Wait a while, then try again.") {
  if ((await bump(env, k, secs)) > max) throw new Fail(429, message);
}
const forget = (env, k) => env.DB.prepare("DELETE FROM tries WHERE k=?").bind(k).run();

/* ---------- Sessions: the browser holds a random ticket, the server keeps only its fingerprint ---------- */
const COOKIE = "__Host-pointshogger";
function cookie(value, age) { return `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`; }
/* stages: gate (approved, password right, one-time code still to type), enroll (in, MFA still to set up), code (password right, MFA code wanted), full */
async function newSession(env, uid, stage, old) {
  const token = hex(random(32)), age = stage === "full" ? 30 * DAY : 15 * MINUTE, t = now();
  const q = [env.DB.prepare("DELETE FROM sessions WHERE exp<=?").bind(t), env.DB.prepare("DELETE FROM tries WHERE exp<=?").bind(t),
    // invites used or expired more than 30 days ago are forgotten
    env.DB.prepare("DELETE FROM invites WHERE COALESCE(used,exp)<?").bind(t - 30 * DAY),
    // requests nobody answered go after 14 days, with a line in the log (at most 5 wait at once), and the log keeps 90 days
    env.DB.prepare("INSERT INTO events(at,kind,uid,name,email,country) SELECT ?,'expired',id,name,email,country FROM users WHERE status='pending' AND made<?").bind(t, t - PENDING_DAYS * DAY),
    env.DB.prepare("DELETE FROM users WHERE status='pending' AND made<?").bind(t - PENDING_DAYS * DAY),
    env.DB.prepare("DELETE FROM events WHERE at<?").bind(t - EVENT_DAYS * DAY),
    env.DB.prepare("INSERT INTO sessions(id,uid,stage,exp) VALUES(?,?,?,?)").bind(await sha256(token), uid, stage, t + age)];
  if (old) q.push(env.DB.prepare("DELETE FROM sessions WHERE id=?").bind(old));
  await env.DB.batch(q);
  return cookie(token, age);
}
/* a session only counts while the account is in the state its stage needs: a revoked person is out on their very next request */
const FITS = { gate: (u) => u.status === "approved", enroll: (u) => u.status === "active" && !u.mfa, code: (u) => u.status === "active" && !!u.mfa, full: (u) => u.status === "active" && !!u.mfa };
async function session(req, env) {
  const m = (req.headers.get("Cookie") || "").match(/(?:^|; )__Host-pointshogger=([0-9a-f]{64})(?:;|$)/);
  if (!m) return null;
  const s = await env.DB.prepare("SELECT s.id sid,s.stage,u.* FROM sessions s JOIN users u ON u.id=s.uid WHERE s.id=? AND s.exp>?").bind(await sha256(m[1]), now()).first();
  return s && FITS[s.stage]?.(s) ? s : null;
}

/* ---------- The log: what happened, never a password, code, cookie or internet address ---------- */
const IMPORTANT = new Set(["owner-made", "joined", "approved", "denied", "code-new", "code-used", "mfa-on", "mfa-reset", "revoked", "restored", "deleted", "limits", "signed-in", "password", "recovery-used", "banned", "unbanned"]);
async function note(env, kind, { uid = null, name = null, by = null, tag = null, country = null, text = null, email = null } = {}) {
  try {
    // ordinary lines stop at 2,000 a day or 20,000 kept; the important ones are always written
    if (!IMPORTANT.has(kind) && ((await bump(env, "events:" + today(), DAY)) > EVENTS_A_DAY || (await env.DB.prepare("SELECT COUNT(*) n FROM events").first()).n >= MAX_EVENTS)) return;
    await env.DB.prepare("INSERT INTO events(at,kind,uid,name,by,tag,country,note,email) VALUES(?,?,?,?,?,?,?,?,?)").bind(now(), kind, uid, name, by, tag, country, text == null ? null : String(text).slice(0, 120), email).run();
  } catch (e) { oops(e); }
}
/* a short keyed fingerprint of the internet address: "same network as last time" without keeping the address */
const netTag = async (env, ip) => (await seal(env, "net", ip)).slice(0, 16);
const country = (req) => String(req.cf?.country ?? req.headers.get("CF-IPCountry") ?? "").replace(/[^A-Z]/g, "").slice(0, 2) || null;

/* ---------- Email to the owner only: who is waiting, never a code or a password, and no power in it ---------- */
const clean = (v) => String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim();
/* at most 3 an hour (then one line saying more are waiting) and 10 a day, so a flood of requests can't flood the inbox */
async function alert(env, subject, lines) {
  try {
    const hour = await bump(env, "alert:" + Math.floor(now() / HOUR), HOUR), day = await bump(env, "alertday:" + today(), DAY);
    if (hour > ALERTS_AN_HOUR + 1 || day > ALERTS_A_DAY + 1) return;
    if (hour > ALERTS_AN_HOUR || day > ALERTS_A_DAY) { subject = "PointsHogger: more people are waiting"; lines = ["More requests came in. No more emails about them " + (day > ALERTS_A_DAY ? "today." : "this hour."), "See who is waiting: " + PEOPLE_LINK]; }
    await send(env, subject, lines);
  } catch (e) { oops(e); }
}
/* the tests put a pretend inbox here (Node has no cloudflare:email). Never set on Cloudflare */
export const testMail = { Message: null };
/* the one place mail leaves the app. Only to the owner's own verified address, fixed in wrangler.jsonc */
async function send(env, subject, lines) {
  if (!env.ALERT) return;
  const raw = [`From: PointsHogger <${ALERT_FROM}>`, `To: ${ALERT_TO}`, `Subject: ${clean(subject)}`, `Date: ${new Date(now() * 1000).toUTCString()}`, `Message-ID: <${crypto.randomUUID()}@example.net>`,
    "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "", ...lines.map(clean), ""].join("\r\n");
  const Message = testMail.Message ?? (await import("cloudflare:email")).EmailMessage;
  await env.ALERT.send(new Message(ALERT_FROM, ALERT_TO, raw));
}

/* ---------- Checks on what people send ---------- */
/* the one answer to every failed sign-in: wrong name, wrong password, waiting for approval, access taken away */
const NO_SIGN_IN = "Wrong username or password, or not approved yet.";
const reply = (body, headers = {}) => Response.json(body, { headers });
const withCookie = (body, c) => reply(body, { "Set-Cookie": c });
function name(v) {
  const s = String(v ?? "").trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,30}$/.test(s)) throw new Fail(400, "Usernames are 3 to 30 letters, numbers, dots or dashes.");
  return s;
}
/* the browser already scrambled the password 600,000 times; the real password never reaches the server */
function passKey(v) { if (!/^[0-9a-f]{64}$/.test(v ?? "")) throw new Fail(400, "Reload the page and try again."); return v; }
const digits = (v) => String(v ?? "").replace(/[\s-]/g, "").toLowerCase();
const stagesOk = (me, ...stages) => { if (!me || !stages.includes(me.stage)) throw new Fail(401, "Sign in again."); };

/* the strict email shape another project's contact form uses: lower case, no line breaks, 254 characters at most */
function email(v) {
  const s = String(v ?? "").trim().toLowerCase();
  if (s.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s)) throw new Fail(400, "That email address doesn’t look right.");
  return s;
}
/* a banned email is compared the way it was typed at sign-up: small letters, and no spaces anywhere */
const banKey = (v) => email(String(v ?? "").replace(/\s+/g, ""));
const isBanned = async (env, mail) => !!(await env.DB.prepare("SELECT 1 FROM banned WHERE email=?").bind(mail).first());

/* ---------- The owner: made once, by the first sign-up that carries INVITE_CODE. There is no other way to become one ---------- */
const isOwner = (me) => me?.stage === "full" && me.role === "owner";
/* checked on the server for every call: the page saying "owner" proves nothing */
async function ownerOnly(env, me) {
  stagesOk(me, "full");
  if (!isOwner(me)) throw new Fail(403, "Only the app’s admin can do that.");
}
/* approving, revoking, deleting and changing limits also need a fresh MFA code. One code unlocks these for 10 minutes on this device */
async function fresh(env, me, body) {
  const k = "fresh:" + me.sid;
  if (await env.DB.prepare("SELECT 1 FROM tries WHERE k=? AND exp>?").bind(k, now()).first()) return;
  if (!digits(body.code)) throw new Fail(403, "Type a code from your authenticator app first.");
  try { await secondStep(env, me, body.code); } catch (e) { throw new Fail(e.status === 401 ? 403 : e.status ?? 500, e.message); }
  await env.DB.prepare("INSERT INTO tries(k,n,exp) VALUES(?1,1,?2) ON CONFLICT(k) DO UPDATE SET exp=?2").bind(k, now() + 10 * MINUTE).run();
}
const unlocked = async (env, me) => !!(await env.DB.prepare("SELECT 1 FROM tries WHERE k=? AND exp>?").bind("fresh:" + me.sid, now()).first());
/* the person an owner action is about. Never the owner (it can't revoke, delete or ban itself), except to set its own daily searches */
const isId36 = (v) => /^[0-9a-f-]{36}$/.test(v ?? "");
async function person(env, body, self = false) {
  if (!isId36(body.id)) throw new Fail(400, "That person isn’t right.");
  const u = await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(body.id).first();
  if (!u) throw new Fail(404, "That person is no longer here.");
  if (u.role === "owner" && !self) throw new Fail(403, "That’s your own account.");
  return u;
}

/* 24 characters from 31 that can't be mixed up (no 0, 1, I, L or O): about 119 bits, typed in groups of 4 */
const ALPHA = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
function newInvite() {
  let out = "";
  while (out.length < 24) for (const b of random(32)) if (b < 248 && out.length < 24) out += ALPHA[b % 31];
  return out;
}
const groups = (code) => code.match(/.{4}/g).join("-");
/* small or capital letters, spaces and dashes all work */
const inviteKey = (v) => { const s = String(v ?? "").replace(/[\s-]/g, "").toUpperCase(); return /^[2-9A-HJKMNP-Z]{24}$/.test(s) ? s : null; };
function inviteLabel(v) {
  const s = String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\s+/g, " ").trim();
  if (!s || s.length > 40) throw new Fail(400, "Say who it’s for, in 40 characters or fewer.");
  return s;
}
/* the one-time code that finishes an approved person's access: one at a time, 7 days, 5 tries, only its fingerprint kept */
async function accessCode(env, me, u) {
  const code = newInvite(), id = base32(random(10)).toLowerCase(), t = now();
  await env.DB.batch([env.DB.prepare("DELETE FROM invites WHERE uid=?").bind(u.id),
    env.DB.prepare("INSERT INTO invites(id,hash,label,made,exp,by,uid) VALUES(?,?,?,?,?,?,?)").bind(id, await seal(env, "invite", code), u.name, t, t + 7 * DAY, me.id, u.id)]);
  await note(env, "code-new", { uid: u.id, name: u.name, by: me.name });
  return passOn(u, groups(code));
}
/* how the code reaches the person: today it is shown to the owner once, to pass on himself. An email could be sent from here later */
const passOn = (u, code) => ({ code, to: u.email });
/* the same answer for every request, whether it was saved, the name or email was taken, or the queue was full */
const SENT = { sent: true };

async function recoveryCodes(env, uid) {
  const list = Array.from({ length: 8 }, () => base32(random(10)).toLowerCase().match(/.{4}/g).join("-"));
  return { list, sealed: JSON.stringify(await Promise.all(list.map((c) => seal(env, "recovery" + uid, digits(c))))) };
}
/* a 6-digit code from the authenticator app, or a recovery code (which is then used up) */
async function secondStep(env, me, raw) {
  // counted separately for new sign-ins, so a thief guessing there can't stop you changing your password
  const code = digits(raw), k = "code:" + me.stage + me.id;
  await limit(env, k, 10, HOUR);
  let ok = false;
  if (/^\d{6}$/.test(code)) ok = await checkCode(env, me, code);
  else if (/^[a-z2-7]{16}$/.test(code)) {
    const s = await seal(env, "recovery" + me.id, code), left = JSON.parse(me.codes).filter((x) => x !== s);
    if (left.length < JSON.parse(me.codes).length) {
      const r = await env.DB.prepare("UPDATE users SET codes=? WHERE id=? AND codes=?").bind(JSON.stringify(left), me.id, me.codes).run();
      ok = r.meta.changes === 1;
    }
  }
  if (!ok) throw new Fail(401, "That code didn’t work. Wait for a new one and try again.");
  await forget(env, k);
  if (!/^\d{6}$/.test(code)) await note(env, "recovery-used", { uid: me.id, name: me.name });
}
/* already signed in, but about to change how the account is locked: ask for the password again, and a code */
async function proveItsYou(env, me, body) {
  const k = "pw:" + me.id;
  await limit(env, k, 10, HOUR);
  if (!same(await seal(env, "pass" + me.id, passKey(body.key)), me.pass)) throw new Fail(403, "Your current password isn’t right.");
  if (me.mfa) try { await secondStep(env, me, body.code); } catch (e) { throw new Fail(e.status === 401 ? 403 : e.status ?? 500, e.message); }
  await forget(env, k);
}

/* ---------- What the app can ask for ---------- */
const API = {
  /* whether seats.aero is set up, and who the owner is, are told only to someone signed in. The owner also hears how many are waiting */
  async "GET /api/me"({ me, env }) {
    const full = me?.stage === "full", own = isOwner(me);
    return reply({ name: me?.name ?? null, stage: me?.stage ?? null, mfa: full && !!me.mfa, live: full && !!env.SEATS_AERO_API_KEY, owner: own,
      ...(own && { waiting: (await env.DB.prepare("SELECT COUNT(*) n FROM users WHERE status='pending'").first()).n }) });
  },

  /* Anyone may ask to join; the owner decides. An invite code from the owner (or INVITE_CODE, which makes the first account the owner) skips the wait.
     Asking never signs anyone in, and always gets the same answer, so nobody can find out which names or emails exist */
  async "POST /api/signup"({ env, ctx, body, ip, tag, place }) {
    await limit(env, "signup:" + ip, 10, HOUR);
    await limit(env, "signups", 60, HOUR, "Too many new accounts are being tried right now. Wait an hour, then try again.");
    const n = name(body.name), key = passKey(body.key), mail = email(body.email), raw = String(body.invite ?? "").trim(), t = now();
    // a box people can't see: a bot that fills it in is told it worked, and nothing happens
    if (String(body.website ?? "") !== "") return reply(SENT);
    const boot = !!env.INVITE_CODE && same(await sha256(raw), await sha256(env.INVITE_CODE)), code = !boot && inviteKey(raw);
    let hash = null;
    // typing a code that isn't right does nothing at all: nothing is saved, the log doesn't grow, no email goes out. Only leaving the box empty asks to join
    if (raw !== "" && !boot && !code) throw new Fail(403, "That invite code isn’t right.");
    if (code) {
      hash = await seal(env, "invite", code);
      // used up in one step, so two people sending the same code at once can't both get in. A code for an approved person is never an invite
      const r = await env.DB.prepare("UPDATE invites SET used=?1 WHERE hash=?2 AND used IS NULL AND exp>?1 AND uid IS NULL").bind(t, hash).run();
      if (r.meta.changes !== 1) throw new Fail(403, "That invite code isn’t right.");
    }
    const uid = crypto.randomUUID(), pass = await seal(env, "pass" + uid, key), secret = await encrypt(env, random(20), uid);
    if (boot || hash) {
      // the first account made with INVITE_CODE is the owner, for good: the database allows only one
      // a banned email gets the very answer a taken one does, and the code isn't used up
      const made = await env.DB.prepare("INSERT OR IGNORE INTO users(id,name,email,pass,secret,made,status,role,approved,country) SELECT ?1,?2,?3,?4,?5,?6,'active',CASE WHEN ?7 AND NOT EXISTS(SELECT 1 FROM users WHERE role='owner') THEN 'owner' ELSE 'user' END,?6,?8 WHERE (SELECT COUNT(*) FROM users)<?9 AND NOT EXISTS(SELECT 1 FROM banned WHERE email=?3)")
        .bind(uid, n, mail, pass, secret, t, boot ? 1 : 0, place, MAX_USERS).run();
      if (made.meta.changes !== 1) {
        // the invite code still works for another username
        if (hash) await env.DB.prepare("UPDATE invites SET used=NULL WHERE hash=? AND used=?").bind(hash, t).run();
        if (await isBanned(env, mail)) await note(env, "request-dropped", { name: n, email: mail, tag, country: place, text: "banned email, with an invite code" });
        throw new Fail(409, "That username or email can’t be used. Try another.");
      }
      await env.DB.prepare("INSERT OR IGNORE INTO data(uid,ver,body) VALUES(?,0,'{}')").bind(uid).run();
      const role = (await env.DB.prepare("SELECT role FROM users WHERE id=?").bind(uid).first()).role;
      await note(env, role === "owner" ? "owner-made" : "joined", { uid, name: n, email: mail, tag, country: place, text: boot ? "with INVITE_CODE" : "with an invite code" });
      // in, but nothing works until MFA is set up
      return withCookie({ stage: "enroll" }, await newSession(env, uid, "enroll"));
    }
    // 3 requests a day from one network, 20 a day in all, 5 waiting at once, 10 accounts at most, and never a banned email. Past any of them: the same answer, and nothing saved
    const roomy = (await bump(env, "ask:" + ip, DAY)) <= 3 & (await bump(env, "asks:" + today(), DAY)) <= 20, banned = await isBanned(env, mail);
    const made = roomy && !banned && (await env.DB.prepare("INSERT OR IGNORE INTO users(id,name,email,pass,secret,made,status,country) SELECT ?1,?2,?3,?4,?5,?6,'pending',?7 WHERE (SELECT COUNT(*) FROM users)<?8 AND (SELECT COUNT(*) FROM users WHERE status='pending')<?9 AND NOT EXISTS(SELECT 1 FROM banned WHERE email=?3)")
      .bind(uid, n, mail, pass, secret, t, place, MAX_USERS, MAX_PENDING).run()).meta.changes === 1;
    if (!made) { await note(env, "request-dropped", { name: n, email: mail, tag, country: place, text: banned ? "banned email" : roomy ? "name or email taken, or the list is full" : "too many requests" }); return reply(SENT); }
    await note(env, "asked", { uid, name: n, email: mail, tag, country: place });
    const waiting = (await env.DB.prepare("SELECT COUNT(*) n FROM users WHERE status='pending'").first()).n;
    // sent after answering, so how long the answer takes says nothing
    ctx.waitUntil(alert(env, "PointsHogger: " + n + " asked to join", [`${n} asked to join PointsHogger at ${new Date(t * 1000).toISOString().replace("T", " ").slice(0, 16)} UTC.`, `${waiting} waiting now.`,
      "This email can't approve anyone. To decide, sign in and open People:", PEOPLE_LINK]));
    return reply(SENT);
  },

  async "POST /api/login"({ env, body, ip, tag, place, me }) {
    const n = name(body.name), key = passKey(body.key), k = "login:" + n + ip;
    await limit(env, "ip:" + ip, 40, 15 * MINUTE);
    await limit(env, "name:" + n, 100, HOUR);
    await limit(env, k, 10, 15 * MINUTE);
    const u = await env.DB.prepare("SELECT * FROM users WHERE name=?").bind(n).first();
    const good = same(await seal(env, "pass" + (u?.id ?? ""), key), u?.pass ?? "");
    if (!u || !good) {
      // 5 lines an hour per network, then one saying there were more
      const c = await bump(env, "failed:" + tag, HOUR);
      if (c <= 6) await note(env, c <= 5 ? "signin-failed" : "signin-failed-more", { uid: u?.id ?? null, name: u ? n : "unknown name", tag, country: place });
      throw new Fail(401, NO_SIGN_IN);
    }
    // a right password on an account that can't sign in gets the very same answer as a wrong one, so nobody can use this page to check a password.
    // The owner sees the real reason in the log (5 lines an hour per network, like failed sign-ins)
    if (u.status === "pending" || u.status === "revoked") {
      const c = await bump(env, "failed:" + tag, HOUR);
      if (c <= 6) await note(env, c <= 5 ? "signin-blocked" : "signin-failed-more", { uid: u.id, name: n, tag, country: place, text: u.status === "pending" ? "right password, still waiting for approval" : "right password, access taken away" });
      throw new Fail(401, NO_SIGN_IN);
    }
    await forget(env, k);
    const stage = u.status === "approved" ? "gate" : u.mfa ? "code" : "enroll";
    return withCookie({ stage }, await newSession(env, u.id, stage, me?.sid));
  },

  async "POST /api/code"({ env, me, body, tag, place }) {
    stagesOk(me, "code");
    await secondStep(env, me, body.code);
    await signedIn(env, me, tag, place);
    return withCookie({ stage: "full" }, await newSession(env, me.id, "full", me.sid));
  },

  /* the code the owner passed on: proves the approved person is who asked. 5 wrong tries end it */
  async "POST /api/activate"({ env, me, body, tag }) {
    stagesOk(me, "gate");
    await limit(env, "activate:" + me.id, 10, HOUR);
    const code = inviteKey(body.code), t = now();
    // counted before checking, so many guesses at once can't slip through
    const row = await env.DB.prepare("UPDATE invites SET tries=tries+1 WHERE uid=? AND used IS NULL AND exp>? AND tries<? RETURNING hash,tries").bind(me.id, t, CODE_TRIES).first();
    if (!row || !code || !same(await seal(env, "invite", code), row.hash)) {
      await note(env, "code-failed", { uid: me.id, name: me.name, tag });
      throw new Fail(403, row && row.tries < CODE_TRIES ? "That code isn’t right. Check it and try again." : "That code no longer works. Ask for a new one.");
    }
    const [used] = await env.DB.batch([env.DB.prepare("UPDATE invites SET used=? WHERE hash=? AND used IS NULL").bind(t, row.hash),
      env.DB.prepare("UPDATE users SET status='active' WHERE id=? AND status='approved'").bind(me.id),
      env.DB.prepare("INSERT OR IGNORE INTO data(uid,ver,body) VALUES(?,0,'{}')").bind(me.id)]);
    if (used.meta.changes !== 1) throw new Fail(403, "That code no longer works. Ask for a new one.");
    await note(env, "code-used", { uid: me.id, name: me.name, tag });
    return withCookie({ stage: "enroll" }, await newSession(env, me.id, "enroll", me.sid));
  },

  /* MFA is required for every account and can't be turned off. It is set up once, right after getting in, with a brand new secret */
  async "POST /api/mfa"({ env, me }) {
    stagesOk(me, "enroll");
    const fresh = random(20), secret = base32(fresh);
    const r = await env.DB.prepare("UPDATE users SET secret=?,last_step=0 WHERE id=? AND mfa=0").bind(await encrypt(env, fresh, me.id), me.id).run();
    if (r.meta.changes !== 1) throw new Fail(409, "Your authenticator app is already set up.");
    return reply({ secret, uri: `otpauth://totp/PointsHogger:${encodeURIComponent(me.name)}?secret=${secret}&issuer=PointsHogger` });
  },

  async "POST /api/mfa/confirm"({ env, me, body, tag, place }) {
    stagesOk(me, "enroll");
    await secondStep(env, { ...me, codes: "[]" }, body.code);
    const r = await recoveryCodes(env, me.id);
    const done = await env.DB.prepare("UPDATE users SET mfa=1,codes=? WHERE id=? AND mfa=0 AND secret=?").bind(r.sealed, me.id, me.secret).run();
    if (done.meta.changes !== 1) throw new Fail(409, "Your authenticator set-up changed on another device. Start again.");
    await env.DB.prepare("DELETE FROM sessions WHERE uid=? AND id<>?").bind(me.id, me.sid).run();
    await note(env, "mfa-on", { uid: me.id, name: me.name, tag });
    await signedIn(env, me, tag, place);
    return withCookie({ stage: "full", codes: r.list }, await newSession(env, me.id, "full", me.sid));
  },

  async "POST /api/logout"({ env, me }) {
    if (me) { await env.DB.prepare("DELETE FROM sessions WHERE id=?").bind(me.sid).run(); await note(env, "signed-out", { uid: me.id, name: me.name }); }
    return withCookie({ ok: true }, cookie("", 0));
  },

  /* needs the old password and a fresh code, then signs out every other device */
  async "POST /api/password"({ env, me, body }) {
    stagesOk(me, "full");
    const next = passKey(body.next);
    await proveItsYou(env, me, body);
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET pass=? WHERE id=?").bind(await seal(env, "pass" + me.id, next), me.id),
      env.DB.prepare("DELETE FROM sessions WHERE uid=? AND id<>?").bind(me.id, me.sid)]);
    await note(env, "password", { uid: me.id, name: me.name });
    return reply({ ok: true });
  },

  /* the owner makes a one-time code for one person he trusts: signing up with it skips the wait. It is shown once, here, and only its fingerprint is kept */
  async "POST /api/invite"({ env, me, body }) {
    await ownerOnly(env, me);
    await limit(env, "invite:" + me.id, 20, HOUR, "That’s 20 invite codes this hour. Wait a while, then try again.");
    const label = inviteLabel(body.label), code = newInvite(), id = base32(random(10)).toLowerCase(), t = now(), exp = t + 7 * DAY;
    const r = await env.DB.prepare("INSERT INTO invites(id,hash,label,made,exp,by) SELECT ?1,?2,?3,?4,?5,?6 WHERE (SELECT COUNT(*) FROM invites WHERE used IS NULL AND exp>?4 AND uid IS NULL)<?7")
      .bind(id, await seal(env, "invite", code), label, t, exp, me.id, MAX_INVITES).run();
    if (r.meta.changes !== 1) throw new Fail(409, "You already have 10 open invite codes. Revoke one first.");
    return reply({ id, label, made: t, exp, code: groups(code) });
  },
  /* never the codes: they aren't kept */
  async "GET /api/invites"({ env, me }) {
    await ownerOnly(env, me);
    const r = await env.DB.prepare("SELECT id,label,made,exp,used FROM invites WHERE uid IS NULL ORDER BY made DESC LIMIT 100").all();
    return reply({ invites: r.results.map((x) => ({ id: x.id, label: x.label, made: x.made, exp: x.exp, used: x.used != null })) });
  },
  async "POST /api/invite/revoke"({ env, me, body }) {
    await ownerOnly(env, me);
    if (!/^[a-z2-7]{16}$/.test(body.id ?? "")) throw new Fail(400, "That invite isn’t right.");
    const r = await env.DB.prepare("DELETE FROM invites WHERE id=? AND used IS NULL AND uid IS NULL").bind(body.id).run();
    if (r.meta.changes !== 1) throw new Fail(404, "That invite was already used or revoked.");
    return reply({ ok: true });
  },

  /* ---------- People: owner only. Who is waiting, who is in, and what happened ---------- */
  async "GET /api/people"({ env, me }) {
    await ownerOnly(env, me);
    const d = today(), r = await env.DB.prepare(`SELECT u.id,u.name,u.email,u.status,u.role,u.made,u.approved,u.seen,u.mfa,u.country,c.max,c.top,c.hotels,
      (SELECT n FROM tries WHERE k='day:'||?1||u.id AND exp>?2) used,(SELECT n FROM tries WHERE k='hotels:'||u.id AND exp>?2) hused,
      (SELECT exp FROM invites WHERE uid=u.id AND used IS NULL AND exp>?2 AND tries<?3) code FROM users u LEFT JOIN caps c ON c.uid=u.id ORDER BY u.made`).bind(d, now(), CODE_TRIES).all();
    const bans = (await env.DB.prepare("SELECT email,at,by FROM banned ORDER BY at DESC LIMIT ?").bind(MAX_BANS).all()).results, out = r.results.map((u) => {
      const own = u.role === "owner";
      return { id: u.id, name: u.name, email: u.email, status: u.status, owner: own, made: u.made, approved: u.approved, seen: u.seen, mfa: !!u.mfa, country: u.country,
        used: u.used ?? 0, ...limits(u, own), hused: u.hused ?? 0, code: u.code ?? null, banned: bans.some((b) => b.email === u.email) }; });
    // who tried to join: asked, approved, denied, expired, joined with a code, and turned away (over a limit, taken, or a banned email). The newest 20
    const tried = (await env.DB.prepare("SELECT id,at,kind,uid,name,email,country,note FROM events WHERE kind IN ('asked','approved','denied','expired','request-dropped','joined') ORDER BY id DESC LIMIT 20").all()).results;
    return reply({ waiting: out.filter((u) => u.status === "pending"), people: out.filter((u) => u.status !== "pending"), tried, bans, unlocked: await unlocked(env, me), health: await health(env) });
  },
  /* approving gives a one-time code, shown here once for the owner to pass on. The person also needs their own password, then sets up MFA */
  async "POST /api/people/approve"({ env, me, body }) {
    await ownerOnly(env, me); await fresh(env, me, body);
    const u = await person(env, body);
    const r = await env.DB.prepare("UPDATE users SET status='approved',approved=? WHERE id=? AND status='pending' AND NOT EXISTS(SELECT 1 FROM banned WHERE email=users.email)").bind(now(), u.id).run();
    if (r.meta.changes !== 1) throw new Fail(409, "That request was already answered.");
    await note(env, "approved", { uid: u.id, name: u.name, email: u.email, by: me.name });
    return reply(await accessCode(env, me, u));
  },
  /* no: the request is removed, and the name and email can be used again */
  async "POST /api/people/deny"({ env, me, body }) {
    await ownerOnly(env, me);
    const u = await person(env, body);
    const r = await env.DB.prepare("DELETE FROM users WHERE id=? AND status='pending'").bind(u.id).run();
    if (r.meta.changes !== 1) throw new Fail(409, "That request was already answered.");
    await note(env, "denied", { uid: u.id, name: u.name, email: u.email, by: me.name });
    return reply({ ok: true });
  },
  /* a new code for someone approved who hasn't typed theirs yet: the old one stops working */
  async "POST /api/people/code"({ env, me, body }) {
    await ownerOnly(env, me); await fresh(env, me, body);
    const u = await person(env, body);
    if (u.status !== "approved") throw new Fail(409, "Only someone approved who hasn’t got in yet needs a code.");
    return reply(await accessCode(env, me, u));
  },
  /* out at once: every session ends in the same step. Saved data is kept until the account is deleted */
  async "POST /api/people/revoke"({ env, me, body }) {
    await ownerOnly(env, me); await fresh(env, me, body);
    const u = await person(env, body);
    const [r] = await env.DB.batch([env.DB.prepare("UPDATE users SET status='revoked' WHERE id=? AND status IN ('approved','active')").bind(u.id),
      env.DB.prepare("DELETE FROM sessions WHERE uid=?").bind(u.id), env.DB.prepare("DELETE FROM invites WHERE uid=?").bind(u.id)]);
    if (r.meta.changes !== 1) throw new Fail(409, "That account isn’t open.");
    await note(env, "revoked", { uid: u.id, name: u.name, by: me.name });
    return reply({ ok: true });
  },
  /* gives access back: straight in if their MFA is still set up, otherwise a new code to pass on */
  async "POST /api/people/restore"({ env, me, body }) {
    await ownerOnly(env, me); await fresh(env, me, body);
    const u = await person(env, body);
    if (await isBanned(env, u.email)) throw new Fail(409, "That email is banned. Unban it first.");
    const r = await env.DB.prepare("UPDATE users SET status=CASE WHEN mfa=1 THEN 'active' ELSE 'approved' END WHERE id=? AND status='revoked'").bind(u.id).run();
    if (r.meta.changes !== 1) throw new Fail(409, "That account isn’t closed.");
    await note(env, "restored", { uid: u.id, name: u.name, by: me.name });
    return reply(u.mfa ? { ok: true } : await accessCode(env, me, u));
  },
  /* the account and its saved data go. The log keeps its lines */
  async "POST /api/people/delete"({ env, me, body }) {
    await ownerOnly(env, me); await fresh(env, me, body);
    const u = await person(env, body);
    await env.DB.batch(["DELETE FROM users WHERE id=?", "DELETE FROM data WHERE uid=?", "DELETE FROM caps WHERE uid=?", "DELETE FROM sessions WHERE uid=?", "DELETE FROM invites WHERE uid=?"].map((s) => env.DB.prepare(s).bind(u.id)));
    await note(env, "deleted", { uid: u.id, name: u.name, by: me.name });
    return reply({ ok: true });
  },
  /* someone lost their phone and recovery codes: signed out everywhere, MFA wiped, and a new code to get in and set it up again. Their saved data stays */
  async "POST /api/people/mfa"({ env, me, body }) {
    await ownerOnly(env, me); await fresh(env, me, body);
    const u = await person(env, body);
    const [r] = await env.DB.batch([env.DB.prepare("UPDATE users SET status='approved',mfa=0,codes='[]',last_step=0,secret=? WHERE id=? AND status='active'").bind(await encrypt(env, random(20), u.id), u.id),
      env.DB.prepare("DELETE FROM sessions WHERE uid=?").bind(u.id)]);
    if (r.meta.changes !== 1) throw new Fail(409, "Only someone who is in can have their authenticator reset.");
    await note(env, "mfa-reset", { uid: u.id, name: u.name, by: me.name });
    return reply(await accessCode(env, me, u));
  },
  /* each person's daily searches are set by the owner only, its own included. Nobody sets their own in Settings */
  async "POST /api/people/cap"({ env, me, body }) {
    await ownerOnly(env, me);
    const flights = Number(body.flights), hotels = Number(body.hotels);
    need(Number.isInteger(flights) && flights >= 10 && flights <= 900 && Number.isInteger(hotels) && hotels >= 1 && hotels <= OWNER_HOTELS);
    await fresh(env, me, body);
    const u = await person(env, body, true);
    await env.DB.prepare("INSERT INTO caps(uid,max,top,hotels) VALUES(?1,?2,?2,?3) ON CONFLICT(uid) DO UPDATE SET max=?2,top=?2,hotels=?3").bind(u.id, flights, hotels).run();
    await note(env, "limits", { uid: u.id, name: u.name, by: me.name, text: `${flights} flight and ${hotels} hotel searches a day` });
    return reply({ ok: true });
  },
  /* newest first, 50 at a time. before: the id of the last line already shown */
  async "GET /api/log"({ env, me, url }) {
    await ownerOnly(env, me);
    const before = Number(url.searchParams.get("before")) || 2 ** 53;
    const r = await env.DB.prepare("SELECT id,at,kind,name,by,tag,country,note,email FROM events WHERE id<? ORDER BY id DESC LIMIT 50").bind(before).all();
    return reply({ events: r.results });
  },
  /* one person's own lines, newest 50: what they did, and what was done to their account */
  async "GET /api/people/log"({ env, me, url }) {
    await ownerOnly(env, me);
    const id = url.searchParams.get("id");
    if (!isId36(id)) throw new Fail(400, "That person isn’t right.");
    const r = await env.DB.prepare("SELECT id,at,kind,name,by,tag,country,note,email FROM events WHERE uid=? ORDER BY id DESC LIMIT 50").bind(id).all();
    return reply({ events: r.results });
  },
  /* banning an email, from a person, a waiting request or typed: out at once everywhere, any waiting request dropped, and that address can't ask or join again.
     Never the admin's own address or account. The account itself stays (closed) until deleted */
  async "POST /api/people/ban"({ env, me, body }) {
    await ownerOnly(env, me);
    const mail = body.id ? (await person(env, body)).email : banKey(body.email);
    if (!mail) throw new Fail(409, "That account has no email to ban.");
    await fresh(env, me, body);
    if (await env.DB.prepare("SELECT 1 FROM users WHERE role='owner' AND email=?").bind(mail).first()) throw new Fail(403, "That’s your own address.");
    if (!(await isBanned(env, mail)) && (await env.DB.prepare("SELECT COUNT(*) n FROM banned").first()).n >= MAX_BANS) throw new Fail(409, `That’s ${MAX_BANS} banned emails. Unban one first.`);
    const u = await env.DB.prepare("SELECT id,name,status FROM users WHERE email=? AND role<>'owner'").bind(mail).first(), them = "SELECT id FROM users WHERE email=?1 AND role<>'owner'";
    await env.DB.batch([env.DB.prepare("INSERT OR IGNORE INTO banned(email,at,by) VALUES(?,?,?)").bind(mail, now(), me.name),
      env.DB.prepare(`DELETE FROM sessions WHERE uid IN (${them})`).bind(mail), env.DB.prepare(`DELETE FROM invites WHERE uid IN (${them})`).bind(mail),
      env.DB.prepare("DELETE FROM users WHERE email=? AND status='pending' AND role<>'owner'").bind(mail),
      env.DB.prepare("UPDATE users SET status='revoked' WHERE email=? AND status IN ('approved','active') AND role<>'owner'").bind(mail)]);
    await note(env, "banned", { uid: u?.id, name: u?.name, email: mail, by: me.name, text: u?.status === "pending" ? "waiting request dropped" : u?.status === "approved" || u?.status === "active" ? "access taken away" : null });
    return reply({ ok: true, to: mail, name: u?.name ?? null });
  },
  /* the address may ask again. Access isn't given back by itself */
  async "POST /api/people/unban"({ env, me, body }) {
    await ownerOnly(env, me);
    const mail = banKey(body.email);
    await fresh(env, me, body);
    const r = await env.DB.prepare("DELETE FROM banned WHERE email=?").bind(mail).run();
    if (r.meta.changes !== 1) throw new Fail(404, "That email isn’t banned.");
    const u = await env.DB.prepare("SELECT id,name FROM users WHERE email=?").bind(mail).first();
    await note(env, "unbanned", { uid: u?.id, name: u?.name, email: mail, by: me.name });
    return reply({ ok: true });
  },

  /* each account can only ever reach its own row: the id comes from the login, never from the page */
  async "GET /api/data"({ env, me }) {
    stagesOk(me, "full");
    const d = await env.DB.prepare("SELECT ver,body FROM data WHERE uid=?").bind(me.id).first();
    return reply({ ver: d.ver, data: JSON.parse(d.body) });
  },
  async "POST /api/data"({ env, me, body }) {
    stagesOk(me, "full");
    const text = JSON.stringify(body.data ?? null);
    if (text[0] !== "{" || text.length > MAX_DATA) throw new Fail(413, "Too much saved data. Stop tracking a few routes.");
    const r = await env.DB.prepare("UPDATE data SET body=?,ver=ver+1 WHERE uid=? AND ver=?").bind(text, me.id, Number(body.ver) | 0).run();
    if (r.meta.changes !== 1) throw new Fail(409, "Changed on another device.");
    return reply({ ver: (Number(body.ver) | 0) + 1 });
  },
};
/* fully signed in: remembered for the People page. The owner hears by email when its own account signs in from a network it hasn't used for 90 days */
async function signedIn(env, me, tag, place) {
  const before = me.role === "owner" && await env.DB.prepare("SELECT COUNT(*) n,COALESCE(SUM(tag=?),0) here FROM events WHERE uid=? AND kind='signed-in'").bind(tag, me.id).first();
  await env.DB.prepare("UPDATE users SET seen=? WHERE id=?").bind(now(), me.id).run();
  await note(env, "signed-in", { uid: me.id, name: me.name, tag, country: place });
  if (before && before.n > 0 && !before.here) await alert(env, "PointsHogger: your account signed in from a new network", [`Your PointsHogger account (${me.name}) signed in at ${new Date(now() * 1000).toISOString().replace("T", " ").slice(0, 16)} UTC from a network it hasn't used lately${place ? ", in " + place : ""}.`, "If that wasn't you, change your password in Settings."]);
}

/* ---------- seats.aero ----------
   Answers can be several MB, so they go straight through to the browser, which does all the reading. */
const CABINS = ["economy", "premium", "business", "first"];
const KEEP = 1800, RESERVE = 10, MAX_CALLS = 450; // seconds an answer is reused; calls never touched; usual daily limit per account
/* an account's daily searches, set by the admin only (top, hotels). A person's own earlier choice (max) no longer counts, so nobody is kept below what the admin set;
   only the admin's own earlier choice for itself stands until the admin changes it on People */
const limits = (c, own) => ({ max: c?.top ?? (own ? c?.max ?? MAX_CALLS : NEW_FLIGHTS), hotels: c?.hotels ?? (own ? OWNER_HOTELS : NEW_HOTELS) });
const today = () => new Date().toISOString().slice(0, 10);
const full = "That’s all the live searches for today. They reset at midnight UTC.";
const calls = (me) => `day:${today()}${me.id}`;
const bad = () => { throw new Fail(400, "Something in that search isn’t right."); };
const need = (ok) => ok || bad();
/* a day that exists: 2027-02-30 is refused, not read as March 2 */
const isDate = (s) => /^\d{4}-\d\d-\d\d$/.test(s ?? "") && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
const airports = (s) => /^[A-Z]{3}(,[A-Z]{3}){0,79}$/.test(s ?? "");
const isId = (s) => /^[A-Za-z0-9]{10,40}$/.test(s ?? "");

async function usage(env, me) {
  const [q, n, c, h, hu] = await env.DB.batch([
    env.DB.prepare("SELECT left,reset FROM quota WHERE id=1"),
    env.DB.prepare("SELECT n FROM tries WHERE k=?").bind(calls(me)),
    env.DB.prepare("SELECT max,top,hotels FROM caps WHERE uid=?").bind(me.id),
    env.DB.prepare("SELECT at FROM heard WHERE id=1"),
    env.DB.prepare("SELECT n FROM tries WHERE k=? AND exp>?").bind("hotels:" + me.id, now())]);
  const { max, hotels } = limits(c.results[0], me.role === "owner"), row = q.results[0], current = !!row && row.reset > now();
  // left is only given while seats.aero's count still holds. renewed: its reset time has passed since it last told us.
  return { left: current ? row.left : null, reset: current ? row.reset : null, at: h.results[0]?.at ?? null, renewed: !!row && !current, used: Math.min(n.results[0]?.n ?? 0, max), max, hotels, hused: Math.min(hu.results[0]?.n ?? 0, hotels) };
}
/* seats.aero says how many calls are left after every answer: remember it, so the app can show it and stop in time */
async function noteLeft(env, res) {
  const left = parseInt(res.headers.get("x-ratelimit-remaining"), 10), secs = parseInt(res.headers.get("x-ratelimit-reset"), 10);
  if (!Number.isFinite(left) || !Number.isFinite(secs)) return;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO quota(id,left,reset) VALUES(1,?1,?2) ON CONFLICT(id) DO UPDATE SET left=CASE WHEN reset<=?3 OR ?2>reset+3600 THEN ?1 ELSE MIN(left,?1) END,reset=CASE WHEN reset<=?3 THEN ?2 ELSE MAX(reset,?2) END").bind(left, now() + secs, now()),
    env.DB.prepare("INSERT INTO heard(id,at) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET at=?1").bind(now())]);
}
async function ask(env, me, path, opts = {}, free = false) {
  if (!env.SEATS_AERO_API_KEY) throw new Fail(400, "Live flights aren’t set up yet.");
  const u = await usage(env, me);
  if (u.left != null && u.left <= RESERVE) throw new Fail(429, full);
  // seats.aero allows 1,000 calls a day for the whole app
  if (free) await limit(env, "free:" + me.id, 600, HOUR);
  else {
    // a search that is refused isn't counted, so raising your limit gives back exactly what is unused
    const mine = calls(me), all = "day:" + today(), undo = (...k) => (e) => env.DB.batch(k.map((x) => env.DB.prepare("UPDATE tries SET n=n-1 WHERE k=?").bind(x))).then(() => { throw e; });
    await limit(env, mine, u.max, DAY, me.role === "owner" ? "That’s all your searches for today. You can raise your limit on People." : u.max < MAX_CALLS ? "That’s all your searches for today. The app’s admin can give you more." : full).catch(undo(mine));
    await limit(env, all, 950, DAY, full).catch(undo(mine, all));
  }
  const res = await fetch((env.SEATS_AERO_BASE || "https://seats.aero/partnerapi") + path, {
    ...opts, headers: { "Partner-Authorization": env.SEATS_AERO_API_KEY, Accept: "application/json", "Content-Type": "application/json" }, signal: AbortSignal.timeout(30000),
  }).catch(() => { throw new Fail(502, "Couldn’t reach seats.aero. Try again in a minute."); });
  await noteLeft(env, res);
  if (!res.ok) throw new Fail(502, { 401: "seats.aero didn’t accept the key.", 403: "seats.aero blocked this key or this server.", 404: "seats.aero no longer lists this flight.", 429: full }[res.status] ?? `seats.aero returned error ${res.status}.`);
  // the kind of search and when, never the route or dates
  await note(env, "search", { uid: me.id, name: me.name, text: path.split(/[/?]/)[1] + (free ? ", free" : ", 1 search") });
  return res;
}
/* hotels come from rooms.aero with the same key. Its own quota: 1,000 calls a day, and 900 of them are ours to use */
const ROOMS = (env) => env.ROOMS_AERO_BASE || (env.SEATS_AERO_BASE ? env.SEATS_AERO_BASE + "/rooms" : "https://rooms.aero/partnerapi");
async function hotelAsk(env, me, path) {
  if (!env.SEATS_AERO_API_KEY) throw new Fail(400, "Live hotels aren’t set up yet.");
  await limit(env, "hotels:" + me.id, (await usage(env, me)).hotels, DAY, "That’s your hotel searches for today. They reset at midnight UTC.");
  await limit(env, "hotelsday:" + today(), 900, DAY, "That’s all the hotel searches for today. They reset at midnight UTC.");
  const res = await fetch(ROOMS(env) + path, { headers: { "Partner-Authorization": env.SEATS_AERO_API_KEY, Accept: "application/json" }, signal: AbortSignal.timeout(30000) })
    .catch(() => { throw new Fail(502, "Couldn’t reach rooms.aero. Try again in a minute."); });
  /* a place it can't find, or one with too many hotels (over 500), is the typed place's fault: said in words, not as a server fault */
  if (res.status === 400) {
    const why = await res.text().catch(() => "");
    if (/location_not_found/.test(why)) throw new Fail(400, "rooms.aero couldn’t find that place.");
    if (/too_many_hotels/.test(why)) throw new Fail(400, "That place has too many hotels for one search. Try a smaller area.");
  }
  if (!res.ok) throw new Fail(502, { 401: "rooms.aero didn’t accept the key.", 403: "rooms.aero blocked this key or this server.", 429: "rooms.aero has no searches left today." }[res.status] ?? `rooms.aero returned error ${res.status}.`);
  await note(env, "search", { uid: me.id, name: me.name, text: "hotels, 1 search" });
  return res;
}
/* the same hotel question within half an hour is free */
async function rooms(env, ctx, me, path) {
  const key = "https://saved.invalid/rooms" + path, hit = await caches.default.match(key);
  if (hit) return parsed(await hit.text());
  const text = await (await hotelAsk(env, me, path)).text();
  ctx.waitUntil(caches.default.put(key, new Response(text, { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=" + KEEP } })));
  return parsed(text);
}
const parsed = (text) => { try { return JSON.parse(text) ?? {}; } catch { return {}; } };
const str = (v, n = 80) => (typeof v === "string" ? v.slice(0, n) : ""), count = (v) => (Number.isFinite(+v) ? Math.max(0, Math.round(+v)) : 0);
/* a picture or booking address from outside: https only, written the safe way round, or nothing */
const web = (v) => { try { const u = new URL(v); return u.protocol === "https:" && u.href.length <= 600 ? u.href : ""; } catch { return ""; } };
const coord = (v, max) => (v !== null && v !== "" && Number.isFinite(+v) && +v !== 0 && Math.abs(+v) <= max ? Math.round(+v * 1e5) / 1e5 : null);
/* a place name or street address as typed */
const placeText = (v) => /^[\p{L}\p{N} .,'’&#/()-]{2,80}$/u.test(v ?? "");
/* ---------- A free lookup that isn't a search: where a typed spot is (OpenStreetMap) ----------
   Asked by this server, so that site never sees who asked. It is told a plain client name only. Kept 30 days */
const GEO = (env) => env.GEO_BASE || (env.SEATS_AERO_BASE ? env.SEATS_AERO_BASE + "/geo" : "https://nominatim.openstreetmap.org");
async function lookUp(env, ctx, me, kind, address, make) {
  const key = "https://saved.invalid/" + kind + "/" + encodeURIComponent(address), hit = await caches.default.match(key);
  if (hit) return parsed(await hit.text());
  await limit(env, kind + ":" + me.id, 300, DAY, "That’s enough lookups for today.");
  await limit(env, kind + "day:" + today(), 1500, DAY, "That’s enough lookups for today.");
  const get = async (path) => {
    const r = await fetch(path, { headers: { "User-Agent": "personal-travel-search/1.0", Accept: "application/json" }, signal: AbortSignal.timeout(10000) }).catch(() => null);
    if (!r?.ok) throw new Fail(502, "Couldn’t look that up. Try again in a minute.");
    return parsed(await r.text());
  };
  const out = await make(get);
  ctx.waitUntil(caches.default.put(key, new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=" + 30 * DAY } })));
  return out;
}
/* ---------- Saved answers: a question already asked, from any account, costs nothing ----------
   Every flight answer is kept 12 hours in KV (binding SAVED) and 30 minutes in this data centre's cache, under a fingerprint of the question only:
   never who asked. Older than 12 hours is never given as a current answer. X-Saved-At says when a reused one was searched.
   again: "Search again", which asks seats.aero (1 search) and replaces the saved one. A failed save never fails the search.
   Free plan: 1,000 KV writes a day and 1 GB, shared by the whole Cloudflare account, so at most 900 saves and 450 MB a day (at most 900 MB kept) */
const SAVE_FOR = 12 * HOUR, SAVES_A_DAY = 900, SAVE_BYTES = 450e6, SAVE_MAX = 25e6;
/* a whole JSON answer starts with { and ends with } (or [ and ]): one cut off part way never does. Looks at two bytes, so it costs no time */
function whole(b) {
  const u = new Uint8Array(b); let i = 0, j = u.length - 1;
  while (i < j && u[i] <= 32) i++;
  while (j > i && u[j] <= 32) j--;
  return u.length > 1 && ((u[i] === 123 && u[j] === 125) || (u[i] === 91 && u[j] === 93));
}
const answer = (body, at) => new Response(body, { headers: { "Content-Type": "application/json", ...(at && { "X-Saved-At": String(at) }) } });
async function saved(env, ctx, me, path, again = false, kv = true) {
  const k = "a:" + (await sha256(path)), c = "https://saved.invalid/" + k;
  if (!again) {
    const hit = await caches.default.match(c);
    if (hit) return answer(hit.body, hit.headers.get("X-Saved-At"));
    const got = kv && env.SAVED ? await env.SAVED.getWithMetadata(k, { type: "arrayBuffer" }).catch(oops) : null;
    if (got?.value && got.metadata?.at > now() - SAVE_FOR) return answer(got.value, got.metadata.at);
  }
  const res = await ask(env, me, path), at = now();
  // read in full (no sums, so almost no computing time): its length is known, and a cut-off answer is never saved
  const body = await res.arrayBuffer().catch(async () => { await broke(env, "cut off part way"); throw new Fail(502, "Couldn’t reach seats.aero. Try again in a minute."); });
  if (!whole(body)) { await broke(env, "broken"); throw new Fail(502, "seats.aero sent back a broken answer. Try again in a minute."); }
  ctx.waitUntil(keep(env, k, c, body, at, kv));
  return answer(body);
}
async function keep(env, k, c, body, at, kv) {
  try {
    await caches.default.put(c, new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=" + KEEP, "X-Saved-At": String(at) } }));
    if (!kv || !env.SAVED) return;
    const why = body.byteLength > SAVE_MAX ? "An answer was over 25 MB, too big to save."
      : (await bump(env, "saves:" + today(), DAY)) > SAVES_A_DAY || (await bump(env, "savebytes:" + today(), DAY, body.byteLength)) > SAVE_BYTES ? "Today’s limit for saving answers was reached, so searches aren’t saved until midnight UTC." : null;
    if (why) return unsaved(env, why);
    await env.SAVED.put(k, body, { expirationTtl: SAVE_FOR, metadata: { at } });
    await env.DB.batch([env.DB.prepare("DELETE FROM saves WHERE at<=?").bind(now() - SAVE_FOR), env.DB.prepare("INSERT INTO saves(at,bytes) VALUES(?,?)").bind(at, body.byteLength)]);
  } catch (e) { oops(e); await unsaved(env, "An answer couldn’t be saved: the store refused it."); }
}
/* ---------- Data health, for the admin's card on People: counts and plain words only, never a route or who searched ---------- */
const tally = (env, k, by = 1) => bump(env, `h:${k}:${today()}`, 2 * DAY, by);
async function problem(env, text) {
  try { await env.DB.prepare("INSERT INTO health(k,v,at) VALUES('problem',?1,?2) ON CONFLICT(k) DO UPDATE SET v=?1,at=?2").bind(text, now()).run(); } catch (e) { oops(e); }
}
async function unsaved(env, text) { try { await tally(env, "unsaved"); } catch (e) { oops(e); } await problem(env, text); }
async function broke(env, how) { try { await tally(env, "broken"); } catch (e) { oops(e); } await problem(env, `seats.aero sent back an answer that was ${how}, so it wasn’t saved or used for price history.`); }
async function health(env) {
  const t = now(), ks = ["kept", "skip", "broken", "unsaved"].flatMap((k) => [today(), ymd(t - DAY)].map((d) => `h:${k}:${d}`));
  const [c, s, h] = await env.DB.batch([env.DB.prepare(`SELECT k,n FROM tries WHERE k IN (${ks.map(() => "?").join()}) AND exp>?`).bind(...ks, t),
    env.DB.prepare("SELECT COUNT(*) n,MIN(at) at,COALESCE(SUM(bytes),0) b FROM saves WHERE at>?").bind(t - SAVE_FOR), env.DB.prepare("SELECT k,v,at FROM health")]);
  const n = (k) => c.results.filter((x) => x.k.startsWith(`h:${k}:`)).reduce((a, x) => a + x.n, 0), row = (k) => h.results.find((x) => x.k === k);
  const kept = n("kept"), skip = n("skip"), broken = n("broken"), p = row("prices"), last = row("problem");
  // much skipped, or several broken answers: seats.aero may have changed how it sends data
  const warn = (skip >= 50 && skip * 5 > kept + skip) || broken >= 3;
  return { saved: s.results[0], prices: p ? { ...JSON.parse(p.v), on: p.at } : null, kept, skip, broken, unsaved: n("unsaved"), problem: last ? { text: last.v, at: last.at } : null, warn };
}
const again = (url) => url.searchParams.get("fresh") === "1";

/* ---------- Price history: built only from searches already made, never by searching ----------
   The app sends each flight day's lowest price from an answer seats.aero has just given (never a reused one; every account is the owner's).
   Each line is checked here and odd ones are skipped and counted. One line per route, cabin, flight day and the day seats.aero saw that price,
   so the same sighting sent again counts once, and a later sighting adds one. Kept for good (the owner's choice), at most 25,000 lines a day (D1 free: 100,000 rows
   written a day), and nothing more is added once the database passes 250 MB (D1 free: 500 MB). Read back over the last 365 days only */
const PRICES_A_DAY = 50_000, PRICE_POST = 500, PRICE_DB = 250e6;
const codeList = (s) => /^[A-Z]{3}(,[A-Z]{3}){0,9}$/.test(s ?? "") ? s.split(",") : bad();
const ymd = (secs) => new Date(secs * 1000).toISOString().slice(0, 10);
/* [from, to, cabin, flight day, miles, taxes in cents or null, program, when seats.aero saw it]: a real day within 400 days, seen in the last 180 days and not after the flight */
/* airline codes as "UA,NH"; anything else is left empty. A page opened before the upload sends 8 fields: no airlines */
const airlines = (s) => (typeof s === "string" && /^[A-Z0-9]{2}(, ?[A-Z0-9]{2}){0,20}$/.test(s) ? s.replaceAll(" ", "") : "");
const priceRow = (r, t) => Array.isArray(r) && (r.length === 8 || r.length === 10) && /^[A-Z]{3}$/.test(r[0]) && /^[A-Z]{3}$/.test(r[1]) && r[0] !== r[1] && CABINS.includes(r[2]) && isDate(r[3])
  && Math.abs(Date.parse(r[3]) / 1000 - t) < 400 * DAY && Number.isInteger(r[4]) && r[4] >= 500 && r[4] <= 2e6 && (r[5] === null || (Number.isInteger(r[5]) && r[5] >= 0 && r[5] <= 1e7))
  && /^[a-z0-9]{2,20}$/.test(r[6]) && Number.isInteger(r[7]) && r[7] > t - 180 * DAY && r[7] <= t + HOUR && ymd(r[7]) <= r[3];
function searchPath(q) {
  need(airports(q.from) && airports(q.to) && isDate(q.start) && isDate(q.end) && q.start <= q.end);
  const p = new URLSearchParams({ origin_airport: q.from, destination_airport: q.to, start_date: q.start, end_date: q.end, order_by: "lowest_mileage", take: "1000" });
  if (q.cabin) { need(CABINS.includes(q.cabin)); p.set("cabins", q.cabin); }
  if (q.sources) { need(/^[a-z]+(,[a-z]+){0,40}$/.test(q.sources)); p.set("sources", q.sources); }
  if (q.carriers) { need(/^[A-Z0-9]{2}(,[A-Z0-9]{2}){0,80}$/.test(q.carriers)); p.set("carriers", q.carriers); }
  if (q.nonstop) p.set("only_direct_flights", "true");
  if (q.skip) { need(/^\d{1,5}$/.test(q.skip) && /^\d{1,12}$/.test(q.cursor ?? "")); p.set("skip", q.skip); p.set("cursor", q.cursor); }
  if (q.all) p.set("include_filtered", "true");
  if (q.mix) p.set("min_cabin_pct", "50");
  // flight times make answers ten times bigger, so one week at a time
  if (q.trips) { need(Date.parse(q.end) - Date.parse(q.start) < 7 * DAY * 1000); p.set("include_trips", "true"); }
  return "/search?" + p;
}
Object.assign(API, {
  async "GET /api/search"({ env, ctx, me, url }) { stagesOk(me, "full"); return saved(env, ctx, me, searchPath(Object.fromEntries(url.searchParams)), again(url)); },
  /* cheapest nonstops out of, or into, one airport */
  async "GET /api/reach"({ env, ctx, me, url }) {
    stagesOk(me, "full");
    const way = url.searchParams.has("to") ? "to" : "from", a = url.searchParams.get(way);
    need(/^[A-Z]{3}$/.test(a ?? ""));
    return saved(env, ctx, me, `/destinations?${way === "to" ? "destination" : "origin"}_airport=${a}`, again(url));
  },
  /* each day's lowest price from an answer just given by seats.aero. Over the day's limit, or with the database full, it is quietly not kept */
  async "POST /api/prices"({ env, me, body }) {
    stagesOk(me, "full");
    const t = now();
    need(Array.isArray(body.rows) && body.rows.length <= PRICE_POST);
    // bad: lines of the answer the app couldn't read at all (a sign seats.aero changed how it sends data), counted with the skipped ones
    const bad = body.bad ?? 0; need(Number.isInteger(bad) && bad >= 0 && bad <= 1000);
    const rows = body.rows.filter((r) => priceRow(r, t)), skipped = body.rows.length - rows.length, out = { kept: 0, skipped }, odd = skipped + bad;
    if (rows.length) await tally(env, "kept", rows.length);
    if (odd) { await tally(env, "skip", odd); await problem(env, `${odd} of ${rows.length + odd} prices from a search were skipped as impossible.`); }
    if (!rows.length) return reply(out);
    if ((await bump(env, "prices:" + today(), DAY, rows.length)) > PRICES_A_DAY) { await problem(env, "Today’s limit of 50,000 price history lines was reached."); return reply(out); }
    if (await env.DB.prepare("SELECT 1 FROM tries WHERE k='prices-full' AND exp>?").bind(t).first()) { await problem(env, "Price history stopped growing: the database passed 250 MB."); return reply(out); }
    // the same route, cabin, flight day, day seen and program keeps its lowest price; sent again, it writes nothing
    const v = (i) => `json_extract(value,'$[${i}]')`, r = await env.DB.prepare(`INSERT INTO prices(o,d,cab,seen,day,miles,taxes,prog,at,air,low) SELECT ${v(0)},${v(1)},${v(2)},date(${v(7)},'unixepoch'),${v(3)},${v(4)},${v(5)},${v(6)},${v(7)},${v(8)},${v(9)}
      FROM json_each(?) WHERE true ON CONFLICT(o,d,cab,seen,day,prog) DO UPDATE SET miles=excluded.miles,taxes=excluded.taxes,at=excluded.at,air=excluded.air,low=MAX(excluded.low,prices.low)
      WHERE excluded.miles<prices.miles OR (excluded.miles=prices.miles AND excluded.low>prices.low)`).bind(JSON.stringify(rows.map((x) => [...x.slice(0, 8), airlines(x[8]), x[9] === 0 ? 0 : 1]))).run();
    if (r.meta.size_after > PRICE_DB) await env.DB.prepare("INSERT INTO tries(k,n,exp) VALUES('prices-full',1,?1) ON CONFLICT(k) DO UPDATE SET exp=?1").bind(t + DAY).run();
    // once a day, the lines (with this answer's) are counted for the admin's card. None are ever deleted for their age
    if ((await bump(env, "prices-tidy:" + today(), DAY)) === 1) {
      const c = await env.DB.prepare("SELECT COUNT(*) n,MIN(seen) f FROM prices").first();
      await env.DB.prepare("INSERT INTO health(k,v,at) VALUES('prices',?1,?2) ON CONFLICT(k) DO UPDATE SET v=?1,at=?2").bind(JSON.stringify(c), t).run();
    }
    return reply({ ...out, kept: rows.length });
  },
  /* the lowest price of each flight day on each day it was seen, on a route and cabin, over the last year: [miles, how many] pairs, cheapest first,
     how many different days they were seen on, and the first of them. Costs no search */
  /* where each place's lowest prices have sat over a year, for the bar on Cheap flights. places: a list of airports for each place.
     Answered by the place's number in that list, and only for places with enough to go on */
  async "POST /api/levels"({ env, me, body }) {
    stagesOk(me, "full");
    const codes = (l, max) => Array.isArray(l) && l.length > 0 && l.length <= max && l.every((c) => typeof c === "string" && /^[A-Z]{3}$/.test(c));
    need(CABINS.includes(body.cab) && codes(body.from, 10) && Array.isArray(body.places) && body.places.length <= 120 && body.places.every((l) => codes(l, 10)));
    const at = JSON.stringify(Object.fromEntries(body.places.flatMap((l, i) => l.map((c) => [c, i]))));
    const ask = (sql) => env.DB.prepare(sql).bind(at, JSON.stringify(body.from), body.cab, ymd(now() - 365 * DAY)).all().then((r) => r.results);
    const rows = "FROM prices p JOIN json_each(?1) j ON j.key=p.d WHERE p.o IN (SELECT value FROM json_each(?2)) AND p.cab=?3 AND p.seen>=?4 AND p.low=1";
    const out = {};
    for (const x of await ask(`SELECT j.value k,COUNT(DISTINCT p.seen) days ${rows} GROUP BY j.value`)) if (x.days >= 5) out[x.k] = { n: 0, days: x.days, p: [] };
    if (!Object.keys(out).length) return reply(out);
    for (const x of await ask(`SELECT k,m,COUNT(*) c FROM (SELECT j.value k,MIN(p.miles) m ${rows} GROUP BY j.value,p.seen,p.day) GROUP BY k,m LIMIT 20000`))
      if (out[x.k]) { out[x.k].n += x.c; out[x.k].p.push([x.m, x.c]); }
    return reply(Object.fromEntries(Object.entries(out).filter(([, v]) => v.n >= 30)));
  },
  async "GET /api/prices"({ env, me, url }) {
    stagesOk(me, "full");
    const q = Object.fromEntries(url.searchParams), from = codeList(q.from), to = codeList(q.to), marks = (l) => l.map(() => "?").join();
    need(CABINS.includes(q.cab));
    const r = (await env.DB.prepare(`SELECT m,COUNT(*) c,MIN(seen) f FROM (SELECT MIN(miles) m,seen FROM prices WHERE o IN (${marks(from)}) AND d IN (${marks(to)}) AND cab=? AND seen>=? AND low=1 GROUP BY seen,day) GROUP BY m ORDER BY m LIMIT 3000`)
      .bind(...from, ...to, q.cab, ymd(now() - 365 * DAY)).all()).results;
    const days = (await env.DB.prepare(`SELECT COUNT(DISTINCT seen) n FROM prices WHERE o IN (${marks(from)}) AND d IN (${marks(to)}) AND cab=? AND seen>=? AND low=1`).bind(...from, ...to, q.cab, ymd(now() - 365 * DAY)).first()).n;
    return reply({ n: r.reduce((s, x) => s + x.c, 0), days, since: r.length ? r.map((x) => x.f).sort()[0] : null, p: r.map((x) => [x.m, x.c]) });
  },
  /* asks the airline again about one seat. Asking how it is going is free, so only the first ask counts. */
  async "POST /api/recheck"({ env, me, body }) {
    stagesOk(me, "full");
    need(isId(body.id));
    const k = "seat:" + me.id + body.id, asked = await env.DB.prepare("SELECT 1 FROM tries WHERE k=? AND exp>?").bind(k, now()).first();
    const res = await ask(env, me, "/refresh", { method: "POST", body: JSON.stringify({ availability_ids: [body.id] }) }, !!asked);
    if (!asked) await limit(env, k, 1, 2 * MINUTE);
    const j = await res.json();
    return reply({ status: j.items?.[0]?.status ?? "failed", at: j.items?.[0]?.updated_at ?? null, done: !!j.complete });
  },
  async "GET /api/trip"({ env, ctx, me, url }) {
    stagesOk(me, "full");
    const id = url.searchParams.get("id"); need(isId(id));
    // fresh=1 after a seat check: the airline was just asked again, so never the saved answer
    return saved(env, ctx, me, "/trips/" + id, again(url));
  },
  /* the alerts set up on seats.aero (read only): one search, and only plain fields reach the page. Not flight prices, so only the 30-minute cache */
  async "GET /api/alerts"({ env, ctx, me }) {
    stagesOk(me, "full");
    const j = await (await saved(env, ctx, me, "/alerts", false, false)).json().catch(() => ({})), s = (v, n = 60) => (typeof v === "string" ? v.slice(0, n) : ""), day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
    return reply({ alerts: (Array.isArray(j.data) ? j.data : []).slice(0, 100).map((a) => ({ id: s(a.ID, 80), type: s(a.Type, 20), o: s(a.OriginAirport, 3), d: s(a.DestinationAirport, 3), nick: s(a.Nickname), source: s(a.Source, 30), cabins: (Array.isArray(a.Cabins) ? a.Cabins : []).map((c) => s(c, 12)).slice(0, 5),
      from: day(a.DateFrom), to: day(a.DateTo), any: a.AnyDate === true, paused: a.Paused === true, max: Number.isFinite(+a.MaxPoints) ? +a.MaxPoints : 0, direct: a.DirectOnly === true })) });
  },
  /* hotel stays you can pay for with points. One search, and only plain fields reach the page */
  async "GET /api/hotels"({ env, ctx, me, url }) {
    stagesOk(me, "full");
    const q = Object.fromEntries(url.searchParams);
    need(/^[\p{L}\p{N} .,'’-]{2,60}$/u.test(q.location ?? "") && isDate(q.start) && isDate(q.end) && q.start <= q.end && Date.parse(q.end) - Date.parse(q.start) <= 60 * DAY * 1000);
    const p = new URLSearchParams({ location: q.location, start_date: q.start, end_date: q.end, take: "200" });
    if (q.nights) { need(/^[1-5]$/.test(q.nights)); p.set("nights", q.nights); }
    if (q.source) { need(/^[a-z]+(,[a-z]+){0,6}$/.test(q.source)); p.set("source", q.source); }
    const j = await rooms(env, ctx, me, "/search?" + p);
    /* rooms.aero's points and cash are a night's average, cut to whole points, though its docs say "for the stay" (a live 3-night answer showed 18666 and $91, Dec 8).
       The page gets the whole stay: 18666 x 3 is 55998, so a shortfall smaller than the nights is rounded back up to 56,000 */
    const whole = (a, k) => { const t = a * k, up = Math.ceil(t / 100) * 100; return k > 1 && up - t < k ? up : t; };
    /* a place as big as a state is cut short by rooms.aero (a real "California" search: 100 hotels, has_more and hotels_limited both true, no error) */
    return reply({ more: j.has_more === true || j.hotels_limited === true, hotels: (Array.isArray(j.data) ? j.data : []).slice(0, 200).map((x) => { const h = x.hotel || {}, k = count(x.standard_nights) || 1, night = count(x.lowest_award_standard); return {
      id: str(h.id, 60), source: str(h.source, 20) || str(h.program, 20), name: str(h.name, 100), brand: str(h.brand, 40), cat: str(h.award_category, 4), city: str(h.city, 60), state: str(h.state, 30), country: str(h.country, 40),
      addr: str(h.address, 140), lat: coord(h.latitude, 90), lng: coord(h.longitude, 180), img: web(h.image_url),
      pts: whole(night, k), night, cash: count(x.lowest_cash_standard) * k, cur: str(x.currency_code, 3), date: /^\d{4}-\d\d-\d\d$/.test(x.standard_date) ? x.standard_date : "", nights: count(x.standard_nights),
      suite: whole(count(x.lowest_award_suite), count(x.suite_nights) || k),
      cpp: Math.round((+x.cpp || 0) * 100) / 100, seen: str(h.last_checked_at ?? x.last_checked_at, 40) }; }).filter((h) => h.id && h.name && h.pts > 0) });
  },
  /* one hotel's check-in days for the length of stay asked, a night's average each, as the list shows it. One search. The booking link is not here: rooms.aero sends it with one night's answer */
  async "GET /api/hotel"({ env, ctx, me, url }) {
    stagesOk(me, "full");
    const q = Object.fromEntries(url.searchParams);
    need(/^[A-Za-z0-9_-]{1,60}$/.test(q.id ?? "") && isDate(q.start) && isDate(q.end) && q.start <= q.end && Date.parse(q.end) - Date.parse(q.start) <= 40 * DAY * 1000 && /^[1-5]?$/.test(q.nights ?? ""));
    /* rooms.aero keeps a price for each arrival day and each length of stay, and a one-night price can be missing for a night inside a longer stay it lists
       (real answers, Dec 8): so the calendar asks for the length that was searched, which is what the list shows */
    const k = +q.nights || 1;
    const j = await rooms(env, ctx, me, "/availability?" + new URLSearchParams({ hotel_id: q.id, start_date: q.start, end_date: q.end, nights: String(k), take: "200", include_hotel: "false" }));
    const by = {};
    for (const x of Array.isArray(j.data) ? j.data : []) {
      const date = str(x.arrival_date, 10), pts = x.standard_award_available ? count(x.standard_award_cost) : 0, suite = x.suite_award_available ? count(x.suite_award_cost) : 0;
      if (!/^\d{4}-\d\d-\d\d$/.test(date) || (!pts && !suite) || (x.num_nights != null && count(x.num_nights) !== k)) continue;
      if (by[date] && !(pts && (!by[date].pts || pts < by[date].pts))) continue;
      by[date] = { date, id: /^[A-Za-z0-9_-]{1,80}$/.test(x.id) ? x.id : "", pts, suite, cash: count(x.standard_cash_cost), cur: str(x.cash_currency_code, 3),
        seen: str(x.last_checked_at, 40) };
    }
    return reply({ nights: Object.values(by).sort((a, b) => a.date.localeCompare(b.date)) });
  },
  /* the room types behind one night. One search */
  async "GET /api/rooms"({ env, ctx, me, url }) {
    stagesOk(me, "full");
    const id = url.searchParams.get("id") ?? "";
    need(/^[A-Za-z0-9_-]{1,80}$/.test(id));
    const j = await rooms(env, ctx, me, "/availability/" + id);
    const l = (Array.isArray(j.rooms) ? j.rooms : []).map((r) => ({ name: str(r.name, 90), suite: r.suite === true, acc: r.accessible === true, pts: count(r.award_cost), img: web(r.image_url) })).filter((r) => r.name && r.pts);
    const by = {}; for (const r of l.sort((a, b) => a.pts - b.pts)) by[r.name + r.acc] ??= r;
    /* the booking link is only on this one night's answer, not on the list of nights (real answers, Dec 8) */
    return reply({ rooms: Object.values(by).slice(0, 30), link: web(j.booking_link?.url), label: str(j.booking_link?.label, 60), date: /^\d{4}-\d\d-\d\d$/.test(j.arrival_date) ? j.arrival_date : "" });
  },
  /* where a typed spot is, for "where you want to be". Not a search */
  async "GET /api/spot"({ env, ctx, me, url }) {
    stagesOk(me, "full");
    const q = url.searchParams.get("q") ?? "", near = url.searchParams.get("near") ?? "";
    need(placeText(q) && (!near || placeText(near)));
    const words = near ? q + ", " + near : q;
    return reply(await lookUp(env, ctx, me, "spot", words.toLowerCase(), async (get) => {
      const l = await get(GEO(env) + "/search?" + new URLSearchParams({ format: "jsonv2", limit: "1", q: words })), x = Array.isArray(l) ? l[0] : null, lat = coord(x?.lat, 90), lng = coord(x?.lon, 180);
      return lat == null || lng == null ? { none: true } : { lat, lng, name: str(x.display_name, 120) };
    }));
  },
  /* a picture of a city, with who made it and its licence, from the kept list. Not a search, and nothing outside is asked */
  async "GET /api/photo"({ me, url }) {
    stagesOk(me, "full");
    const city = url.searchParams.get("city") ?? "";
    need(placeText(city));
    const p = CITY_PHOTOS[city];
    return reply(p ? { img: p[0], by: p[1], license: p[2], page: p[3] } : { none: true });
  },
  async "GET /api/calls"({ env, me }) { stagesOk(me, "full"); return reply(await usage(env, me)); },
  /* nobody changes their own daily limit, the admin included: only the admin, on People, for anyone */
  async "POST /api/calls"({ me }) {
    stagesOk(me, "full");
    throw new Fail(403, "Only the app’s admin can change daily limits, on People.");
  },
  /* roughly where this visit comes from, worked out by Cloudflare from the internet address. Never stored. */
  async "GET /api/where"({ req, me }) {
    stagesOk(me, "full");
    const lat = parseFloat(req.cf?.latitude), lon = parseFloat(req.cf?.longitude);
    return reply(Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : {});
  },
});

/* ---------- Every request comes through here ---------- */
const HEADERS = {
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow", "Strict-Transport-Security": "max-age=31536000",
};
/* keeps nothing past the limit, so a huge upload can’t fill the memory */
async function readBody(req, cap) {
  const r = req.body?.getReader(), d = new TextDecoder();
  let text = "", size = 0;
  while (r) {
    const { done, value } = await r.read();
    if (done) break;
    size += value.length;
    text = size > cap ? "" : text + d.decode(value, { stream: true });
  }
  if (size > cap) throw new Fail(413, "Too big.");
  return text + d.decode();
}
/* The lock on the files: someone who isn't fully signed in gets the small sign-in page and these, nothing else.
   Changing this list needs the owner's yes (tests/audit.test.mjs pins it). */
export const PUBLIC = ["/", "/door.css", "/login.js", "/qr.js", "/look.js", "/icon.svg", "/icon-192.png", "/robots.txt"];
const OWNER_FILES = ["/people.js"];
const nothing = () => new Response("Not found.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
async function files(req, env, url) {
  if (!["GET", "HEAD"].includes(req.method)) return nothing();
  await setup(env);
  const me = await session(req, env), full = me?.stage === "full", p = url.pathname;
  // the same address shows the app to someone signed in, and the sign-in page to anyone else
  if (p === "/") return env.ASSETS.fetch(full ? req : new Request(new URL("/door", url), { method: req.method, headers: req.headers }));
  if (!full && !PUBLIC.includes(p)) return nothing();
  if (OWNER_FILES.includes(p) && me.role !== "owner") return nothing();
  return env.ASSETS.fetch(req);
}
/* a fault while opening a page: words and a way to retry, never raw code, and nothing about the cause */
const sorry = () => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>PointsHogger</title><body style="font:18px system-ui;text-align:center;padding:25vh 20px"><p>Something went wrong.</p><p><a href="/">Try again</a></p>', { status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } });
async function handle(req, env, ctx) {
  const url = new URL(req.url);
  if (!url.pathname.startsWith("/api/")) return files(req, env, url);
  const run = API[req.method + " " + url.pathname];
  if (!run) throw new Fail(404, "Not found.");
  if (!env.APP_SECRET || env.APP_SECRET.length < 32) throw new Fail(503, "The app isn’t set up yet.");
  let body = {};
  if (req.method === "POST") {
    // only this site's own pages may send changes
    if (req.headers.get("Sec-Fetch-Site") !== "same-origin" || !/^application\/json/.test(req.headers.get("Content-Type") ?? "")) throw new Fail(403, "Not allowed.");
    // only saved data is big, and price history is at most 500 short lines: everything else, sign-in and sign-up included, is a few lines
    const cap = url.pathname === "/api/data" ? MAX_BODY : url.pathname === "/api/prices" ? MAX_PRICES : MAX_SMALL;
    if (Number(req.headers.get("Content-Length")) > cap) throw new Fail(413, "Too big.");
    const text = await readBody(req, cap);
    try { body = JSON.parse(text); } catch { body = null; }
    if (!body || typeof body !== "object") throw new Fail(400, "Not allowed.");
  }
  await setup(env);
  // limits and the log only ever see a keyed fingerprint of the internet address
  const tag = await netTag(env, req.headers.get("CF-Connecting-IP") ?? "local");
  return run({ req, env, ctx, url, body, ip: tag, tag, place: country(req), me: await session(req, env) });
}
export default {
  async fetch(req, env, ctx) {
    let res;
    try { res = await handle(req, env, ctx); } catch (e) {
      if (!(e instanceof Fail)) oops(e);
      res = !new URL(req.url).pathname.startsWith("/api/") ? sorry() : Response.json({ error: e instanceof Fail ? e.message : "Something went wrong. Try again." }, { status: e instanceof Fail ? e.status : 500 });
    }
    const out = new Response(res.body, res);
    for (const k in HEADERS) out.headers.set(k, HEADERS[k]);
    // files: asked again every time, kept by this browser only, and different for each sign-in
    if (new URL(req.url).pathname.startsWith("/api/")) out.headers.set("Cache-Control", "no-store");
    else { out.headers.set("Cache-Control", "private, no-cache"); out.headers.set("Vary", "Cookie"); }
    return out;
  },
};
