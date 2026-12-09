// Looks at whatever is on screen for the things that make an app look broken.
// Runs inside the page, so everything it needs is written inside it. phone: also check finger-sized targets.
export function lookAtScreen(phone) {
  const found = [], W = document.documentElement.clientWidth;
  const root = document.querySelector(".pop") ?? document.body; /* with a pop-up open, only it can be used */
  const shown = (e) => {
    if (!e.getClientRects().length || e.checkVisibility?.() === false) return false; /* checkVisibility: also the inside of a folded-up section */
    for (let x = e; x && x !== document.documentElement; x = x.parentElement) { const c = getComputedStyle(x); if (c.visibility === "hidden" || +c.opacity === 0 || c.clipPath === "inset(50%)") return false; }
    return !e.closest("#toast:not(.show),.sr");
  };
  /* a short name that stays the same from run to run, whatever the dates and ids */
  const name = (e) => {
    const one = (x) => x.tagName.toLowerCase() + (x.id ? "#" + x.id.replace(/\d{4}-\d\d-\d\d.*|\d+/g, "N").replace(/^(fl|tab|un|op|hp|bk|x)-.*/, "$1-…") : "") + [...x.classList].filter((c) => !/^(on|fresh|mid|a|b|c|ok|low|old|none|show)$/.test(c)).map((c) => "." + c).join("") + (x.dataset?.do && !x.id ? `[${x.dataset.do}]` : "");
    const near = e.parentElement?.closest("[class],[id]");
    return (near && near !== document.body ? one(near) + " " : "") + one(e);
  };
  const words = (e) => (e.innerText || e.getAttribute("aria-label") || e.value || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const add = (rule, e, detail) => found.push({ rule, where: e ? name(e) : "page", detail: detail + (e && words(e) ? ` ("${words(e)}")` : "") });
  const all = [...root.querySelectorAll("*")].filter((e) => !(e instanceof SVGElement) && !e.closest("option,select > *"));
  /* inside a box that scrolls or cuts off on purpose (maps, tables, tabs) */
  const boxed = (e) => { for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) { if (/(auto|scroll|hidden)/.test(getComputedStyle(x).overflowX)) return true; } return false; };

  if (document.documentElement.scrollWidth > W + 1) add("sideways", null, `the page scrolls sideways by ${document.documentElement.scrollWidth - W}px`);
  const texts = [];
  for (const e of all) {
    if (!shown(e)) continue;
    const r = e.getBoundingClientRect(), c = getComputedStyle(e);
    if (r.width && (r.right > W + 1.5 || r.left < -1.5) && !boxed(e) && !e.closest(".shade")) add("off-screen", e, "reaches past the edge of the screen");
    const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
    if (own.length) {
      const cutX = (c.overflowX !== "visible") && e.scrollWidth > e.clientWidth + 1, cutY = c.overflowY === "hidden" && e.scrollHeight > e.clientHeight + 3;
      if (cutX && !/(auto|scroll)/.test(c.overflowX)) add("cut-off", e, "words are cut off");
      else if (cutY) add("cut-off", e, "words are cut off at the bottom");
      const mine = [];
      for (const n of own) { const g = document.createRange(); g.selectNodeContents(n); for (const q of g.getClientRects()) if (q.width > 1) mine.push({ e, q }); }
      /* the words themselves are measured, so an invisible finger-sized area around a small button doesn't count */
      if (!cutX && !cutY && e.matches("button,a,.chip,.btn") && c.display !== "inline" && mine.some(({ q }) => q.left < r.left - 2 || q.right > r.right + 2)) add("cut-off", e, "words spill out of the button");
      texts.push(...mine);
    }
  }
  /* a bar that stays put (bottom menu, a pop-up's Done button) naturally passes over what scrolls under it */
  const layer = (e) => { for (let x = e; x && x !== document.body; x = x.parentElement) if (/fixed|sticky/.test(getComputedStyle(x).position)) return x; return null; };
  const crosses = (p, q, x = 3, y = 3) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > x && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > y;
  /* words printed over other words */
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], z = texts[j]; if (a.e === z.e || a.e.contains(z.e) || z.e.contains(a.e)) continue;
    if (crosses(a.q, z.q, 3, 5) && layer(a.e) === layer(z.e) && !a.e.closest("#toast") && !z.e.closest("#toast")) add("overlap", a.e, `overlaps the words "${words(z.e).slice(0, 30)}"`);
  }
  const press = all.filter((e) => e.matches("button,a[href],input:not([type=hidden]),select,summary") && shown(e));
  for (let i = 0; i < press.length; i++) for (let j = i + 1; j < press.length; j++) {
    const a = press[i], z = press[j]; if (a.contains(z) || z.contains(a)) continue;
    if (!crosses(a.getBoundingClientRect(), z.getBoundingClientRect()) || layer(a) !== layer(z) || a.closest(".map") || a.closest("#toast")) continue;
    /* the swap button sits across the From and To boxes on purpose, as long as it never covers their words */
    const swap = [a, z].find((e) => e.matches(".swap")), under = swap === a ? z : a;
    if (swap && !texts.some((t) => under.contains(t.e) && crosses(swap.getBoundingClientRect(), t.q))) continue;
    add("overlap", a, `overlaps the control "${words(z).slice(0, 30)}"`);
  }
  /* a bar along the bottom must never leave the end of the page stuck behind it */
  if (root === document.body) {
    const bar = all.find((e) => { if (!shown(e) || getComputedStyle(e).position !== "fixed" || e.matches("#toast")) return false; const r = e.getBoundingClientRect(); return r.width > W * 0.9 && Math.abs(r.bottom - innerHeight) < 2 && r.top > innerHeight / 2; });
    if (bar) { const clear = document.documentElement.scrollHeight - bar.getBoundingClientRect().height;
      for (const e of new Set([...press, ...texts.map((t) => t.e)])) if (!layer(e) && e.getBoundingClientRect().bottom + scrollY > clear + 6) add("stuck-behind-bar", e, "stays behind the bottom bar however far you scroll"); }
  }
  for (const e of press) {
    const label = e.getAttribute("aria-label") || e.innerText?.trim() || e.labels?.[0]?.innerText?.trim() || e.getAttribute("title") || e.getAttribute("placeholder");
    if (!label) add("no-name", e, "has no words or label for a screen reader");
    if (!phone || (e.tagName === "A" && getComputedStyle(e).display === "inline")) continue;
    const r = e.getBoundingClientRect(), after = getComputedStyle(e, "::after"), grow = after.position === "absolute" && parseFloat(after.top) < 0 ? -2 * parseFloat(after.top) : 0;
    const box = e.matches(".f select") ? e.closest(".f").getBoundingClientRect() : r;
    if (box.width + grow < 43.5 || box.height + grow < 39.5) add("small-target", e, `is ${Math.round(box.width + grow)}×${Math.round(box.height + grow)}px, small for a finger`);
  }
  /* words that mean something went wrong */
  const said = root.innerText.match(/.{0,30}(\bundefined\b|\bNaN\b|\bnull\b|\[object |\bInvalid Date\b|\bInfinity\b(?! MileageLands)).{0,30}/); /* EVA Air's program really is called that */
  if (said) add("bad-words", null, `shows "${said[0].replace(/\s+/g, " ")}"`);
  /* neighbouring pieces of text are kept apart, so "2026" next to "Nonstop" still reads as a year */
  const joined = (x) => { const walk = document.createTreeWalker(x, NodeFilter.SHOW_TEXT), out = []; while (walk.nextNode()) out.push(walk.currentNode.textContent); return out.join(" "); };
  for (const { e } of texts) {
    if (/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}\b/.test(e.textContent) && !/(?<!\d)20\d\d(?!\d)/.test(joined(e.closest("p,li,button,div,label,summary") ?? e))) add("no-year", e, "a date without its year");
  }
  const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
  for (const d of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) add("double-id", document.getElementById(d), "two things share one id");

  /* hard-to-read words: contrast under 4.5 to 1 (3 to 1 for large words) */
  const pen = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  const rgba = (colour) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = "#000"; pen.fillStyle = colour; pen.fillRect(0, 0, 1, 1); const d = pen.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top, base) => top.slice(0, 3).map((v, i) => v * top[3] + base[i] * (1 - top[3]));
  const lum = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const behind = (e) => {
    const layers = [];
    for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x); if (c.backgroundImage.includes("gradient") && x !== e) return null; const k = rgba(c.backgroundColor); if (k[3] > 0) layers.push(k); if (k[3] === 1) break; }
    return layers.reverse().reduce((base, l) => over(l, base), [255, 255, 255]);
  };
  const seen = new Set();
  for (const { e } of texts) {
    if (seen.has(e) || e.closest(":disabled,[aria-disabled=true],.map svg,.pill i")) continue; seen.add(e);
    const c = getComputedStyle(e), bg = behind(e); if (!bg) continue;
    const fg = over(rgba(c.color), bg), [a, z] = [lum(fg), lum(bg)].sort((m, n) => n - m), ratio = (a + 0.05) / (z + 0.05);
    const large = parseFloat(c.fontSize) >= 24 || (parseFloat(c.fontSize) >= 18.6 && +c.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5) - 0.05) add("faint", e, `contrast ${ratio.toFixed(1)} to 1`);
  }
  return found;
}
