// Drives a hidden copy of Edge or Chrome (already on this computer, nothing to install).
// It presses buttons with real mouse clicks, so a button covered by something else fails, as it would for you.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { killTree, remove, sleep } from "./copy.mjs";

const PLACES = [process.env.POINTSHOGGER_BROWSER, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"];

export const SIZES = { computer: [1900, 950, false], phone: [375, 812, true] };

export async function openBrowser() {
  const exe = PLACES.find((p) => p && existsSync(p));
  if (!exe) throw new Error("No Edge or Chrome found. Set POINTSHOGGER_BROWSER to the browser's .exe");
  const dir = mkdtempSync(join(tmpdir(), "pointshogger-browser-"));
  const child = spawn(exe, ["--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + dir, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-sync", "--disable-component-update", "--disable-background-networking", "--mute-audio", "--lang=en-US", "about:blank"], { stdio: "ignore" });
  const close = async () => { killTree(child); await remove(dir); };
  try {
    let port;
    for (let i = 0; i < 200 && !port; i++) { await sleep(100); try { port = readFileSync(dir + "/DevToolsActivePort", "utf8").split("\n")[0]; } catch { /* not yet */ } }
    let target;
    for (let i = 0; i < 100 && !target; i++) { await sleep(100); target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page"); }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("couldn't connect to the browser")); });
    return Object.assign(await page(ws, close), { port });
  } catch (e) { await close(); throw e; }
}

async function page(ws, close) {
  let id = 0; const waiting = new Map(), loads = [];
  /* requests still on their way, with when they began. One cut short by a reload never reports back, so old ones are forgotten */
  const open = new Map(), busyRequests = () => [...open.values()].some((since) => Date.now() - since < 6000);
  const b = { problems: [], pressed: new Set(), asked: new Set(), changed: new Set(), size: "computer", scheme: "light" };
  const send = (method, params = {}) => new Promise((ok, no) => {
    const n = ++id, t = setTimeout(() => { waiting.delete(n); no(new Error("the browser didn't answer " + method)); }, 30000);
    waiting.set(n, [(r) => { clearTimeout(t); ok(r); }, (e) => { clearTimeout(t); no(e); }]); ws.send(JSON.stringify({ id: n, method, params }));
  });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { const w = waiting.get(d.id); waiting.delete(d.id); if (w) d.error ? w[1](new Error(d.error.message)) : w[0](d.result); return; }
    const p = d.params;
    if (d.method === "Runtime.exceptionThrown") b.problems.push({ kind: "crash", text: p.exceptionDetails.exception?.description || p.exceptionDetails.text });
    else if (d.method === "Runtime.consoleAPICalled" && p.type === "error") b.problems.push({ kind: "console", text: p.args.map((a) => a.value ?? a.description).join(" ") });
    else if (d.method === "Log.entryAdded" && p.entry.level === "error" && p.entry.source !== "network") b.problems.push({ kind: "blocked", text: p.entry.text });
    else if (d.method === "Network.requestWillBeSent") {
      const u = new URL(p.request.url); if (/fonts\.g/.test(u.host)) return;
      open.set(p.requestId, Date.now()); if (u.pathname.startsWith("/api/")) b.asked.add(p.request.method + " " + u.pathname);
    } else if (d.method === "Network.loadingFinished" || d.method === "Network.loadingFailed") open.delete(p.requestId);
    else if (d.method === "Network.responseReceived") { const r = p.response; if (r.status >= 400 && !r.url.endsWith("/favicon.ico")) b.problems.push({ kind: "request", status: r.status, text: r.status + " " + new URL(r.url).pathname }); }
    else if (d.method === "Page.loadEventFired") loads.splice(0).forEach((f) => f());
  };
  for (const m of ["Page.enable", "Runtime.enable", "Network.enable", "Log.enable"]) await send(m);

  b.send = send;
  /* ask the browser itself to quit: on Windows the process we started can hand over to another and exit, so ending it ends nothing */
  b.close = async () => { try { await Promise.race([send("Browser.close"), sleep(5000)]); ws.close(); } catch { /* already gone */ } await close(); };
  /* runs a function inside the page */
  b.run = async (fn, ...args) => {
    const r = await send("Runtime.evaluate", { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error("in the page: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  b.until = async (what, fn, args = [], ms = 10000) => {
    const end = Date.now() + ms; let v, err;
    do { try { v = await b.run(fn, ...args); if (v) return v; } catch (e) { err = e; } await sleep(50); } while (Date.now() < end);
    throw new Error(`waited for ${what}, which never happened${err ? " (" + err.message + ")" : ""}\non screen: ${(await b.run(() => document.body.innerText)).replace(/\n+/g, " | ").slice(0, 350)}`);
  };
  /* nothing loading, nothing still moving */
  b.settle = async (ms = 12000) => {
    const end = Date.now() + ms; let calm = 0;
    while (Date.now() < end) {
      await sleep(60);
      const busy = busyRequests() || await b.run(() => !!document.querySelector(".sk,.spin:not([data-stuck])") || document.getAnimations().some((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations !== Infinity));
      if (!busy) { if (++calm >= 3) return; } else calm = 0;
    }
  };
  const loaded = () => new Promise((ok) => { open.clear(); loads.push(ok); setTimeout(ok, 15000); });
  b.goto = async (url) => { const done = loaded(); const r = await send("Page.navigate", { url }); if (r.loaderId) await done; else loads.length = 0; await b.until("the page", () => document.readyState === "complete"); await b.settle(); };
  b.reload = async () => { const done = loaded(); await send("Page.reload"); await done; await b.until("the page", () => document.readyState === "complete" && !!document.querySelector("#view > *")); await b.settle(); };

  /* find one thing on screen by its selector (and words in it), scroll to it and make sure nothing covers it */
  const find = (sel, words, mustBeFree) => {
    const all = [...document.querySelectorAll(sel)].filter((e) => !words || (e.innerText || e.getAttribute("aria-label") || "").includes(words));
    const el = all.find((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden");
    if (!el) return { why: "not on screen" };
    if (el.disabled) return { why: "greyed out" };
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, hit = document.elementFromPoint(x, y);
    if (mustBeFree && !(hit && (el.contains(hit) || hit.closest("label")?.contains(el)))) return { why: "covered by " + (hit ? hit.tagName.toLowerCase() + "." + hit.className + " " + hit.id : "nothing") };
    return { x, y, press: el.closest("[data-do]")?.dataset.do ?? "" };
  };
  async function locate(sel, words, ms = 8000) {
    const end = Date.now() + ms; let last, r;
    do {
      r = await b.run(find, sel, words ?? "", true);
      if (!r.why && last && Math.abs(last.x - r.x) < 1 && Math.abs(last.y - r.y) < 1) return r;
      last = r.why ? null : r; await sleep(60);
    } while (Date.now() < end);
    throw new Error(`can't press ${sel}${words ? ` "${words}"` : ""}: ${r.why || "it keeps moving"}\non screen: ${(await b.run(() => document.body.innerText)).replace(/\n+/g, " | ").slice(0, 350)}`);
  }
  b.click = async (sel, words) => {
    const r = await locate(sel, words); if (r.press) b.pressed.add(r.press);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
    await sleep(40); await b.settle();
  };
  const KEYS = { Enter: [13, "\r"], Tab: [9], Escape: [27], ArrowDown: [40], Backspace: [8] };
  b.key = async (key) => {
    const [code, text] = KEYS[key], k = { key, code: key, windowsVirtualKeyCode: code };
    await send("Input.dispatchKeyEvent", { type: "keyDown", ...k, ...(text && { text }) }); await send("Input.dispatchKeyEvent", { type: "keyUp", ...k }); await sleep(40); await b.settle();
  };
  /* type into a box, replacing what was there. leave: press Tab afterwards, as moving on would */
  b.type = async (sel, value, { leave = true } = {}) => {
    await b.click(sel); await b.run((s) => document.querySelector(s).select?.(), sel);
    if (value) await send("Input.insertText", { text: value }); else await b.key("Backspace");
    await sleep(40); if (leave) await b.key("Tab");
  };
  /* the system's own drop-down lists can't be clicked in a hidden browser, so their choice is set directly */
  b.choose = async (sel, value) => {
    await b.until("the list " + sel, (s) => !!document.querySelector(s)?.getClientRects().length, [sel]);
    await b.run((s, v) => { const e = document.querySelector(s); if (![...e.options].some((o) => o.value === v)) throw new Error(`${s} has no choice ${v}`); e.focus(); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, sel, String(value));
    b.changed.add(sel); await sleep(40); await b.settle();
  };
  b.text = (sel = "#view") => b.run((s) => document.querySelector(s)?.innerText.replace(/\s+/g, " ").trim() ?? null, sel);
  b.texts = (sel) => b.run((s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, " ").trim()), sel);
  b.has = (sel) => b.run((s) => !!document.querySelector(s)?.getClientRects().length, sel);
  b.view = async (size = b.size, scheme = b.scheme) => {
    const [width, height, mobile] = SIZES[size]; b.size = size; b.scheme = scheme;
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    await send("Emulation.setTouchEmulationEnabled", { enabled: mobile });
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] });
  };
  b.shot = async (file) => {
    const [width, height] = SIZES[b.size];
    const full = await b.run(() => { scrollTo(0, 0); return document.querySelector(".pop") ? 0 : document.documentElement.scrollHeight; });
    /* the window is stretched to the page's length for the picture, so the bottom menu lands at the bottom, not across the middle */
    const tall = Math.min(2600, Math.max(height, full)), stretch = (h) => send("Emulation.setDeviceMetricsOverride", { width, height: h, deviceScaleFactor: 1, mobile: b.size === "phone" });
    if (tall > height) { await stretch(tall); await sleep(80); }
    const r = await send("Page.captureScreenshot", { format: "jpeg", quality: 72, clip: { x: 0, y: 0, width, height: tall, scale: b.size === "phone" ? 1 : 0.6 } });
    if (tall > height) await stretch(height);
    writeFileSync(file, Buffer.from(r.data, "base64"));
  };
  await b.view("computer", "light");
  return b;
}
