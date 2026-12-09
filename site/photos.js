/* City photos (Wikimedia, credited) and hotel photos. One that won't load isn't shown. */
import { esc, ACT } from './lib.js';
const L = window.PointsHoggerLogin;

/* per city: the photo, null for none, true while asking */
const got = new Map();
export const shot = (src, title = '') => (src ? `<img class="shot" src="${esc(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"${title ? ` title="${esc(title)}"` : ''}>` : '');
const about = (p) => `Photo: ${p.by}, ${p.license}, Wikimedia Commons`;
const inside = (city) => { const p = got.get(city); return p && p !== true ? shot(p.img, about(p)) : ''; };

export const cityPic = (city) => `<span class="cpic" data-city="${esc(city)}">${inside(city)}</span>`;
export const credits = () => '<details class="more credits"><summary id="credits" data-do="credits">Photo credits</summary><div id="credlist"></div></details>';

const fill = (city) => { for (const e of document.querySelectorAll('.cpic')) if (e.dataset.city === city && !e.firstChild) e.innerHTML = inside(city); };
async function ask(city) {
  if (got.has(city)) return fill(city);
  got.set(city, true);
  try { const r = await L.api('photo?' + new URLSearchParams({ city })); got.set(city, r.img ? r : null); fill(city); }
  catch { got.delete(city); }
}
const seen = new IntersectionObserver((l) => { for (const x of l) if (x.isIntersecting) { seen.unobserve(x.target); ask(x.target.dataset.city); } }, { rootMargin: '200px' });
const watch = (root) => { for (const e of root.querySelectorAll('.cpic')) if (!e.firstChild) seen.observe(e); };
new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.nodeType === 1) watch(n.parentNode || n); }).observe(document.body, { childList: true, subtree: true });


ACT.credits = () => {
  const cities = [...new Set([...document.querySelectorAll('.cpic')].map((e) => e.dataset.city))].filter((c) => inside(c));
  const row = (c) => { const p = got.get(c); return `<li>${esc(c)}: ${esc(p.by)}, ${esc(p.license)}${p.page ? ` (<a href="${esc(p.page)}" target="_blank" rel="noopener noreferrer">file</a>)` : ''}</li>`; };
  const box = document.getElementById('credlist');
  if (box) box.innerHTML = cities.length ? `<p class="mut small">From Wikimedia Commons.</p><ul class="mut small">${cities.map(row).join('')}</ul>` : '<p class="mut small">No photos have loaded yet.</p>';
};
document.addEventListener('error', (e) => { if (e.target.classList?.contains('shot')) e.target.classList.add('gone'); }, true);
