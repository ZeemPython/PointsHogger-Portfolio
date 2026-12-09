/* Typed places, for flights and hotels alike: nicknames, a city with more words after it, a near miss, and the words hotels search by. Words only. */
const D = globalThis.PointsHoggerData;

const plain = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
/* what people type for a city. Keys are plain (no capitals or dots) */
export const NICK = { __proto__: null, dc: 'Washington', nyc: 'New York', ny: 'New York', la: 'Los Angeles', sf: 'San Francisco', 'san fran': 'San Francisco', frisco: 'San Francisco', vegas: 'Las Vegas', philly: 'Philadelphia', nola: 'New Orleans', hk: 'Hong Kong', kl: 'Kuala Lumpur' };
/* cities whose bare name could be somewhere else: hotels are asked for these words instead */
export const STAY_WORDS = { __proto__: null, Washington: 'Washington, DC', 'New York': 'New York City', Portland: 'Portland, Oregon', Phoenix: 'Phoenix, Arizona', Columbus: 'Columbus, Ohio', Buffalo: 'Buffalo, New York', Albany: 'Albany, New York', Rochester: 'Rochester, New York', Syracuse: 'Syracuse, New York', 'Kansas City': 'Kansas City, Missouri', Aspen: 'Aspen, Colorado', Burlington: 'Burlington, Vermont', Madison: 'Madison, Wisconsin', Richmond: 'Richmond, Virginia', Norfolk: 'Norfolk, Virginia', Charleston: 'Charleston, South Carolina', Savannah: 'Savannah, Georgia', Greenville: 'Greenville, South Carolina', Providence: 'Providence, Rhode Island', Hartford: 'Hartford, Connecticut', Reno: 'Reno, Nevada', Victoria: 'Victoria, British Columbia', Regina: 'Regina, Saskatchewan', 'San Juan': 'San Juan, Puerto Rico', Split: 'Split, Croatia', Palma: 'Palma de Mallorca', Kona: 'Kailua-Kona, Hawaii', Charlotte: 'Charlotte, North Carolina', Austin: 'Austin, Texas', Memphis: 'Memphis, Tennessee', Halifax: 'Halifax, Nova Scotia', Nassau: 'Nassau, Bahamas' };
export const stayWords = (city) => STAY_WORDS[city] || city;

const cities = () => Object.keys(D.CITY);
/* the city meant by a nickname, or by a city name with more words after it ("Washington DC", "Paris, France"). A plain city name is not handled here */
export function cityFor(text) {
  const t = plain(text), out = [];
  if (NICK[t]) out.push(NICK[t]);
  const c = cities().filter((c) => t.startsWith(plain(c) + ' ')).sort((a, b) => b.length - a.length)[0];
  if (c) out.push(c);
  return [...new Set(out)];
}
const apart = (a, b) => {
  let was = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) { const row = [i]; for (let j = 1; j <= b.length; j++) row[j] = Math.min(was[j] + 1, row[j - 1] + 1, was[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); was = row; }
  return was[b.length];
};
/* cities spelled almost like the typed words: one slip in a short name, two in a long one */
export function nearMiss(text) {
  const t = plain(text), words = t.split(' ');
  if (t.length < 3) return [];
  return cities().map((c) => { const n = plain(c), d = Math.min(apart(t, n), apart(words.slice(0, n.split(' ').length).join(' '), n)); return [d, c, n.length <= 5 ? 1 : 2]; })
    .filter(([d, , most]) => d > 0 && d <= most).sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])).slice(0, 3).map((x) => x[1]);
}
