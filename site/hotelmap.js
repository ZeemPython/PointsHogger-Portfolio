/* OpenStreetMap drawn by Leaflet 1.9.4 (BSD-2, unaltered), fetched on first use. The map is kept between redraws. */
import { esc, short, num } from './lib.js';

let loading = null, map = null, pins = null, shown = '';
const box = Object.assign(document.createElement('div'), { className: 'hmap', id: 'hmap' });
function leaflet() {
  if (window.L) return Promise.resolve();
  return (loading ??= new Promise((ok, no) => {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'leaflet.css' }));
    const s = Object.assign(document.createElement('script'), { src: 'leaflet.js', onload: ok });
    s.onerror = () => { loading = null; s.remove(); no(new Error('no map')); };
    document.head.append(s);
  }));
}
const pin = (h, on) => window.L.divIcon({ className: 'pinwrap', iconSize: [0, 0], html: `<button type="button" class="pin c-${esc(h.source)}${on ? ' on' : ''}" id="pin-${esc(h.id)}" data-do="hpin" data-id="${esc(h.id)}" aria-pressed="${on}" aria-label="${esc(h.name)}, ${num(h.pts)} points"><span>${esc(short(h.pts))}</span></button>` });
function make(tap) {
  const L = window.L;
  map = L.map(box, { worldCopyJump: true });
  map.attributionControl.setPrefix(false);
  /* OpenStreetMap's rules ask for the site's address with each picture (and nothing else about the page) */
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin', attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>' }).addTo(map);
  pins = L.layerGroup().addTo(map);
  map.on('click', (e) => tap(e.latlng.lat, e.latlng.lng));
}
/* key: changes when the view should be fitted again */
export async function showMap(slot, { stays, sel, spot, radius, key, tap }) {
  try { await leaflet(); } catch { slot.textContent = 'The map didn’t load. Check your connection, then search again.'; return; }
  if (!slot.isConnected) return;
  slot.append(box);
  if (!map) make(tap);
  const L = window.L, at = stays.filter((h) => h.lat != null && h.lng != null);
  map.invalidateSize();
  if (key !== shown) {
    shown = key;
    const all = at.map((h) => [h.lat, h.lng]); if (spot) all.push([spot.lat, spot.lng]);
    if (spot && radius) map.fitBounds(L.latLng(spot.lat, spot.lng).toBounds(radius * 2 * 1609.34), { animate: false });
    else if (all.length > 1) map.fitBounds(all, { padding: [30, 30], maxZoom: 15, animate: false });
    else map.setView(all[0] || [30, 0], all.length ? 14 : 2, { animate: false });
  }
  const had = document.activeElement?.id;
  pins.clearLayers();
  if (spot) {
    if (radius) L.circle([spot.lat, spot.lng], { radius: radius * 1609.34, className: 'ring-mi', interactive: false, fill: false }).addTo(pins);
    L.marker([spot.lat, spot.lng], { icon: L.divIcon({ className: 'pinwrap', iconSize: [0, 0], html: spot.centre ? '<span class="spot mid" aria-label="The centre" role="img"></span>' : '<span class="spot" aria-label="Your spot" role="img">★</span>' }), interactive: false, keyboard: false, zIndexOffset: 500 }).addTo(pins);
  }
  for (const h of at) L.marker([h.lat, h.lng], { icon: pin(h, h.id === sel), keyboard: false, zIndexOffset: h.id === sel ? 1000 : 0 }).addTo(pins);
  if (had?.startsWith('pin-')) document.getElementById(had)?.focus({ preventScroll: true });
}
